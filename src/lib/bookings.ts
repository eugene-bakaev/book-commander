import type { Booking, BookingStatus, Prisma } from "@prisma/client";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";

export { NotFoundError, ValidationError };

const ACTIVE_STATUSES: BookingStatus[] = ["SCHEDULED", "COMPLETED"];

function validateDuration(value: number): number {
  if (!Number.isInteger(value) || value < 1 || value > 1440) {
    throw new ValidationError("Duration must be 1–1440 minutes");
  }
  return value;
}

function validateStartsAt(value: Date): Date {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
    throw new ValidationError("Start time is invalid");
  }
  return value;
}

function normalizeNotes(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length > 1000) {
    throw new ValidationError("Notes is too long");
  }
  return trimmed === "" ? null : trimmed;
}

async function assertCustomerInWorkspace(ctx: GraphQLContext, customerId: string) {
  const c = await ctx.prisma.customer.findFirst({
    where: { id: customerId, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!c) throw new NotFoundError("Customer not found");
}

async function assertProcedureInWorkspace(ctx: GraphQLContext, procedureId: string) {
  const p = await ctx.prisma.procedure.findFirst({
    where: { id: procedureId, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!p) throw new NotFoundError("Procedure not found");
}

export type BookingWithRelations = Booking & {
  customer: { id: string; name: string };
  procedure: { id: string; name: string };
};

export async function listBookings(
  ctx: GraphQLContext,
  args: { from: Date; to: Date },
): Promise<BookingWithRelations[]> {
  return ctx.prisma.booking.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      startsAt: { gte: args.from, lt: args.to },
    },
    orderBy: { startsAt: "asc" },
    include: {
      customer: { select: { id: true, name: true } },
      procedure: { select: { id: true, name: true } },
    },
  });
}

export async function detectConflicts(
  ctx: GraphQLContext,
  args: { startsAt: Date; durationMinutes: number; ignoreId?: string },
): Promise<Booking[]> {
  const start = args.startsAt;
  const end = new Date(start.getTime() + args.durationMinutes * 60_000);

  const candidates = await ctx.prisma.booking.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      status: { in: ACTIVE_STATUSES },
      startsAt: { lt: end },
      ...(args.ignoreId ? { id: { not: args.ignoreId } } : {}),
    },
    orderBy: { startsAt: "asc" },
  });

  return candidates.filter((b) => {
    const bEnd = new Date(b.startsAt.getTime() + b.durationMinutes * 60_000);
    return bEnd > start;
  });
}

export async function createBooking(
  ctx: GraphQLContext,
  args: {
    customerId: string;
    procedureId: string;
    startsAt: Date;
    durationMinutes: number;
    notes?: string | null;
    status?: BookingStatus;
  },
): Promise<{ booking: Booking; conflicts: Booking[] }> {
  await assertCustomerInWorkspace(ctx, args.customerId);
  await assertProcedureInWorkspace(ctx, args.procedureId);

  const startsAt = validateStartsAt(args.startsAt);
  const durationMinutes = validateDuration(args.durationMinutes);
  const notes = normalizeNotes(args.notes);

  const data: Prisma.BookingUncheckedCreateInput = {
    workspaceId: ctx.workspaceId,
    customerId: args.customerId,
    procedureId: args.procedureId,
    startsAt,
    durationMinutes,
    status: args.status ?? "SCHEDULED",
    notes: notes ?? null,
  };

  const booking = await ctx.prisma.booking.create({ data });
  const conflicts = await detectConflicts(ctx, {
    startsAt,
    durationMinutes,
    ignoreId: booking.id,
  });
  return { booking, conflicts };
}

export async function updateBooking(
  ctx: GraphQLContext,
  id: string,
  args: {
    customerId?: string;
    procedureId?: string;
    startsAt?: Date;
    durationMinutes?: number;
    notes?: string | null;
    status?: BookingStatus;
  },
): Promise<{ booking: Booking; conflicts: Booking[] }> {
  const existing = await ctx.prisma.booking.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
  });
  if (!existing) throw new NotFoundError("Booking not found");

  if (args.customerId !== undefined) {
    await assertCustomerInWorkspace(ctx, args.customerId);
  }
  if (args.procedureId !== undefined) {
    await assertProcedureInWorkspace(ctx, args.procedureId);
  }

  const data: Prisma.BookingUncheckedUpdateInput = {};
  if (args.customerId !== undefined) data.customerId = args.customerId;
  if (args.procedureId !== undefined) data.procedureId = args.procedureId;
  if (args.startsAt !== undefined) data.startsAt = validateStartsAt(args.startsAt);
  if (args.durationMinutes !== undefined) {
    data.durationMinutes = validateDuration(args.durationMinutes);
  }
  if (args.status !== undefined) data.status = args.status;
  const notes = normalizeNotes(args.notes);
  if (notes !== undefined) data.notes = notes;

  const booking = await ctx.prisma.booking.update({ where: { id }, data });

  const conflicts = await detectConflicts(ctx, {
    startsAt: booking.startsAt,
    durationMinutes: booking.durationMinutes,
    ignoreId: booking.id,
  });
  return { booking, conflicts };
}

export async function deleteBooking(ctx: GraphQLContext, id: string): Promise<true> {
  const result = await ctx.prisma.booking.deleteMany({
    where: { id, workspaceId: ctx.workspaceId },
  });
  if (result.count === 0) throw new NotFoundError("Booking not found");
  return true;
}
