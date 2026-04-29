import { expect, test } from "./fixtures";

test("master can add, edit and delete a customer", async ({ page, signInAs }) => {
  await signInAs(`customers-${Date.now()}@example.com`, "Cust Test");
  await page.goto("/customers");
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();

  // Empty state — add first customer via CTA
  await page.getByTestId("customer-add-empty").click();
  await page.getByLabel("Customer name").fill("Jane Doe");
  await page.getByLabel("Customer phone (optional)").fill("+1 555 0100");
  await page.getByLabel("Customer notes (optional)").fill("Allergic to acrylic");
  await page.getByRole("button", { name: "Save" }).click();

  // Row appears with correct name and phone
  const row = page.getByTestId("customer-row").filter({ hasText: "Jane Doe" });
  await expect(row).toBeVisible();
  await expect(row.getByTestId("customer-phone")).toHaveText("+1 555 0100");

  // Edit — rename and clear phone
  await row.getByTestId("customer-edit").click();
  await page.getByLabel("Customer name").fill("Jane Smith");
  await page.getByLabel("Customer phone (optional)").fill("");
  await page.getByRole("button", { name: "Save" }).click();

  const updatedRow = page.getByTestId("customer-row").filter({ hasText: "Jane Smith" });
  await expect(updatedRow).toBeVisible();
  await expect(updatedRow.getByTestId("customer-phone")).toHaveText("—");

  // Delete with confirmation dialog
  await updatedRow.getByTestId("customer-delete").click();
  await page.getByRole("button", { name: /^delete$/i }).click();

  await expect(page.getByTestId("customer-row").filter({ hasText: "Jane Smith" })).not.toBeVisible();
  // After deletion, empty state should reappear
  await expect(page.getByText("No customers yet")).toBeVisible();
});
