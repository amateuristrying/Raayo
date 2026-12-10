import { test, expect } from "@playwright/test";

const APK =
  "https://github.com/amateuristrying/Raayo/releases/latest/download/raayo-android.apk";

test("downloads page offers Android, iOS (coming soon) and the web app", async ({ page }) => {
  await page.goto("/downloads");
  await expect(page).toHaveTitle(/Download Raayo/);
  await expect(page.getByRole("heading", { level: 1, name: "Get Raayo" })).toBeVisible();

  const android = page.getByRole("link", { name: "Download APK" });
  await expect(android).toHaveAttribute("href", APK);

  // iOS isn't out yet: a plain "Coming soon" label, not a link.
  await expect(page.getByText("Coming soon", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /App Store/ })).toHaveCount(0);

  await page.getByRole("link", { name: "Try on the web" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});

test("/download redirects to /downloads", async ({ page }) => {
  await page.goto("/download");
  await expect(page).toHaveURL(/\/downloads$/);
});

test("landing page nav links to the downloads page on desktop and phone", async ({ page }) => {
  for (const viewport of [
    { width: 1440, height: 960 },
    { width: 375, height: 812 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    const icon = page.frameLocator("iframe").getByRole("link", { name: "Download Raayo" });
    await expect(icon).toBeVisible();
    await expect(icon).toHaveAttribute("href", "/downloads");
  }
});
