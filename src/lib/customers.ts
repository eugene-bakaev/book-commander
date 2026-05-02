import { Prisma } from "@prisma/client";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";
import type { ErrorCode } from "@/lib/errors-codes";

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new ValidationError("nameRequired");
  if (trimmed.length > 200) throw new ValidationError("nameTooLong", { max: 200 });
  return trimmed;
}

function normalizeOptional(
  value: string | null | undefined,
  code: ErrorCode,
  maxLength: number,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(code, { max: maxLength });
  }
  return trimmed === "" ? null : trimmed;
}

export async function getCustomer(ctx: GraphQLContext, id: string) {
  return ctx.prisma.customer.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
  });
}

// Post-sort in JS so the order is case-insensitive. Prisma's
// orderBy on Postgres is byte-order, which would put uppercase
// before lowercase ("Charlie" before "alice"). The list is at most
// a few hundred rows for a single master, so this is fine.
export async function listCustomers(ctx: GraphQLContext) {
  const rows = await ctx.prisma.customer.findMany({
    where: { workspaceId: ctx.workspaceId },
  });
  return rows.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

export async function createCustomer(
  ctx: GraphQLContext,
  args: { name: string; phone?: string | null; notes?: string | null },
) {
  const name = validateName(args.name);
  const phone = normalizeOptional(args.phone, "phoneTooLong", 50);
  const notes = normalizeOptional(args.notes, "notesTooLong", 2000);
  return ctx.prisma.customer.create({
    data: {
      workspaceId: ctx.workspaceId,
      name,
      phone: phone ?? null,
      notes: notes ?? null,
    },
  });
}

export async function updateCustomer(
  ctx: GraphQLContext,
  id: string,
  args: { name?: string; phone?: string | null; notes?: string | null },
) {
  const existing = await ctx.prisma.customer.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
  });
  if (!existing) throw new NotFoundError("customerNotFound");

  const data: { name?: string; phone?: string | null; notes?: string | null } = {};
  if (args.name !== undefined) data.name = validateName(args.name);
  const phone = normalizeOptional(args.phone, "phoneTooLong", 50);
  if (phone !== undefined) data.phone = phone;
  const notes = normalizeOptional(args.notes, "notesTooLong", 2000);
  if (notes !== undefined) data.notes = notes;

  return ctx.prisma.customer.update({ where: { id }, data });
}

export async function deleteCustomer(ctx: GraphQLContext, id: string): Promise<true> {
  const existing = await ctx.prisma.customer.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("customerNotFound");

  try {
    await ctx.prisma.customer.delete({ where: { id } });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new ValidationError("customerHasBookings");
    }
    throw err;
  }
}

export type CustomerStats = {
  totalBookings: number;
  completedBookings: number;
  noShowBookings: number;
  cancelledBookings: number;
  pastBookingsCount: number;
  lastVisit: Date | null;
  nextVisit: Date | null;
  totalSpent: number;
};

export async function getCustomerStats(
  ctx: GraphQLContext,
  customerId: string,
): Promise<CustomerStats> {
  const now = new Date();
  const [statusCounts, pastCount, lastVisitAgg, nextVisitAgg, completedRows] =
    await Promise.all([
      ctx.prisma.booking.groupBy({
        by: ["status"],
        where: { customerId, workspaceId: ctx.workspaceId },
        _count: { _all: true },
      }),
      ctx.prisma.booking.count({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          startsAt: { lt: now },
        },
      }),
      ctx.prisma.booking.aggregate({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "COMPLETED",
        },
        _max: { startsAt: true },
      }),
      ctx.prisma.booking.aggregate({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "SCHEDULED",
          startsAt: { gte: now },
        },
        _min: { startsAt: true },
      }),
      ctx.prisma.booking.findMany({
        where: {
          customerId,
          workspaceId: ctx.workspaceId,
          status: "COMPLETED",
        },
        select: {
          procedures: {
            select: { procedure: { select: { price: true } } },
          },
        },
      }),
    ]);

  let totalBookings = 0;
  let completedBookings = 0;
  let noShowBookings = 0;
  let cancelledBookings = 0;
  for (const row of statusCounts) {
    const n = row._count._all;
    totalBookings += n;
    if (row.status === "COMPLETED") completedBookings = n;
    else if (row.status === "NO_SHOW") noShowBookings = n;
    else if (row.status === "CANCELLED") cancelledBookings = n;
  }

  const totalSpent = completedRows.reduce((sum, booking) => {
    return sum + booking.procedures.reduce(
      (bookingSum, row) =>
        bookingSum +
        (row.procedure.price != null ? row.procedure.price.toNumber() : 0),
      0,
    );
  }, 0);

  return {
    totalBookings,
    completedBookings,
    noShowBookings,
    cancelledBookings,
    pastBookingsCount: pastCount,
    lastVisit: lastVisitAgg._max.startsAt ?? null,
    nextVisit: nextVisitAgg._min.startsAt ?? null,
    totalSpent,
  };
}

export async function listCustomerUpcomingBookings(
  ctx: GraphQLContext,
  customerId: string,
  args: { take: number } = { take: 20 },
) {
  return ctx.prisma.booking.findMany({
    where: {
      customerId,
      workspaceId: ctx.workspaceId,
      status: "SCHEDULED",
      startsAt: { gte: new Date() },
    },
    orderBy: { startsAt: "asc" },
    take: Math.min(args.take, 200),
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

export async function listCustomerPastBookings(
  ctx: GraphQLContext,
  customerId: string,
  args: { skip: number; take: number },
) {
  return ctx.prisma.booking.findMany({
    where: {
      customerId,
      workspaceId: ctx.workspaceId,
      startsAt: { lt: new Date() },
    },
    orderBy: { startsAt: "desc" },
    skip: args.skip,
    take: args.take,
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
