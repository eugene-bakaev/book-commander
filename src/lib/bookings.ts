import type { Booking, BookingStatus, Prisma } from "@prisma/client";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";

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

async function assertProceduresInWorkspace(
  ctx: GraphQLContext,
  procedureIds: string[],
) {
  if (procedureIds.length === 0) {
    throw new ValidationError("At least one procedure is required");
  }

  const uniqueIds = [...new Set(procedureIds)];
  const rows = await ctx.prisma.procedure.findMany({
    where: { id: { in: uniqueIds }, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (rows.length !== uniqueIds.length) throw new NotFoundError("Procedure not found");
}

export type BookingWithRelations = Booking & {
  customer: { id: string; name: string };
  procedures: {
    id: string;
    position: number;
    procedure: { id: string; name: string; price: Prisma.Decimal | null };
  }[];
};

export async function listBookings(
  ctx: GraphQLContext,
  args: { from: Date; to: Date; take?: number; orderBy?: "asc" | "desc" },
): Promise<BookingWithRelations[]> {
  return ctx.prisma.booking.findMany({
    where: {
      workspaceId: ctx.workspaceId,
      startsAt: { gte: args.from, lt: args.to },
    },
    orderBy: { startsAt: args.orderBy ?? "asc" },
    ...(args.take != null ? { take: args.take } : {}),
    include: {
      customer: { select: { id: true, name: true } },
      procedures: {
        orderBy: { position: "asc" },
        select: {
          id: true,
          position: true,
          procedure: { select: { id: true, name: true, price: true } },
        },
      },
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
    procedureIds: string[];
    startsAt: Date;
    durationMinutes: number;
    notes?: string | null;
    status?: BookingStatus;
  },
): Promise<{ booking: Booking; conflicts: Booking[] }> {
  await assertCustomerInWorkspace(ctx, args.customerId);
  await assertProceduresInWorkspace(ctx, args.procedureIds);

  const startsAt = validateStartsAt(args.startsAt);
  const durationMinutes = validateDuration(args.durationMinutes);
  const notes = normalizeNotes(args.notes);

  const booking = await ctx.prisma.$transaction(async (tx) => {
    const created = await tx.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: args.customerId,
        startsAt,
        durationMinutes,
        status: args.status ?? "SCHEDULED",
        notes: notes ?? null,
      },
    });
    await tx.bookingProcedure.createMany({
      data: args.procedureIds.map((procedureId, position) => ({
        bookingId: created.id,
        procedureId,
        position,
      })),
    });
    return created;
  });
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
    procedureIds?: string[];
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
  if (args.procedureIds !== undefined) {
    await assertProceduresInWorkspace(ctx, args.procedureIds);
  }

  const data: Prisma.BookingUncheckedUpdateInput = {};
  if (args.customerId !== undefined) data.customerId = args.customerId;
  if (args.startsAt !== undefined) data.startsAt = validateStartsAt(args.startsAt);
  if (args.durationMinutes !== undefined) {
    data.durationMinutes = validateDuration(args.durationMinutes);
  }
  if (args.status !== undefined) data.status = args.status;
  const notes = normalizeNotes(args.notes);
  if (notes !== undefined) data.notes = notes;

  const booking = await ctx.prisma.$transaction(async (tx) => {
    const updated = await tx.booking.update({ where: { id }, data });
    if (args.procedureIds !== undefined) {
      await tx.bookingProcedure.deleteMany({ where: { bookingId: id } });
      await tx.bookingProcedure.createMany({
        data: args.procedureIds.map((procedureId, position) => ({
          bookingId: id,
          procedureId,
          position,
        })),
      });
    }
    return updated;
  });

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
