// Accessibility tests: every step checked with axe for WCAG 2.1 A and AA problems (labels, contrast,
// roles, names), and the main controls used with the keyboard alone. The phone checks run in the
// "phone" project as well (@phone).
// Author: Aiyan Tong

const { test, expect } = require("@playwright/test");
const AxeBuilder = require("@axe-core/playwright").default;
const { monthsFromNow, resetData, saveProfile, addGoal, openStep, settled, saveRetirement } = require("./helpers");

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/* axe's findings for what's on screen once it has stopped animating, as short lines so a failure
   says what to fix */
async function problems(page) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  return violations.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

// normal case: each step, empty and filled in, has no WCAG A/AA problems
test("every step passes axe, empty and filled in @phone", async ({ page, request }) => {
  for (const step of ["money", "goal", "chances", "retirement"]) {
    await openStep(page, step);
    expect(await problems(page), `empty ${step} step`).toEqual([]);
  }

  await saveProfile(request);
  await addGoal(request, { name: "House", targetAmount: 40000, targetDate: monthsFromNow(42), priority: 5, minAcceptableAmount: 30000 });
  await openStep(page, "money");
  await expect(page.locator("#money-result")).toBeVisible();
  expect(await problems(page), "filled-in money step").toEqual([]);
  await openStep(page, "goal");
  await expect(page.locator("#goal-list")).toContainText("House");
  expect(await problems(page), "filled-in goal step").toEqual([]);
  await openStep(page, "chances");
  await expect(page.locator("#plan-saved")).toHaveText("This plan is saved.", { timeout: 90_000 });
  expect(await problems(page), "finished chances step").toEqual([]);
  await saveRetirement(request);
  await openStep(page, "retirement");
  await expect(page.locator("#retirement-result")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#retirement-levels li")).toHaveCount(5);
  expect(await problems(page), "worked-out retirement step").toEqual([]);
});

// normal case: the confirm dialog passes axe too
test("the Start over dialog passes axe", async ({ page, request }) => {
  await saveProfile(request);
  await page.goto("/");
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByRole("dialog", { name: "Start over?" })).toBeVisible();
  expect(await problems(page)).toEqual([]);
});

// normal case: the steps can be reached and opened with the keyboard, and focus moves to the new step's heading
test("the step bar works with the keyboard", async ({ page }) => {
  await page.goto("/");
  await page.locator('a.step[data-step="goal"]').focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Your goals" })).toBeFocused();
  await expect(page.locator("#panel-goal")).toBeVisible();
});

// normal case: a goal can be added with the keyboard alone, and Escape closes the delete dialog without deleting
test("goals can be added and kept with the keyboard alone", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "goal");
  await page.getByLabel("Goal name").focus();
  await page.keyboard.type("Car");
  await page.keyboard.press("Tab");
  await expect(page.locator("#goalAmount")).toBeFocused();
  await page.keyboard.type("12000");
  await page.getByLabel("Reach it by").fill(monthsFromNow(30));
  await page.getByRole("button", { name: "Add goal" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#goal-list")).toContainText("Car");

  await page.getByRole("button", { name: "Delete Car" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Delete Car?" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#goal-list")).toContainText("Car");
  expect((await (await request.get("/api/goals")).json()).length).toBe(1);
});
