import { expect, test } from "./fixtures";

test("master can add, edit and delete a procedure", async ({ page, signInAs }) => {
  await signInAs(`procedures-${Date.now()}@example.com`, "Proc Test");
  await page.goto("/procedures");
  await expect(page.getByRole("heading", { name: "Procedures" })).toBeVisible();

  // Empty state — add first procedure via CTA
  await page.getByTestId("procedure-add-empty").click();
  await page.getByLabel("Name").fill("Manicure");
  await page.getByLabel("Price (optional)").fill("30");
  await page.getByRole("button", { name: "Save" }).click();

  // Row appears with correct name and price
  const row = page.getByTestId("procedure-row").filter({ hasText: "Manicure" });
  await expect(row).toBeVisible();
  await expect(row.getByTestId("procedure-price")).toHaveText("30");

  // Edit — rename and clear price
  await row.getByTestId("procedure-edit").click();
  const nameInput = page.getByLabel("Name");
  await nameInput.fill("Full Manicure");
  await page.getByLabel("Price (optional)").fill("");
  await page.getByRole("button", { name: "Save" }).click();

  const updatedRow = page.getByTestId("procedure-row").filter({ hasText: "Full Manicure" });
  await expect(updatedRow).toBeVisible();
  await expect(updatedRow.getByTestId("procedure-price")).toHaveText("—");

  // Delete with confirmation dialog
  await updatedRow.getByTestId("procedure-delete").click();
  await page.getByRole("button", { name: /^delete$/i }).click();

  await expect(page.getByTestId("procedure-row").filter({ hasText: "Full Manicure" })).not.toBeVisible();
  // After deletion, empty state should reappear
  await expect(page.getByText("No procedures yet")).toBeVisible();
});
