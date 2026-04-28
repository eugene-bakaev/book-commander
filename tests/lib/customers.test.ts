import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  getCustomerStats,
  listCustomers,
  listCustomerUpcomingBookings,
  listCustomerPastBookings,
  updateCustomer,
} from "@/lib/customers";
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

describe("listCustomers", () => {
  it("returns empty array when none exist", async () => {
    const ctx = await makeCtx();
    expect(await listCustomers(ctx)).toEqual([]);
  });

  it("returns customers ordered by name asc (case-insensitive)", async () => {
    const ctx = await makeCtx();
    await prisma.customer.create({ data: { workspaceId: ctx.workspaceId, name: "Charlie" } });
    await prisma.customer.create({ data: { workspaceId: ctx.workspaceId, name: "alice" } });
    await prisma.customer.create({ data: { workspaceId: ctx.workspaceId, name: "Bob" } });
    const rows = await listCustomers(ctx);
    expect(rows.map((r) => r.name)).toEqual(["alice", "Bob", "Charlie"]);
  });

  it("does not return customers from other workspaces", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    await prisma.customer.create({ data: { workspaceId: other.workspaceId, name: "Theirs" } });
    await prisma.customer.create({ data: { workspaceId: ctx.workspaceId, name: "Mine" } });
    const rows = await listCustomers(ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.name).toBe("Mine");
  });
});

describe("createCustomer", () => {
  it("creates with all fields", async () => {
    const ctx = await makeCtx();
    const c = await createCustomer(ctx, {
      name: "Jane Doe",
      phone: "+1 555 0100",
      notes: "Allergic to acrylic",
    });
    expect(c.name).toBe("Jane Doe");
    expect(c.phone).toBe("+1 555 0100");
    expect(c.notes).toBe("Allergic to acrylic");
    expect(c.workspaceId).toBe(ctx.workspaceId);
  });

  it("trims whitespace from name, phone, and notes", async () => {
    const ctx = await makeCtx();
    const c = await createCustomer(ctx, {
      name: "  Jane  ",
      phone: "  555  ",
      notes: "  hi  ",
    });
    expect(c.name).toBe("Jane");
    expect(c.phone).toBe("555");
    expect(c.notes).toBe("hi");
  });

  it("stores null phone and notes when empty strings are passed", async () => {
    const ctx = await makeCtx();
    const c = await createCustomer(ctx, { name: "Jane", phone: "", notes: "" });
    expect(c.phone).toBeNull();
    expect(c.notes).toBeNull();
  });

  it("stores null phone and notes when fields are omitted", async () => {
    const ctx = await makeCtx();
    const c = await createCustomer(ctx, { name: "Jane" });
    expect(c.phone).toBeNull();
    expect(c.notes).toBeNull();
  });

  it("throws ValidationError when name is empty", async () => {
    const ctx = await makeCtx();
    await expect(createCustomer(ctx, { name: "" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when name is only whitespace", async () => {
    const ctx = await makeCtx();
    await expect(createCustomer(ctx, { name: "   " })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when name exceeds 200 chars", async () => {
    const ctx = await makeCtx();
    await expect(
      createCustomer(ctx, { name: "x".repeat(201) }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when phone exceeds 50 chars", async () => {
    const ctx = await makeCtx();
    await expect(
      createCustomer(ctx, { name: "Jane", phone: "9".repeat(51) }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws ValidationError when notes exceeds 2000 chars", async () => {
    const ctx = await makeCtx();
    await expect(
      createCustomer(ctx, { name: "Jane", notes: "x".repeat(2001) }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("updateCustomer", () => {
  it("updates all provided fields", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Old", phone: "111", notes: "old" },
    });
    const updated = await updateCustomer(ctx, c.id, {
      name: "New",
      phone: "222",
      notes: "new",
    });
    expect(updated.name).toBe("New");
    expect(updated.phone).toBe("222");
    expect(updated.notes).toBe("new");
  });

  it("clears phone when empty string is passed", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Jane", phone: "111" },
    });
    const updated = await updateCustomer(ctx, c.id, { phone: "" });
    expect(updated.phone).toBeNull();
  });

  it("clears notes when null is passed", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Jane", notes: "old" },
    });
    const updated = await updateCustomer(ctx, c.id, { notes: null });
    expect(updated.notes).toBeNull();
  });

  it("leaves fields unchanged when not provided", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Keep", phone: "123", notes: "stay" },
    });
    const updated = await updateCustomer(ctx, c.id, { name: "Renamed" });
    expect(updated.name).toBe("Renamed");
    expect(updated.phone).toBe("123");
    expect(updated.notes).toBe("stay");
  });

  it("throws ValidationError when updating to empty name", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Jane" },
    });
    await expect(updateCustomer(ctx, c.id, { name: "" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Foreign" },
    });
    await expect(
      updateCustomer(ctx, foreign.id, { name: "Steal" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("deleteCustomer", () => {
  it("deletes the customer and returns true", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Gone" },
    });
    const result = await deleteCustomer(ctx, c.id);
    expect(result).toBe(true);
    expect(await prisma.customer.count({ where: { id: c.id } })).toBe(0);
  });

  it("throws NotFoundError for cross-workspace id", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "X" },
    });
    await expect(deleteCustomer(ctx, foreign.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("throws ValidationError when the customer has bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Has Bookings" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Mani" },
    });
    await makeBooking(ctx, c.id, proc.id, new Date("2026-04-27T10:00:00Z"));

    await expect(deleteCustomer(ctx, c.id)).rejects.toBeInstanceOf(ValidationError);
    await expect(deleteCustomer(ctx, c.id)).rejects.toThrow(
      /has bookings; cancel or delete them first/i,
    );
  });
});

describe("getCustomer", () => {
  it("returns the customer when id matches the workspace", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Jane" },
    });
    const result = await getCustomer(ctx, c.id);
    expect(result?.id).toBe(c.id);
    expect(result?.name).toBe("Jane");
  });

  it("returns null when the id does not exist", async () => {
    const ctx = await makeCtx();
    const result = await getCustomer(ctx, "non-existent-id");
    expect(result).toBeNull();
  });

  it("returns null for a customer in another workspace", async () => {
    const ctx = await makeCtx();
    const other = await makeCtx("Other");
    const foreign = await prisma.customer.create({
      data: { workspaceId: other.workspaceId, name: "Foreign" },
    });
    const result = await getCustomer(ctx, foreign.id);
    expect(result).toBeNull();
  });
});

async function makeBooking(
  ctx: GraphQLContext,
  customerId: string,
  procedureId: string,
  startsAt: Date,
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW" = "SCHEDULED",
) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId,
        startsAt,
        durationMinutes: 60,
        status,
      },
    });
    await tx.bookingProcedure.create({
      data: { bookingId: booking.id, procedureId, position: 0 },
    });
    return booking;
  });
}

describe("getCustomerStats", () => {
  it("returns all-zero stats when the customer has no bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Empty" },
    });
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats).toEqual({
      totalBookings: 0,
      completedBookings: 0,
      noShowBookings: 0,
      cancelledBookings: 0,
      pastBookingsCount: 0,
      lastVisit: null,
      nextVisit: null,
      totalSpent: 0,
    });
  });

  it("counts bookings by status", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Mixed" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Mani" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "NO_SHOW");
    await makeBooking(ctx, c.id, proc.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.totalBookings).toBe(5);
    expect(stats.completedBookings).toBe(2);
    expect(stats.noShowBookings).toBe(1);
    expect(stats.cancelledBookings).toBe(1);
  });

  it("computes pastBookingsCount as bookings with startsAt < now (any status)", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const future = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.pastBookingsCount).toBe(2);
  });

  it("returns the latest COMPLETED startsAt as lastVisit", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const older = new Date("2026-01-01T10:00:00Z");
    const newer = new Date("2026-03-01T10:00:00Z");
    await makeBooking(ctx, c.id, proc.id, older, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, newer, "COMPLETED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.lastVisit?.toISOString()).toBe(newer.toISOString());
  });

  it("returns null lastVisit when no COMPLETED bookings exist", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    await makeBooking(ctx, c.id, proc.id, new Date("2026-01-01"), "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.lastVisit).toBeNull();
  });

  it("returns the earliest future SCHEDULED startsAt as nextVisit", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const sooner = new Date(Date.now() + 1 * 24 * 60 * 60 * 1000);
    const later = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, later, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, sooner, "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.nextVisit?.getTime()).toBe(sooner.getTime());
  });

  it("returns null nextVisit when no future SCHEDULED bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await makeBooking(ctx, c.id, proc.id, past, "SCHEDULED");
    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.nextVisit).toBeNull();
  });

  it("sums procedure.price for COMPLETED bookings into totalSpent", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const procA = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "A", price: "30.00" },
    });
    const procB = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "B", price: "45.50" },
    });
    const procFree = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "Free" },
    });
    const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const duplicateProcedureBooking = await makeBooking(
      ctx,
      c.id,
      procA.id,
      past,
      "COMPLETED",
    );
    await prisma.bookingProcedure.create({
      data: {
        bookingId: duplicateProcedureBooking.id,
        procedureId: procA.id,
        position: 1,
      },
    });
    await makeBooking(ctx, c.id, procB.id, past, "COMPLETED");
    await makeBooking(ctx, c.id, procFree.id, past, "COMPLETED");
    // SCHEDULED & CANCELLED should NOT contribute
    await makeBooking(ctx, c.id, procA.id, past, "CANCELLED");
    await makeBooking(ctx, c.id, procA.id, new Date(Date.now() + 86400000), "SCHEDULED");

    const stats = await getCustomerStats(ctx, c.id);
    expect(stats.totalSpent).toBe(105.5);
  });
});

describe("listCustomerUpcomingBookings", () => {
  it("returns SCHEDULED bookings with startsAt >= now, ordered ascending", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const t1 = new Date(Date.now() + 1 * 86400000);
    const t2 = new Date(Date.now() + 2 * 86400000);
    const t3 = new Date(Date.now() + 3 * 86400000);
    await makeBooking(ctx, c.id, proc.id, t3, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, t1, "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, t2, "SCHEDULED");

    const rows = await listCustomerUpcomingBookings(ctx, c.id);
    expect(rows.map((r) => r.startsAt.getTime())).toEqual([
      t1.getTime(),
      t2.getTime(),
      t3.getTime(),
    ]);
  });

  it("excludes past bookings and non-SCHEDULED statuses", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const past = new Date(Date.now() - 86400000);
    const future = new Date(Date.now() + 86400000);
    await makeBooking(ctx, c.id, proc.id, past, "SCHEDULED");      // past — excluded
    await makeBooking(ctx, c.id, proc.id, future, "COMPLETED");    // future but not SCHEDULED — excluded
    await makeBooking(ctx, c.id, proc.id, future, "CANCELLED");    // excluded
    await makeBooking(ctx, c.id, proc.id, future, "NO_SHOW");      // excluded
    await makeBooking(ctx, c.id, proc.id, future, "SCHEDULED");    // included

    const rows = await listCustomerUpcomingBookings(ctx, c.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("SCHEDULED");
  });

  it("does not return bookings from other customers", async () => {
    const ctx = await makeCtx();
    const c1 = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Mine" },
    });
    const c2 = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "Theirs" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const future = new Date(Date.now() + 86400000);
    await makeBooking(ctx, c2.id, proc.id, future, "SCHEDULED");
    await makeBooking(ctx, c1.id, proc.id, future, "SCHEDULED");

    const rows = await listCustomerUpcomingBookings(ctx, c1.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.customerId).toBe(c1.id);
  });
});

describe("listCustomerPastBookings", () => {
  it("returns bookings with startsAt < now (any status), ordered descending", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    const t1 = new Date(Date.now() - 1 * 86400000);
    const t2 = new Date(Date.now() - 2 * 86400000);
    const t3 = new Date(Date.now() - 3 * 86400000);
    await makeBooking(ctx, c.id, proc.id, t3, "COMPLETED");
    await makeBooking(ctx, c.id, proc.id, t1, "NO_SHOW");
    await makeBooking(ctx, c.id, proc.id, t2, "CANCELLED");

    const rows = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 20 });
    expect(rows.map((r) => r.startsAt.getTime())).toEqual([
      t1.getTime(),
      t2.getTime(),
      t3.getTime(),
    ]);
  });

  it("respects skip and take", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    for (let i = 1; i <= 5; i++) {
      await makeBooking(
        ctx,
        c.id,
        proc.id,
        new Date(Date.now() - i * 86400000),
        "COMPLETED",
      );
    }

    const page1 = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 2 });
    const page2 = await listCustomerPastBookings(ctx, c.id, { skip: 2, take: 2 });
    expect(page1).toHaveLength(2);
    expect(page2).toHaveLength(2);
    expect(page1.map((r) => r.id)).not.toEqual(page2.map((r) => r.id));
  });

  it("excludes future bookings", async () => {
    const ctx = await makeCtx();
    const c = await prisma.customer.create({
      data: { workspaceId: ctx.workspaceId, name: "C" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: ctx.workspaceId, name: "P" },
    });
    await makeBooking(ctx, c.id, proc.id, new Date(Date.now() + 86400000), "SCHEDULED");
    await makeBooking(ctx, c.id, proc.id, new Date(Date.now() - 86400000), "COMPLETED");

    const rows = await listCustomerPastBookings(ctx, c.id, { skip: 0, take: 20 });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe("COMPLETED");
  });
});
