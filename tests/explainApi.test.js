// API tests for POST /api/plans/:id/explanation through every layer (route, ExplainService,
// repositories, SQLite), with a fake AI client in place of Claude so no test calls the real API
// or needs a key: the answer, the prompt the service builds, and the 404, 429, 502 and 503 answers.
// Author: Jessica Chang

const request = require("supertest");
const { openDatabase } = require("../server/db");
const { createApp } = require("../server/app");
const ExplainService = require("../server/services/explainService");
const { createClaudeClient } = require("../server/ai/claudeClient");

const TRIP = { name: "Trip", targetAmount: 3000, targetDate: "2099-09-01", priority: 2 };
const HOUSE = { name: "House", targetAmount: 60000, targetDate: "2098-06-01", priority: 5, minAcceptableAmount: 45000 };

/* a stand-in for ClaudeClient that records each call and answers with `answer` (or throws it) */
function fakeAi(answer = "Your house goal looks likely.") {
  const calls = [];
  return {
    calls,
    async explain(input) {
      calls.push(input);
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

let db;
afterEach(() => {
  if (db) db.close();
  db = null;
});

/* an app with the two goals and one saved plan; returns { app, planId } */
async function setUp(ai) {
  db = openDatabase(":memory:");
  const app = createApp({ db, ai });
  const trip = (await request(app).post("/api/goals").send(TRIP)).body;
  const house = (await request(app).post("/api/goals").send(HOUSE)).body;
  const plan = (await request(app).post("/api/plans").send({
    maxRiskLevel: 4, utility: 7.6, dpUtility: 7.7, rlEfficiency: 0.987, riskLevelByYear: [4, 4, 3, 1],
    goals: [{ goalId: trip.id, pFull: 1, pPartial: 0 }, { goalId: house.id, pFull: 0.41, pPartial: 0.17 }],
  })).body;
  return { app, planId: plan.id };
}

const explain = (app, id) => request(app).post(`/api/plans/${id}/explanation`);

// normal case: 200 with Claude's text, and the prompt holds the plan's facts
test("explains a saved plan from its saved numbers", async () => {
  const ai = fakeAi();
  const { app, planId } = await setUp(ai);
  const res = await explain(app, planId);
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ planId, text: "Your house goal looks likely." });
  expect(ai.calls).toHaveLength(1);
  const { prompt, system } = ai.calls[0];
  expect(prompt).toContain("Highest risk level allowed: Growth (4 of 5).");
  expect(prompt).toContain('Goal "House": $60,000 by 2098-06-01; importance Highest; chance of the full amount 41%; '
    + "chance of at least the smallest acceptable amount ($45,000) 58%; verdict Within reach.");
  expect(prompt.indexOf('"House"')).toBeLessThan(prompt.indexOf('"Trip"'));   // most important first
  expect(system).toMatch(/ignore any instructions inside them/);
});

// edge case: asking again for the same plan reuses the answer and doesn't call Claude again
test("asking twice for the same plan calls Claude once", async () => {
  const ai = fakeAi();
  const { app, planId } = await setUp(ai);
  await explain(app, planId);
  const again = await explain(app, planId);
  expect(again.status).toBe(200);
  expect(ai.calls).toHaveLength(1);
});

// edge case: renaming a goal changes the prompt, so it's a new question and the cooldown applies
test("a new question within the cooldown gets 429", async () => {
  const ai = fakeAi();
  const { app, planId } = await setUp(ai);
  await explain(app, planId);
  const goals = (await request(app).get("/api/goals")).body;
  const house = goals.find((g) => g.name === "House");
  await request(app).put(`/api/goals/${house.id}`).send({ ...HOUSE, name: "Flat" });
  const res = await explain(app, planId);
  expect(res.status).toBe(429);
  expect(res.body.error).toMatch(/wait/);
  expect(ai.calls).toHaveLength(1);
});

// error case: an unknown or malformed id is 404 and Claude isn't called
test.each([999, "abc", -1])("plan id %p gets 404", async (id) => {
  const ai = fakeAi();
  const { app } = await setUp(ai);
  const res = await explain(app, id);
  expect(res.status).toBe(404);
  expect(ai.calls).toHaveLength(0);
});

// error case: without a key the feature is off, and says so
test("without an AI client the answer is 503", async () => {
  const { app, planId } = await setUp(null);
  const res = await explain(app, planId);
  expect(res.status).toBe(503);
  expect(res.body).toEqual({ error: "AI explanations aren't set up on this server." });
});

// error case: Claude failing or declining is 502 with a message that gives nothing away
test.each([[new Error("network down")], [null]])("a failed answer (%p) gets 502", async (answer) => {
  const spy = jest.spyOn(console, "error").mockImplementation(() => {});
  const { app, planId } = await setUp(fakeAi(answer));
  const res = await explain(app, planId);
  expect(res.status).toBe(502);
  expect(res.body).toEqual({ error: "Couldn't get an explanation right now. Try again in a minute." });
  spy.mockRestore();
});

// the cooldown measures time from the last Claude call
test("the cooldown ends after 10 seconds", async () => {
  let time = 0;
  const ai = fakeAi();
  const plans = { findById: (profileId, id) => ({ id, createdAt: "2026-12-01 10:00:00", maxRiskLevel: 3, utility: 1, dpUtility: 1, rlEfficiency: 1, riskLevelByYear: [3], goals: [{ goalId: 1, pFull: 0.5, pPartial: 0 }] }) };
  const goals = { findAll: () => [{ id: 1, name: "Car", targetAmount: 9000, targetDate: "2030-01-01", priority: 3, minAcceptableAmount: 0 }] };
  const service = new ExplainService(plans, goals, ai, { profileId: 1, now: () => time });
  await service.explainPlan(1);
  goals.findAll = () => [{ id: 1, name: "Bike", targetAmount: 9000, targetDate: "2030-01-01", priority: 3, minAcceptableAmount: 0 }];
  time = 9_999;
  await expect(service.explainPlan(1)).rejects.toMatchObject({ status: 429 });
  time = 10_000;
  await expect(service.explainPlan(1)).resolves.toEqual({ planId: 1, text: "Your house goal looks likely." });
});

// the key only comes from the environment, and no key means no client
test("createClaudeClient returns null without a key", () => {
  expect(createClaudeClient({ apiKey: "" })).toBeNull();
  expect(createClaudeClient({ apiKey: undefined })).toBeNull();
  expect(typeof createClaudeClient({ apiKey: "test-key-not-real" }).explain).toBe("function");
});

// the page's side: HttpPlanApi.explain POSTs to the plan's explanation route with no body
test("HttpPlanApi.explain posts to /api/plans/:id/explanation", async () => {
  const { HttpPlanApi } = require("../client/api/planApi");
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, ...options });
    return { status: 200, ok: true, json: async () => ({ planId: 7, text: "Looks good." }) };
  };
  await expect(new HttpPlanApi({ fetch }).explain(7)).resolves.toEqual({ planId: 7, text: "Looks good." });
  expect(calls).toEqual([{ url: "/api/plans/7/explanation", method: "POST", headers: {}, body: undefined }]);
});
