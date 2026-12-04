import { expect, test } from "@playwright/test";

test("paginates real categories and preserves browser history", async ({
  page,
}) => {
  await page.goto("/categories?limit=1");
  await expect(page.getByRole("link", { name: "Test economy" })).toBeVisible();
  await page.getByRole("button", { name: "Next page" }).click();
  await expect(
    page.getByRole("link", { name: "Test technology" }),
  ).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: "Test economy" })).toBeVisible();
});

test("discovers a persisted category, event, market and rules through the real API", async ({
  page,
}) => {
  await page.goto("/categories");
  await page.getByRole("link", { name: "Test economy" }).click();
  await expect(
    page.getByRole("heading", { name: "Test economy" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Browse events" }).click();
  await page.getByRole("link", { name: /Test announcement/ }).click();
  await expect(
    page.getByRole("heading", { name: "Test announcement" }),
  ).toBeVisible();
  await page
    .getByRole("link", { name: "Explore this event's markets" })
    .click();
  await page
    .getByRole("link", { name: /Will the test announcement occur/ })
    .click();
  await expect(
    page.getByText("Only the synthetic official announcement qualifies."),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Test source" })).toHaveAttribute(
    "href",
    "https://example.invalid/announcement",
  );
  await expect(page.getByRole("radio", { name: /Yes\s+50%/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in to predict" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Resolution rules" }),
  ).toBeVisible();
  await expect(page.getByText("Local demo profile")).toHaveCount(0);
  await page.screenshot({
    path: "test-results/catalog-desktop.png",
    fullPage: true,
  });
});
test("search, hidden records, validation and unavailable account flows are explicit", async ({
  page,
}) => {
  await page.goto("/search");
  await page
    .getByRole("textbox", { name: "Search markets" })
    .fill("not in the database");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(
    page.getByText("No published markets match this selection."),
  ).toBeVisible();
  await page.goto("/events/hidden-event");
  await expect(page.getByRole("alert")).toContainText(
    "This record is not available.",
  );
  await page.goto("/events?limit=999");
  await expect(page.getByRole("alert")).toContainText(
    "These filters are not valid.",
  );
  await page.goto("/portfolio");
  await expect(page.getByText("Sign in to see your portfolio.")).toBeVisible();
});
test("recovers from a failed read and ignores a cancelled stale request", async ({
  page,
}) => {
  let reject = true;
  await page.route("**/api/v1/events?**", async (route) => {
    if (reject)
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: '{"error":{}}',
      });
    else await route.continue();
  });
  await page.goto("/events");
  await expect(page.getByRole("alert")).toBeVisible();
  reject = false;
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(
    page.getByRole("link", { name: /Test announcement/ }),
  ).toBeVisible();
  await page.route("**/api/v1/markets?**", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue().catch(() => {});
  });
  await page.goto("/explore");
  await page
    .getByRole("navigation", { name: "Catalog sections" })
    .getByRole("link", { name: "Categories" })
    .click();
  await expect(page.getByRole("link", { name: "Test economy" })).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Will the test announcement occur/ }),
  ).toHaveCount(0);
});
test("mobile navigation and detail content fit without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/markets/test-question");
  await expect(
    page.getByRole("heading", { name: "Resolution rules" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .getByRole("navigation", { name: "Mobile navigation" })
    .getByRole("link", { name: "Events", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: /Test announcement/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/catalog-mobile.png",
    fullPage: true,
  });
});

test("signs in, predicts with real points, bookmarks and sees the position in the portfolio", async ({
  page,
}) => {
  await page.goto("/markets/test-question");
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Sign in" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Email").fill("e2e@example.invalid");
  await dialog
    .getByLabel("Password", { exact: true })
    .fill("wrong-password-123");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText(
    "That email and password don't match.",
  );
  await dialog
    .getByLabel("Password", { exact: true })
    .fill("correct-horse-battery-staple");
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByLabel("1000 points available")).toBeVisible();

  await page.getByRole("button", { name: "250", exact: true }).click();
  await expect(page.getByText(/shares for 250 pts/)).toBeVisible();
  await page.getByRole("button", { name: "Predict Yes" }).click();
  await expect(
    page.getByText("Prediction placed: Yes for 250 pts"),
  ).toBeVisible();
  await expect(page.getByLabel("750 points available")).toBeVisible();
  await expect(page.getByText(/250 pts traded/).first()).toBeVisible();

  await page.getByRole("button", { name: "Bookmark", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Bookmarked" }),
  ).toHaveAttribute("aria-pressed", "true");

  await page.reload();
  await expect(page.getByLabel("750 points available")).toBeVisible();
  await page.goto("/portfolio");
  await expect(
    page.getByRole("link", { name: /Will the test announcement occur/ }),
  ).toBeVisible();
  await page.getByRole("tab", { name: "Activity" }).click();
  await expect(page.getByText("Welcome points")).toBeVisible();
  await expect(page.getByText("-250")).toBeVisible();
  await page.goto("/bookmarks");
  await expect(
    page.getByRole("link", { name: "Will the test announcement occur?" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/portfolio-desktop.png",
    fullPage: true,
  });

  await page.getByRole("button", { name: "Open account menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Sign in" }),
  ).toBeVisible();
});
