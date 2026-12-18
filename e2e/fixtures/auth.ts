import { test as base, type Page } from "@playwright/test";

type TestFixtures = {
  authenticatedPage: Page;
};

export const test = base.extend<TestFixtures>({
  authenticatedPage: async ({ page }, providePage) => {
    const username = process.env.E2E_USERNAME;
    const password = process.env.E2E_PASSWORD;
    if (!username || !password) {
      throw new Error("Set E2E_USERNAME and E2E_PASSWORD for an isolated test account");
    }

    await page.goto("/login");
    await page.waitForLoadState("networkidle");
    await page.waitForSelector('input[id="u"]', { state: "visible" });
    await page.fill('input[id="u"]', username);
    await page.fill('input[id="p"]', password);
    await page.click('button:has-text("دخول")');
    await page.waitForURL("/", { timeout: 30000 });
    await page.waitForLoadState("networkidle");

    await providePage(page);
  },
});

export { expect } from "@playwright/test";
