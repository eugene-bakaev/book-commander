import { expect, test } from "./fixtures";
import { PrismaClient, type BookingStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function createBookingWithProcedures(args: {
  workspaceId: string;
  customerName: string;
  procedureIds: string[];
  startsAt: Date;
  status: BookingStatus;
}) {
  const customer = await prisma.customer.create({
    data: { workspaceId: args.workspaceId, name: args.customerName },
  });

  return prisma.$transaction(async (tx) => {
    const booking = await tx.booking.create({
      data: {
        workspaceId: args.workspaceId,
        customerId: customer.id,
        startsAt: args.startsAt,
        durationMinutes: 45,
        status: args.status,
      },
    });

    await tx.bookingProcedure.createMany({
      data: args.procedureIds.map((procedureId, position) => ({
        bookingId: booking.id,
        procedureId,
        position,
      })),
    });

    return booking;
  });
}

test("dashboard shows the 10 most recent past bookings", async ({
  page,
  signInAs,
}) => {
  const email = `dashboard-${Date.now()}@example.com`;
  const { workspaceId } = await signInAs(email, "Dashboard Test");

  const manicure = await prisma.procedure.create({
    data: { workspaceId, name: "Manicure" },
  });
  const polish = await prisma.procedure.create({
    data: { workspaceId, name: "Polish" },
  });

  const statuses: BookingStatus[] = [
    "COMPLETED",
    "CANCELLED",
    "NO_SHOW",
    "SCHEDULED",
  ];
  const now = Date.now();

  for (let i = 1; i <= 12; i++) {
    await createBookingWithProcedures({
      workspaceId,
      customerName: `Past ${String(i).padStart(2, "0")}`,
      procedureIds: i === 1 ? [manicure.id, polish.id] : [manicure.id],
      startsAt: new Date(now - i * 60 * 60 * 1000),
      status: statuses[(i - 1) % statuses.length]!,
    });
  }

  await page.goto("/dashboard");

  await expect(page.getByRole("heading", { name: "Past bookings" })).toBeVisible();
  await expect(page.getByTestId("dashboard-past-row")).toHaveCount(10);

  const rows = page.getByTestId("dashboard-past-row");
  await expect(rows.first()).toContainText("Past 01");
  await expect(rows.first()).toContainText("Manicure + Polish");
  await expect(rows.nth(1)).toContainText("Past 02");

  await expect(rows.filter({ hasText: "Completed" }).first()).toBeVisible();
  await expect(rows.filter({ hasText: "Cancelled" }).first()).toBeVisible();
  await expect(rows.filter({ hasText: "No-show" }).first()).toBeVisible();
  await expect(rows.filter({ hasText: "Scheduled" }).first()).toBeVisible();

  await expect(page.getByText("Past 11")).not.toBeVisible();
  await expect(page.getByText("Past 12")).not.toBeVisible();
});
