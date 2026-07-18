import { expect, test } from "./fixtures";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

test("master can manage a booking through its full lifecycle", async ({
  page,
  signInAs,
}) => {
  const email = `bookings-${Date.now()}@example.com`;
  const { workspaceId } = await signInAs(email, "Booking Test");

  // Pre-seed one customer and two procedures
  await prisma.customer.create({
    data: { workspaceId, name: "Anna Existing" },
  });
  await prisma.procedure.create({
    data: { workspaceId, name: "Manicure" },
  });
  await prisma.procedure.create({
    data: { workspaceId, name: "Polish" },
  });

  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await expect(page.getByTestId("calendar-date-label")).toBeVisible();

  // 1. Add booking via top-right button — pick existing customer/procedure
  await page.getByTestId("booking-add").click();
  await page.getByTestId("booking-customer-select").selectOption({ label: "Anna Existing" });
  await page.getByTestId("booking-procedure-select").selectOption({ label: "Manicure" });
  await page.getByTestId("booking-procedure-add-row").click();
  await page.getByTestId("booking-procedure-select-extra").selectOption({ label: "Polish" });
  const today = new Date();
  const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  await page.getByTestId("booking-startsat").fill(`${ymd}T10:00`);
  await page.getByTestId("booking-duration").fill("60");
  await page.getByTestId("booking-save").click();

  await expect(
    page.getByTestId("booking-block").filter({ hasText: "Anna Existing" }),
  ).toBeVisible();
  await expect(page.getByTestId("booking-block").filter({ hasText: "Manicure + Polish" })).toBeVisible();

  // 2. Add via empty-slot click + inline "+ New customer"
  // 12:00 - 08:00 = 240 min; the first 18px are the label gutter.
  const timeline = page.getByTestId("timeline-empty");
  await timeline.waitFor({ state: "visible" });
  const box = await timeline.boundingBox();
  if (!box) throw new Error("timeline not visible");
  const closingTick = timeline.getByText("22:00");
  await expect(closingTick).toBeVisible();
  const closingTickBox = await closingTick.boundingBox();
  if (!closingTickBox) throw new Error("closing tick not visible");
  expect(closingTickBox.y).toBeGreaterThanOrEqual(box.y);
  expect(closingTickBox.y + closingTickBox.height).toBeLessThanOrEqual(
    box.y + box.height,
  );
  await page.mouse.click(box.x + box.width / 2, box.y + 18 + 240);

  // Dialog opens; use inline "+ New customer"
  await page.getByTestId("booking-new-customer-toggle").click();
  await page.getByTestId("booking-new-customer-name").fill("Walk-in");
  await page.getByTestId("booking-new-customer-save").click();
  // Dropdown re-renders with new customer; select it
  await page.getByTestId("booking-customer-select").selectOption({ label: "Walk-in" });
  await page.getByTestId("booking-procedure-select").selectOption({ label: "Manicure" });
  await page.getByTestId("booking-save").click();

  await expect(
    page.getByTestId("booking-block").filter({ hasText: "Walk-in" }),
  ).toBeVisible();

  // 3. Edit first booking → change status to CANCELLED
  await page
    .getByTestId("booking-block")
    .filter({ hasText: "Anna Existing" })
    .first()
    .click();
  await page.getByTestId("booking-status").selectOption("CANCELLED");
  await page.getByTestId("booking-procedure-add-row").click();
  await page.getByTestId("booking-procedure-select-extra").last().selectOption({ label: "Manicure" });
  await page.getByTestId("booking-save").click();

  // Cancelled bookings show in the banner above the timeline
  await expect(page.getByText(/Cancelled \/ No-show \(1\)/)).toBeVisible();
  await expect(page.getByText("Manicure + Polish + Manicure")).toBeVisible();

  // 4. Click the cancelled banner entry → Delete with confirmation
  await page.getByTestId("booking-block").filter({ hasText: "Anna Existing" }).click();
  await page.getByTestId("booking-delete").click();
  await page.getByRole("button", { name: /^delete$/i }).click();

  await expect(page.getByText(/Cancelled \/ No-show/)).not.toBeVisible();
  await expect(
    page.getByTestId("booking-block").filter({ hasText: "Anna Existing" }),
  ).not.toBeVisible();

  // 5. Day navigation: Prev → no Walk-in → Today → Walk-in still there
  await page.getByTestId("calendar-prev").click();
  await expect(
    page.getByTestId("booking-block").filter({ hasText: "Walk-in" }),
  ).not.toBeVisible();
  await page.getByTestId("calendar-today").click();
  await expect(
    page.getByTestId("booking-block").filter({ hasText: "Walk-in" }),
  ).toBeVisible();

  // 6. Conflict path: add a booking overlapping the ~12:00 Walk-in
  await page.getByTestId("booking-add").click();
  await page.getByTestId("booking-customer-select").selectOption({ label: "Walk-in" });
  await page.getByTestId("booking-procedure-select").selectOption({ label: "Manicure" });
  await page.getByTestId("booking-startsat").fill(`${ymd}T12:30`);
  await page.getByTestId("booking-duration").fill("60");
  await page.getByTestId("booking-save").click();

  // Conflict banner appears (booking was saved but overlaps)
  await expect(page.getByTestId("booking-conflict-banner")).toBeVisible();
  await page.getByTestId("booking-conflict-confirm").click();

  // Both Walk-in blocks visible, side-by-side
  await expect(page.getByTestId("booking-block").filter({ hasText: "Walk-in" })).toHaveCount(2);
});

test("calendar keeps the closing hour tick inside the desktop timeline frame", async ({
  page,
  signInAs,
}) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await signInAs(`calendar-desktop-${Date.now()}@example.com`, "Calendar Desktop");

  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();

  const timeline = page.getByTestId("timeline-empty");
  await timeline.waitFor({ state: "visible" });
  const box = await timeline.boundingBox();
  if (!box) throw new Error("timeline not visible");

  const closingTick = timeline.getByText("22:00");
  await expect(closingTick).toBeVisible();
  const closingTickBox = await closingTick.boundingBox();
  if (!closingTickBox) throw new Error("closing tick not visible");

  const labelBoxes = await Promise.all(
    ["19:00", "20:00", "21:00", "22:00"].map(async (label) => {
      const labelBox = await timeline.getByText(label).boundingBox();
      if (!labelBox) throw new Error(`${label} tick not visible`);
      return labelBox;
    }),
  );
  const labelCenters = labelBoxes.map((labelBox) => labelBox.y + labelBox.height / 2);
  const labelGaps = labelCenters.slice(1).map((center, i) => center - labelCenters[i]!);

  expect(box.height).toBeLessThan(1050);
  expect(closingTickBox.y).toBeGreaterThanOrEqual(box.y);
  expect(closingTickBox.y + closingTickBox.height).toBeLessThanOrEqual(
    box.y + box.height,
  );
  expect(box.y + box.height - (closingTickBox.y + closingTickBox.height)).toBeLessThan(24);
  expect(Math.abs(labelGaps[2]! - labelGaps[1]!)).toBeLessThanOrEqual(1);
  expect(Math.abs(labelGaps[2]! - labelGaps[0]!)).toBeLessThanOrEqual(1);
});

test("master can search and select procedures when there are more than 5 options", async ({
  page,
  signInAs,
}) => {
  const email = `combobox-${Date.now()}@example.com`;
  const { workspaceId } = await signInAs(email, "Combobox Test");

  // Create 6 procedures to trigger the combobox search input
  for (let i = 1; i <= 6; i++) {
    await prisma.procedure.create({
      data: { workspaceId, name: `Procedure Extra ${i}` },
    });
  }

  await page.goto("/calendar");
  await page.getByTestId("booking-add").click();

  const procedureInput = page.getByTestId("booking-procedure-select");
  await procedureInput.click();

  // Verify the list has items
  await expect(page.getByRole("option", { name: "Procedure Extra 1" })).toBeVisible();

  // Type a query to filter
  await procedureInput.fill("Extra 5");
  await expect(page.getByRole("option", { name: "Procedure Extra 1" })).not.toBeVisible();
  const option5 = page.getByRole("option", { name: "Procedure Extra 5" });
  await expect(option5).toBeVisible();

  // Click the filtered option
  await option5.click();

  // Input should now show chosen option label
  await expect(procedureInput).toHaveValue("Procedure Extra 5");
});
