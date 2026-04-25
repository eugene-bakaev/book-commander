import { test, expect } from "./fixtures";

test("signed-in user sees their workspace name and can sign out", async ({ page, signInAs }) => {
  await signInAs("smoke@example.com", "Smoke Test");

  await page.goto("/calendar");
  await expect(page).toHaveURL(/\/calendar/);
  await expect(page.getByText("Smoke's workspace")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();

  await page.getByLabel("Account menu").click();
  await page.getByText("Sign out").click();

  await expect(page).toHaveURL(/\/sign-in/);
});
