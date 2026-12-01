// End-to-end tests for the main user flows, in a real browser against the real server and database:
// entering money and spending (step 1), managing goals (step 2), seeing the chances (step 3) and
// Start over, including what is still there after a reload.
// Author: Aiyan Tong

const fs = require("node:fs");
const { test, expect } = require("@playwright/test");
const { monthsFromNow, resetData, saveProfile, addGoal, openStep, saveRetirement } = require("./helpers");

test.beforeEach(async ({ request }) => {
  await resetData(request);
});

// normal case: step 1 works out the monthly money, records spending, and keeps both after a reload
test("step 1: enter money and spending, and find it again after a reload", async ({ page, request }) => {
  await page.goto("/");
  await page.getByLabel("Monthly income").fill("4800");
  await page.getByLabel("Monthly spending").fill("3500");
  await expect(page.locator("#cashflow-value")).toContainText("$1,300");

  await page.getByLabel(/Available funds/).fill("8000");
  await page.locator("#spendAmount").fill("86");
  await page.locator("#spendNote").fill("Dinner");
  await page.getByRole("button", { name: "Add spending" }).click();
  await expect(page.locator("#spending-list")).toContainText("$86.00, Dinner");
  await expect(page.locator("#spending-left")).toContainText("Funds left: $7,914.00");
  await expect(page.locator("#money-save-status")).toHaveText("Your money is saved.");
  // the profile and the funds are saved on their own timers, so wait until the server has both
  await expect.poll(async () => (await (await request.get("/api/profile")).json()).income).toBe(4800);
  await expect.poll(async () => (await (await request.get("/api/expenses")).json()).length).toBe(1);

  await page.reload();
  await expect(page.getByLabel("Monthly income")).toHaveValue("4,800");
  await expect(page.locator("#spending-list")).toContainText("$86.00, Dinner");
});

// normal case: the spending filters fold away behind Filter, and closing them lists all the spending again
test("step 1: Filter opens the spending filters, and closing them clears them", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Monthly income").fill("4800");
  await page.getByLabel("Monthly spending").fill("3500");
  await page.getByLabel(/Available funds/).fill("8000");
  for (const [amount, note] of [["86", "Dinner"], ["40", "Taxi"]]) {
    await page.locator("#spendAmount").fill(amount);
    await page.locator("#spendNote").fill(note);
    await page.getByRole("button", { name: "Add spending" }).click();
    await expect(page.locator("#spending-list")).toContainText(note);
  }
  // both are in the same category, so there's no split to chart yet, and the page says why
  await expect(page.locator("#spend-chart-hint")).toBeVisible();

  await expect(page.locator("#spending-filters")).toBeHidden();
  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.getByLabel("Show category")).toBeFocused();
  await page.getByLabel("Search notes").fill("Taxi");
  await expect(page.locator("#spending-shown")).toHaveText("Showing 1 of 2.");
  await expect(page.locator("#spending-list")).not.toContainText("Dinner");

  await page.getByRole("button", { name: "Filter" }).click();
  await expect(page.locator("#spending-filters")).toBeHidden();
  await expect(page.locator("#spending-list")).toContainText("Dinner");
});

// wrong case: invalid money shows a message under the field once it has been left, and no result
test("step 1: a negative income is explained, not used", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Monthly income").fill("-5");
  await page.getByLabel("Monthly spending").focus();
  await expect(page.locator("#income-error")).not.toBeEmpty();
  await expect(page.locator("#money-result")).toBeHidden();
});

// normal case: a goal can be added, edited and deleted, and deleting asks first
test("step 2: add, edit and delete a goal", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "goal");

  await page.getByLabel("Goal name").fill("Japan trip");
  await page.locator("#goalAmount").fill("3000");
  await page.getByLabel("Reach it by").fill(monthsFromNow(10));
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.locator("#goal-list")).toContainText("Japan trip");
  await expect(page.locator("#goal-list")).toContainText("$3,000");

  await page.getByRole("button", { name: "Edit Japan trip" }).click();
  await page.locator("#goalAmount").fill("3800");
  await page.locator("#goal-save").click();
  await expect(page.locator("#goal-list")).toContainText("$3,800");

  // Keep it leaves the goal; Delete goal removes it, on the page and on the server
  await page.getByRole("button", { name: "Delete Japan trip" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.locator("#goal-list")).toContainText("Japan trip");
  await page.getByRole("button", { name: "Delete Japan trip" }).click();
  await page.getByRole("button", { name: "Delete goal" }).click();
  await expect(page.locator("#goal-list")).not.toContainText("Japan trip");
  expect(await (await request.get("/api/goals")).json()).toEqual([]);
});

// wrong case: a goal without a name or amount isn't added, and the form says why
test("step 2: an incomplete goal isn't added", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "goal");
  await page.getByRole("button", { name: "Add goal" }).click();
  await expect(page.locator("#goalName-error")).not.toBeEmpty();
  expect(await (await request.get("/api/goals")).json()).toEqual([]);
});

// normal case: once there are goals the form folds away; New goal opens it and Cancel folds it again
test("step 2: the goal form opens from New goal once there are goals", async ({ page, request }) => {
  await saveProfile(request);
  await addGoal(request, { name: "Car", targetAmount: 12000, targetDate: monthsFromNow(30) });
  await openStep(page, "goal");
  await expect(page.locator("#goal-list")).toContainText("Car");
  await expect(page.locator("#goal-form")).toBeHidden();

  await page.getByRole("button", { name: "New goal" }).click();
  await expect(page.getByLabel("Goal name")).toBeFocused();
  await page.locator("#goal-cancel").click();
  await expect(page.locator("#goal-form")).toBeHidden();
  await expect(page.getByRole("button", { name: "New goal" })).toBeFocused();
});

// normal case: a (?) button opens its explanation from the keyboard, and Escape closes it again
test("step 2: the goal check's (?) opens and closes with the keyboard", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "goal");
  const info = page.getByRole("button", { name: "How the goal check works" });
  await info.focus();
  await page.keyboard.press("Enter");
  await expect(info).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#goal-check-help")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#goal-check-help")).toBeHidden();
  await expect(info).toBeFocused();
});

// normal case: the goal check puts the goal's date in a calendar: Google Calendar, or an .ics file
test("step 2: the goal check adds the goal's date to a calendar", async ({ page, request }) => {
  await saveProfile(request);
  await addGoal(request, { name: "Car", targetAmount: 12000, targetDate: "2029-03-15" });
  await openStep(page, "goal");
  const google = page.getByRole("link", { name: /^Add to Google Calendar/ });
  await expect(google).toHaveAttribute("href", /^https:\/\/calendar\.google\.com\/calendar\/render\?.*dates=20290315%2F20290316/);
  await expect(google).toHaveAttribute("target", "_blank");

  const downloading = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download .ics" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("car.ics");
  const text = fs.readFileSync(await file.path(), "utf8");
  expect(text).toContain("DTSTART;VALUE=DATE:20290315");
  expect(text).toContain("SUMMARY:Car: $12\\,000 goal");
});

// normal case: step 3 plans every goal and shows each one's chance and verdict, then saves the plan
test("step 3: shows the chance of reaching each goal", async ({ page, request }) => {
  await saveProfile(request);
  await addGoal(request, { name: "Japan trip", targetAmount: 3000, targetDate: monthsFromNow(10), priority: 3 });
  await addGoal(request, { name: "House", targetAmount: 40000, targetDate: monthsFromNow(42), priority: 5, minAcceptableAmount: 30000 });
  await openStep(page, "chances");

  const cards = page.locator("#chance-list .chance");
  await expect(cards).toHaveCount(2);
  await expect(page.locator("#plan-saved")).toHaveText("This plan is saved.", { timeout: 90_000 });
  for (const card of await cards.all()) {
    await expect(card.locator(".chance__num")).toHaveText(/^(<1|>99|\d{1,3})%$/);
    await expect(card.locator(".status")).toHaveText(/^(Realistic|Within reach|A stretch|Not realistic yet)$/);
  }
  expect((await request.get("/api/plans/latest")).status()).toBe(200);
});

// normal case: the risk level is chosen in the five-level table: preview a level, use it, and it's saved
test("step 3: choosing a risk level in the table saves it", async ({ page, request }) => {
  await saveProfile(request);
  await addGoal(request, { name: "Car", targetAmount: 12000, targetDate: monthsFromNow(30) });
  await openStep(page, "chances");
  await page.getByRole("button", { name: /^Preview Level 2/ }).click();
  await page.getByRole("button", { name: "Use level 2" }).click();
  await expect(page.locator("#compare-status")).toContainText("Your highest risk level is now 2.");
  await expect.poll(async () => (await (await request.get("/api/risk-preference")).json()).maxRiskLevel).toBe(2);
});

// edge case: without goals, step 3 says what's missing and links to the step that fixes it
test("step 3: says what's missing before there is a goal", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "chances");
  await expect(page.locator("#odds-empty")).toBeVisible();
  await expect(page.locator("#odds-empty-text")).toContainText("Add a goal in step 2");
});

// normal case: Start over asks first; keeping the answers changes nothing, clearing empties the server too
test("Start over asks first, then clears everything", async ({ page, request }) => {
  await saveProfile(request);
  await addGoal(request, { name: "Car", targetAmount: 12000, targetDate: monthsFromNow(30) });
  await saveRetirement(request);
  await page.goto("/");
  await expect(page.getByLabel("Monthly income")).toHaveValue("4,800");

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Keep my answers" }).click();
  await expect(page.getByLabel("Monthly income")).toHaveValue("4,800");

  await page.getByRole("button", { name: "Start over" }).click();
  await page.getByRole("button", { name: "Clear everything" }).click();
  await expect(page.getByLabel("Monthly income")).toHaveValue("");
  await expect.poll(async () => (await (await request.get("/api/goals")).json()).length).toBe(0);
  await expect.poll(async () => (await (await request.get("/api/profile")).json()).income).toBeNull();
  await expect.poll(async () => (await (await request.get("/api/retirement")).json()).currentAge).toBeNull();
});

// normal case: step 4 works out whether the money lasts, saves the answers, and has them again after a reload
test("step 4: see whether the money lasts, and find the answers again after a reload", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "retirement");
  await page.getByLabel("Your age").fill("35");
  await page.getByLabel("Retire at age").fill("65");
  await page.getByLabel("Take out each year").fill("40000");
  await page.getByLabel("Money should last to age").fill("95");

  await expect(page.locator("#retirement-chance .chance__num")).toHaveText(/^(<1|>99|\d{1,3})%$/, { timeout: 30_000 });
  await expect(page.locator("#retirement-verdict")).toHaveText(/^(Realistic|Within reach|A stretch|Not realistic yet)$/);
  await expect(page.locator("#retirement-levels li")).toHaveCount(5);
  await expect(page.locator("#retirement-save-status")).toHaveText("Your retirement plan is saved.");
  await expect.poll(async () => (await (await request.get("/api/retirement")).json()).lastsToAge).toBe(95);

  await page.reload();
  await expect(page.getByLabel("Take out each year")).toHaveValue("40,000");
  await expect(page.locator("#retirement-chance .chance__num")).toHaveText(/%$/, { timeout: 30_000 });
});

// edge case: step 4 starts from the same money as the goals, so a fund that keeps all the savings leaves $0
test("step 4: starts from the same money as the goals", async ({ page, request }) => {
  await saveProfile(request, { income: 4800, expenses: 3500, netWorth: 50000, emergencyFund: 50000 });
  await saveRetirement(request);
  await openStep(page, "retirement");
  await expect(page.locator("#retirement-start")).toContainText("Starts from $0", { timeout: 30_000 });
});

// wrong case: money that has to last to an age before retiring is explained, and nothing is worked out
test("step 4: an age that doesn't fit is explained", async ({ page, request }) => {
  await saveProfile(request);
  await openStep(page, "retirement");
  await page.getByLabel("Your age").fill("35");
  await page.getByLabel("Retire at age").fill("65");
  await page.getByLabel("Take out each year").fill("40000");
  await page.getByLabel("Money should last to age").fill("60");
  await page.getByLabel("Money should last to age").blur();
  await expect(page.locator("#lastsToAge-error")).toHaveText("The money must last to an age after the retirement age.");
  await expect(page.locator("#retirement-result")).toBeHidden();
});
