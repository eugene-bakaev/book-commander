import { Prisma } from "@prisma/client";
import type { GraphQLContext } from "@/graphql/context";
import { NotFoundError, ValidationError } from "@/lib/errors";

export { NotFoundError, ValidationError } from "@/lib/errors";

function validateName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) throw new ValidationError("Name is required");
  if (trimmed.length > 200) throw new ValidationError("Name is too long");
  return trimmed;
}

function validatePrice(price: number | null | undefined): number | null | undefined {
  if (price === undefined) return undefined;
  if (price === null) return null;
  if (!Number.isFinite(price) || price < 0) throw new ValidationError("Price must be ≥ 0");
  return price;
}

export function listProcedures(ctx: GraphQLContext) {
  return ctx.prisma.procedure.findMany({
    where: { workspaceId: ctx.workspaceId },
    orderBy: { createdAt: "asc" },
  });
}

export async function createProcedure(
  ctx: GraphQLContext,
  args: { name: string; price?: number | null },
) {
  const name = validateName(args.name);
  const price = validatePrice(args.price);
  return ctx.prisma.procedure.create({
    data: { workspaceId: ctx.workspaceId, name, price: price ?? undefined },
  });
}

export async function updateProcedure(
  ctx: GraphQLContext,
  id: string,
  args: { name?: string; price?: number | null },
) {
  const existing = await ctx.prisma.procedure.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
  });
  if (!existing) throw new NotFoundError("Procedure not found");

  const data: { name?: string; price?: number | null } = {};
  if (args.name !== undefined) data.name = validateName(args.name);
  const price = validatePrice(args.price);
  if (price !== undefined) data.price = price;

  return ctx.prisma.procedure.update({ where: { id }, data });
}

export async function deleteProcedure(ctx: GraphQLContext, id: string): Promise<true> {
  const existing = await ctx.prisma.procedure.findFirst({
    where: { id, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError("Procedure not found");

  try {
    await ctx.prisma.procedure.delete({ where: { id } });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2003") {
      throw new ValidationError("Procedure has bookings; cancel or delete them first");
    }
    throw err;
  }
}
