import { describe, expect, it } from "vitest";
import { createYoga } from "graphql-yoga";
import { schema } from "@/graphql/schema";
import { buildContext } from "@/graphql/context";
import { prisma } from "@/lib/prisma";
import { provisionDefaultWorkspace } from "@/lib/workspace";

async function querySchema(doc: string, variables: Record<string, unknown>, userId: string) {
  const yoga = createYoga({
    schema,
    context: () => buildContext({ user: { id: userId } }),
  });
  const res = await yoga.fetch("http://local/graphql", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: doc, variables }),
  });
  return res.json() as Promise<Record<string, unknown>>;
}

const QUERY = /* GraphQL */ `
  query Bookings($from: DateTime!, $to: DateTime!) {
    bookings(from: $from, to: $to) {
      id
      startsAt
      durationMinutes
      status
      notes
      customer {
        id
        name
      }
      procedures {
        id
        name
      }
    }
  }
`;

describe("bookings query", () => {
  it("returns empty array for a fresh user", async () => {
    const user = await prisma.user.create({
      data: { email: "gql-bk-empty@test.com", name: "Empty" },
    });
    await provisionDefaultWorkspace(user.id);
    const body = await querySchema(
      QUERY,
      {
        from: "2026-04-27T00:00:00.000Z",
        to: "2026-04-28T00:00:00.000Z",
      },
      user.id,
    );
    expect(body.errors).toBeUndefined();
    expect((body.data as Record<string, unknown>)["bookings"]).toEqual([]);
  });

  it("returns workspace-scoped bookings ordered by startsAt with relations resolved", async () => {
    const user = await prisma.user.create({
      data: { email: "gql-bk-scoped@test.com", name: "Scoped" },
    });
    const wsId = await provisionDefaultWorkspace(user.id);

    const cust = await prisma.customer.create({
      data: { workspaceId: wsId, name: "Anna" },
    });
    const proc = await prisma.procedure.create({
      data: { workspaceId: wsId, name: "Manicure" },
    });
    const polish = await prisma.procedure.create({
      data: { workspaceId: wsId, name: "Polish" },
    });

    const later = await prisma.booking.create({
      data: {
        workspaceId: wsId,
        customerId: cust.id,
        startsAt: new Date("2026-04-27T11:00:00Z"),
        durationMinutes: 60,
      },
    });
    await prisma.bookingProcedure.createMany({
      data: [
        { bookingId: later.id, procedureId: proc.id, position: 0 },
        { bookingId: later.id, procedureId: polish.id, position: 1 },
        { bookingId: later.id, procedureId: proc.id, position: 2 },
      ],
    });
    const earlier = await prisma.booking.create({
      data: {
        workspaceId: wsId,
        customerId: cust.id,
        startsAt: new Date("2026-04-27T09:00:00Z"),
        durationMinutes: 30,
      },
    });
    await prisma.bookingProcedure.create({
      data: { bookingId: earlier.id, procedureId: proc.id, position: 0 },
    });

    // Other workspace booking that must NOT be returned
    const other = await prisma.user.create({ data: { email: "gql-bk-other@test.com" } });
    const otherWs = await provisionDefaultWorkspace(other.id);
    const otherCust = await prisma.customer.create({
      data: { workspaceId: otherWs, name: "Foreign" },
    });
    const otherProc = await prisma.procedure.create({
      data: { workspaceId: otherWs, name: "Foreign" },
    });
    const otherBooking = await prisma.booking.create({
      data: {
        workspaceId: otherWs,
        customerId: otherCust.id,
        startsAt: new Date("2026-04-27T10:00:00Z"),
        durationMinutes: 60,
      },
    });
    await prisma.bookingProcedure.create({
      data: { bookingId: otherBooking.id, procedureId: otherProc.id, position: 0 },
    });

    const body = await querySchema(
      QUERY,
      {
        from: "2026-04-27T00:00:00.000Z",
        to: "2026-04-28T00:00:00.000Z",
      },
      user.id,
    );

    expect(body.errors).toBeUndefined();
    const bookings = (body.data as Record<string, unknown>)["bookings"] as Array<{
      startsAt: string;
      customer: { name: string };
      procedures: { name: string }[];
    }>;
    expect(bookings).toHaveLength(2);
    expect(bookings.map((b) => b.startsAt)).toEqual([
      "2026-04-27T09:00:00.000Z",
      "2026-04-27T11:00:00.000Z",
    ]);
    expect(bookings[0]!.customer.name).toBe("Anna");
    expect(bookings[0]!.procedures.map((p) => p.name)).toEqual(["Manicure"]);
    expect(bookings[1]!.procedures.map((p) => p.name)).toEqual([
      "Manicure",
      "Polish",
      "Manicure",
    ]);
  });
});
