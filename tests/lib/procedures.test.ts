import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  createProcedure,
  deleteProcedure,
  listProcedures,
  updateProcedure,
} from "@/lib/procedures";
import type { GraphQLContext } from "@/graphql/context";

async function makeCtx(name = "Test User"): Promise<GraphQLContext> {
  const user = await prisma.user.create({
    data: { email: `u${Date.now()}${Math.random().toString(36).slice(2)}@test.com`, name },
  });
  const workspaceId = await provisionDefaultWorkspace(user.id);
  return { userId: user.id, workspaceId, prisma };
}

describe("listProcedures", () => {
  it("returns empty array when none exist", async () => {
    const ctx = await makeCtx();
    expect(await listProcedures(ctx)).toEqual([]);
  });

  it("returns procedures ordered by createdAt asc", async () => {
    const ctx = await makeCtx();
    await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "First" } });
    await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "Second" } });
    const rows = await listProcedures(ctx);
    expect(rows.map((r) => r.name)).toEqual(["First", "Second"]);
  });

  it("does not return procedures from other workspaces", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    await prisma.procedure.create({ data: { workspaceId: other.workspaceId, name: "Theirs" } });
    await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "Mine" } });
    const rows = await listProcedures(ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe("Mine");
  });
});

describe("createProcedure", () => {
  it("creates with name and optional price", async () => {
    const ctx = await makeCtx();
    const p = await createProcedure(ctx, { name: "Manicure", price: 30 });
    expect(p.name).toBe("Manicure");
    expect(p.price?.toNumber()).toBe(30);
    expect(p.workspaceId).toBe(ctx.workspaceId);
  });

  it("stores null price when price is omitted", async () => {
    const ctx = await makeCtx();
    const p = await createProcedure(ctx, { name: "Pedicure" });
    expect(p.price).toBeNull();
  });

  it("trims whitespace from name", async () => {
    const ctx = await makeCtx();
    const p = await createProcedure(ctx, { name: "  Gel Nails  " });
    expect(p.name).toBe("Gel Nails");
  });

  it("throws ValidationError when name is empty", async () => {
    const ctx = await makeCtx();
    await expect(createProcedure(ctx, { name: "" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when name is only whitespace", async () => {
    const ctx = await makeCtx();
    await expect(createProcedure(ctx, { name: "   " })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when price is negative", async () => {
    const ctx = await makeCtx();
    await expect(createProcedure(ctx, { name: "X", price: -1 })).rejects.toBeInstanceOf(ValidationError);
  });

  it("allows price of 0", async () => {
    const ctx = await makeCtx();
    const p = await createProcedure(ctx, { name: "Consultation", price: 0 });
    expect(p.price?.toNumber()).toBe(0);
  });
});

describe("updateProcedure", () => {
  it("updates name and price", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "Old", price: 10 } });
    const updated = await updateProcedure(ctx, p.id, { name: "New", price: 20 });
    expect(updated.name).toBe("New");
    expect(updated.price?.toNumber()).toBe(20);
  });

  it("clears price when price is null", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "X", price: 15 } });
    const updated = await updateProcedure(ctx, p.id, { price: null });
    expect(updated.price).toBeNull();
  });

  it("leaves name unchanged when name is not provided", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "Keep" } });
    const updated = await updateProcedure(ctx, p.id, { price: 5 });
    expect(updated.name).toBe("Keep");
  });

  it("throws ValidationError when updating to empty name", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "X" } });
    await expect(updateProcedure(ctx, p.id, { name: "" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.procedure.create({ data: { workspaceId: other.workspaceId, name: "Foreign" } });
    await expect(updateProcedure(ctx, foreign.id, { name: "Steal" })).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("deleteProcedure", () => {
  it("deletes the procedure and returns true", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({ data: { workspaceId: ctx.workspaceId, name: "Gone" } });
    const result = await deleteProcedure(ctx, p.id);
    expect(result).toBe(true);
    expect(await prisma.procedure.count({ where: { id: p.id } })).toBe(0);
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.procedure.create({ data: { workspaceId: other.workspaceId, name: "X" } });
    await expect(deleteProcedure(ctx, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("throws ValidationError when the procedure has bookings", async () => {
    const ctx = await makeCtx();
    const p = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Has Bookings" },
    });
    const cust = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Anna" },
    });
    const booking = await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: cust.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    await prisma.bookingProcedure.create({
      data: {
        bookingId: booking.id,
        procedureId: p.id,
        position: 0,
      },
    });

    await expect(deleteProcedure(ctx, p.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(deleteProcedure(ctx, p.id)).rejects.toThrow(
      /has bookings; cancel or delete them first/i,
    );
  });
});
