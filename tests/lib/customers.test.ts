import { describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";
import { NotFoundError, ValidationError } from "@/lib/errors";
import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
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
    await prisma.booking.create({
      data: {
        workspaceId: ctx.workspaceId,
        customerId: c.id,
        procedureId: proc.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });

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
