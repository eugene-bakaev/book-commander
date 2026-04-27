import { Prisma } from "@prisma/client";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new ValidationError("Name is required");
  if (trimmed.length > 200) throw new ValidationError("Name is too long");
  return trimmed;
}

function normalizeOptional(
  value: string | null | undefined,
  field: string,
  maxLength: number,
): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new ValidationError(`${field} is too long`);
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
  const phone = normalizeOptional(args.phone, "Phone", 50);
  const notes = normalizeOptional(args.notes, "Notes", 2000);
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
  if (!existing) throw new NotFoundError("Customer not found");

  const data: { name?: string; phone?: string | null; notes?: string | null } = {};
  if (args.name !== undefined) data.name = validateName(args.name);
  const phone = normalizeOptional(args.phone, "Phone", 50);
  if (phone !== undefined) data.phone = phone;
  const notes = normalizeOptional(args.notes, "Notes", 2000);
  if (notes !== undefined) data.notes = notes;

  return ctx.prisma.customer.update({ where: { id }, data });
}

export async function deleteCustomer(ctx: GraphQLContext, id: string): Promise<true> {
  const existing = await ctx.prisma.customer.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Customer not found");

  try {
    await ctx.prisma.customer.delete({ where: { id } });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new ValidationError("Customer has bookings; cancel or delete them first");
    }
    throw err;
  }
}
