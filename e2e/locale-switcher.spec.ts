import { expect, test } from "./fixtures";

test.describe("locale switcher", () => {
  test.beforeEach(async ({ page, context, signInAs }) => {
    await context.clearCookies();
    await signInAs("switcher-test@example.com", "Switcher Test");
  });

  test("switches to UK and persists after reload", async ({ page }) => {
    await page.goto("/dashboard");

    // Default locale is EN
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

    // Open account menu
    await page.getByRole("button", { name: "Account menu" }).click();

    // Click UK
    await page.getByRole("button", { name: "UK" }).click();

    // Wait for re-render — heading should be in Ukrainian
    await expect(page.getByRole("heading", { name: "Панель" })).toBeVisible();

    // Reload — locale should persist
    await page.reload();
    await expect(page.getByRole("heading", { name: "Панель" })).toBeVisible();

    // Switch back to EN
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "EN" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });
});
