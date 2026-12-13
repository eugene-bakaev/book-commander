import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

// A click that lands before hydration is dropped, so retry until the menu opens.
async function openAccountMenu(page: Page) {
  const dropdown = page.locator('[data-slot="dropdown-menu-content"]');
  await expect(async () => {
    if (!(await dropdown.isVisible())) {
      await page.getByTestId("account-menu-trigger").click();
    }
    await expect(dropdown).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return dropdown;
}

test.describe("locale switcher", () => {
  test.beforeEach(async ({ page, context, signInAs }) => {
    await context.clearCookies();
    await signInAs("switcher-test@example.com", "Switcher Test");
  });

  test("switches to UK and persists after reload", async ({ page }) => {
    await page.goto("/dashboard");

    // Default locale is EN
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

    // Open account menu and click UK
    const menu = await openAccountMenu(page);
    await menu.getByRole("button", { name: "UK" }).click();

    // Wait for re-render — heading should be in Ukrainian
    await expect(page.getByRole("heading", { name: "Панель" })).toBeVisible();

    // Reload — locale should persist
    await page.reload();
    await expect(page.getByRole("heading", { name: "Панель" })).toBeVisible();

    // Switch back to EN
    const dropdown = await openAccountMenu(page);
    await dropdown.getByRole("button", { name: "EN" }).click();
    await page.waitForLoadState("networkidle");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  });
});
