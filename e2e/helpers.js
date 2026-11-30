/* Shared steps for the end-to-end tests: emptying the database between tests through the API,
   and saving a profile or goal directly when a test is about a later step. */

const { expect } = require("@playwright/test");

/* "YYYY-MM-DD" a number of months from today, for goal dates that stay valid whenever the tests run */
function monthsFromNow(months) {
  const date = new Date();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  return date.toISOString().slice(0, 10);
}

/* Start over, done through the API so every test starts from an empty app */
async function resetData(request) {
  for (const goal of await (await request.get("/api/goals")).json()) {
    expect((await request.delete(`/api/goals/${goal.id}`)).status()).toBe(204);
  }
  expect((await request.delete("/api/funds")).status()).toBe(204);
  expect((await request.delete("/api/profile")).status()).toBe(204);
  expect((await request.delete("/api/retirement")).status()).toBe(204);
  expect((await request.put("/api/risk-preference", { data: { maxRiskLevel: 5, esg: false } })).ok()).toBe(true);
}

async function saveProfile(request, profile = { income: 4800, expenses: 3500, netWorth: 12000, emergencyFund: 0 }) {
  expect((await request.put("/api/profile", { data: profile })).ok()).toBe(true);
}

async function addGoal(request, goal) {
  const res = await request.post("/api/goals", { data: goal });
  expect(res.status()).toBe(201);
  return res.json();
}

/* Opens a step with a fresh page load, so it reads what's saved now. (Going from "/#money" to
   "/#goal" only changes the hash, which doesn't load the page again.) */
async function openStep(page, step) {
  await page.goto(`/?load=${Date.now()}#${step}`);
  await expect(page.locator(`#panel-${step}`)).toBeVisible();
}

/* Waits until nothing on the page is animating: the cards fade in when a step opens and status
   colours fade when they change, and a check run halfway (axe's contrast check, for one) would
   measure a colour the user never settles on. Endless animations, such as a spinner, are skipped. */
async function settled(page) {
  for (let round = 0; round < 5; round++) {
    const running = await page.evaluate(async () => {
      const finite = document.getAnimations().filter((a) => a.playState === "running" && a.effect &&
        a.effect.getComputedTiming().iterations !== Infinity);
      await Promise.all(finite.map((a) => a.finished.catch(() => {})));
      return finite.length;
    });
    if (running === 0) return;
  }
}

/* step 4's answers: 35 now, retiring at 65 and taking out $40,000 a year until 95 */
async function saveRetirement(request, choices = { currentAge: 35, retirementAge: 65, lastsToAge: 95, yearlyWithdrawal: 40000, riskLevel: 3 }) {
  expect((await request.put("/api/retirement", { data: choices })).ok()).toBe(true);
}

module.exports = { monthsFromNow, resetData, saveProfile, addGoal, openStep, settled, saveRetirement };
