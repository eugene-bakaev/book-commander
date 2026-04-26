import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  createBooking,
  deleteBooking,
  detectConflicts,
  listBookings,
  updateBooking,
} from "@/lib/bookings";
import type { GraphQLContext } from "@/graphql/context";

async function makeCtx(name = "Test User"): Promise<GraphQLContext> {
  const user = await prisma.user.create({
    data: {
      email: `u${Date.now()}${Math.random().toString(36).slice(2)}@test.com`,
      name,
    },
  });
  const workspaceId = await provisionDefaultWorkspace(user.id);
  return { userId: user.id, workspaceId, prisma };
}

async function seedCustomer(ctx: GraphQLContext, name = "Anna") {
  return prisma.customer.create({
    data: { workspaceId: ctx.workspaceId, name },
  });
}

async function seedProcedure(ctx: GraphQLContext, name = "Manicure") {
  return prisma.procedure.create({
    data: { workspaceId: ctx.workspaceId, name },
  });
}

describe("listBookings", () => {
  it("returns empty array when none exist", async () => {
    const ctx = await makeCtx();
    const from = new Date("2026-04-27T00:00:00Z");
    const to = new Date("2026-04-28T00:00:00Z");
    expect(await listBookings(ctx, { from, to })).toEqual([]);
  });

  it("returns bookings inside the window ordered by startsAt asc, including relations", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx, "Anna");
    const procedure = await seedProcedure(ctx, "Manicure");

    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T11:00:00Z"),
        durationMinutes: 60,
      },
    });
    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T09:00:00Z"),
        durationMinutes: 30,
      },
    });

    const rows = await listBookings(ctx, {
      from: new Date("2026-04-27T00:00:00Z"),
      to: new Date("2026-04-28T00:00:00Z"),
    });

    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.startsAt.toISOString())).toEqual([
      "2026-04-27T09:00:00.000Z",
      "2026-04-27T11:00:00.000Z",
    ]);
    expect(rows[0]!.customer.name).toBe("Anna");
    expect(rows[0]!.procedure.name).toBe("Manicure");
  });

  it("excludes bookings outside the window", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);

    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-26T11:00:00Z"),
        durationMinutes: 60,
      },
    });
    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-28T09:00:00Z"),
        durationMinutes: 60,
      },
    });

    const rows = await listBookings(ctx, {
      from: new Date("2026-04-27T00:00:00Z"),
      to: new Date("2026-04-28T00:00:00Z"),
    });

    expect(rows).toHaveLength(0);
  });

  it("does not return bookings from other workspaces", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");

    const otherCustomer = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    const otherProcedure = await prisma.procedure.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    await prisma.booking.create({
      data: {
        workspaceId: other.workspaceId,
        customerId: otherCustomer.id,
        procedureId: otherProcedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

    const rows = await listBookings(ctx, {
      from: new Date("2026-04-27T00:00:00Z"),
      to: new Date("2026-04-28T00:00:00Z"),
    });
    expect(rows).toHaveLength(0);
  });
});

describe("createBooking", () => {
  it("creates with all fields and defaults status to SCHEDULED", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);

    const result = await createBooking(ctx, {
      customerId: customer.id,
      procedureId: procedure.id,
      startsAt: new Date("2026-04-27T10:00:00Z"),
      durationMinutes: 60,
      notes: "Bring color sample",
    });

    expect(result.booking.workspaceId).toBe(ctx.workspaceId);
    expect(result.booking.status).toBe("SCHEDULED");
    expect(result.booking.notes).toBe("Bring color sample");
    expect(result.conflicts).toEqual([]);
  });

  it("throws NotFoundError when customer is from another workspace", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreignCustomer = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Foreign" },
    });
    const procedure = await seedProcedure(ctx);

    await expect(
      createBooking(ctx, {
        customerId: foreignCustomer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("throws NotFoundError when procedure is from another workspace", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const customer = await seedCustomer(ctx);
    const foreignProcedure = await prisma.procedure.create({
      data: { workspaceId: other.workspaceId, name: "Foreign" },
    });

    await expect(
      createBooking(ctx, {
        customerId: customer.id,
        procedureId: foreignProcedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("throws ValidationError when durationMinutes is 0, negative, or > 1440", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    const base = {
      customerId: customer.id,
      procedureId: procedure.id,
      startsAt: new Date("2026-04-27T10:00:00Z"),
    };
    await expect(
      createBooking(ctx, { ...base, durationMinutes: 0 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createBooking(ctx, { ...base, durationMinutes: -5 }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      createBooking(ctx, { ...base, durationMinutes: 1441 }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when notes exceeds 1000 chars", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    await expect(
      createBooking(ctx, {
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
        notes: "x".repeat(1001),
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("normalizes empty notes to null", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    const result = await createBooking(ctx, {
      customerId: customer.id,
      procedureId: procedure.id,
      startsAt: new Date("2026-04-27T10:00:00Z"),
      durationMinutes: 60,
      notes: "   ",
    });
    expect(result.booking.notes).toBeNull();
  });

  it("returns conflicts when overlapping a SCHEDULED booking", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);

    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

    const result = await createBooking(ctx, {
      customerId: customer.id,
      procedureId: procedure.id,
      startsAt: new Date("2026-04-27T10:30:00Z"),
      durationMinutes: 60,
    });

    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0]!.startsAt.toISOString()).toBe("2026-04-27T10:00:00.000Z");
  });

  it("excludes CANCELLED and NO_SHOW bookings from conflicts", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);

    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
        status: "CANCELLED",
      },
    });
    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:30:00Z"),
        durationMinutes: 60,
        status: "NO_SHOW",
      },
    });

    const result = await createBooking(ctx, {
      customerId: customer.id,
      procedureId: procedure.id,
      startsAt: new Date("2026-04-27T10:15:00Z"),
      durationMinutes: 30,
    });

    expect(result.conflicts).toEqual([]);
  });
});

describe("updateBooking", () => {
  it("updates partial fields", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    const booking = await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    const result = await updateBooking(ctx, booking.id, {
      durationMinutes: 90,
      status: "COMPLETED",
    });
    expect(result.booking.durationMinutes).toBe(90);
    expect(result.booking.status).toBe("COMPLETED");
    expect(result.booking.startsAt.toISOString()).toBe("2026-04-27T10:00:00.000Z");
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const otherCustomer = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    const otherProcedure = await prisma.procedure.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    const foreign = await prisma.booking.create({
      data: {
        workspaceId: other.workspaceId,
        customerId: otherCustomer.id,
        procedureId: otherProcedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

    await expect(
      updateBooking(ctx, foreign.id, { durationMinutes: 30 }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("ignores its own row when re-detecting conflicts on update", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    const booking = await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

    const result = await updateBooking(ctx, booking.id, { durationMinutes: 90 });
    expect(result.conflicts).toEqual([]);
  });
});

describe("deleteBooking", () => {
  it("deletes the row and returns true", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);
    const booking = await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    expect(await deleteBooking(ctx, booking.id)).toBe(true);
    expect(await prisma.booking.count({ where: { id: booking.id } })).toBe(0);
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const otherCustomer = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    const otherProcedure = await prisma.procedure.create({
      data: { workspaceId: other.workspaceId, name: "Theirs" },
    });
    const foreign = await prisma.booking.create({
      data: {
        workspaceId: other.workspaceId,
        customerId: otherCustomer.id,
        procedureId: otherProcedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    await expect(deleteBooking(ctx, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("detectConflicts", () => {
  it("returns overlapping SCHEDULED bookings, excluding ignoreId", async () => {
    const ctx = await makeCtx();
    const customer = await seedCustomer(ctx);
    const procedure = await seedProcedure(ctx);

    const a = await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: customer.id,
        procedureId: procedure.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

    const conflicts = await detectConflicts(ctx, {
      startsAt: new Date("2026-04-27T10:30:00Z"),
      durationMinutes: 60,
    });
    expect(conflicts.map((c) => c.id)).toEqual([a.id]);

    const conflictsIgnoringSelf = await detectConflicts(ctx, {
      startsAt: new Date("2026-04-27T10:30:00Z"),
      durationMinutes: 60,
      ignoreId: a.id,
    });
    expect(conflictsIgnoringSelf).toEqual([]);
  });
});
