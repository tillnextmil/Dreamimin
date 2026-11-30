// Unit tests for RiskComparison (src/riskComparison.js): every goal's chance at each of the five
// risk levels side by side, previewing a level against the current one, and the RiskPreference
// saved when a level is confirmed.
// Author: Jessica Chang

const RiskComparison = require("../src/riskComparison");
const RiskPreference = require("../src/riskPreference");
const GoalProbability = require("../src/goalProbability");
const MultiGoalPlanner = require("../src/multiGoalPlanner");

const GOALS = [{ id: 1, name: "Trip" }, { id: 2, name: "House" }];

/* five levels, lowest first: Trip's chance rises with risk, House's falls after level 3 */
const LEVELS = [
  [0.95, 0.30], [0.9, 0.55], [0.85, 0.82], [0.8, 0.81], [0.7, 0.79],
].map(([trip, house], i) => ({
  maxRiskLevel: i + 1,
  goals: [{ goalId: 1, pAny: trip }, { goalId: 2, pAny: house }],
}));

const at = (level, esg = false) => new RiskComparison({ levels: LEVELS, goals: GOALS, preference: new RiskPreference({ maxRiskLevel: level, esg }) });

// normal case: one column per level, the current one marked, with how many goals are realistic
test("lists the five levels with the current one marked", () => {
  const columns = at(5).columns();
  expect(columns.map((c) => c.maxRiskLevel)).toEqual([1, 2, 3, 4, 5]);
  expect(columns.map((c) => c.name)).toEqual(["Cautious", "Conservative", "Balanced", "Growth", "Aggressive"]);
  expect(columns.map((c) => c.isCurrent)).toEqual([false, false, false, false, true]);
  expect(columns.map((c) => c.realistic)).toEqual([1, 1, 2, 2, 0]);
});

// normal case: one row per goal, in the order given, with a GoalProbability per level
test("gives each goal's chance at every level", () => {
  const rows = at(3).rows();
  expect(rows.map((r) => r.name)).toEqual(["Trip", "House"]);
  expect(rows[1].chances).toHaveLength(5);
  expect(rows[1].chances[0]).toBeInstanceOf(GoalProbability);
  expect(rows[1].chances.map((c) => c.toPercent())).toEqual(["30%", "55%", "82%", "81%", "79%"]);
});

// normal case: previewing a level compares it with the current level, goal by goal
test("previews a level against the current one", () => {
  const preview = at(5).preview(3);
  expect(preview).toMatchObject({ maxRiskLevel: 3, name: "Balanced", isCurrent: false, realisticBefore: 0, realisticAfter: 2 });
  expect(preview.rows.map((r) => r.name)).toEqual(["Trip", "House"]);
  expect(preview.rows[0].before).toBe(0.7);
  expect(preview.rows[0].after).toBe(0.85);
  expect(preview.rows[0].change).toBeCloseTo(0.15);
  expect(preview.rows[1].change).toBeCloseTo(0.03);
});

// edge case: previewing the current level changes nothing
test("previewing the current level shows no change", () => {
  const preview = at(2).preview(2);
  expect(preview.isCurrent).toBe(true);
  expect(preview.rows.every((r) => r.change === 0)).toBe(true);
  expect(preview.realisticBefore).toBe(preview.realisticAfter);
});

// normal case: confirming gives the RiskPreference to save, keeping the ESG choice
test("choosing a level keeps the ESG choice", () => {
  const chosen = at(5, true).choose(2);
  expect(chosen).toBeInstanceOf(RiskPreference);
  expect(chosen).toEqual(new RiskPreference({ maxRiskLevel: 2, esg: true }));
  expect(at(5).choose(4).esg).toBe(false);
});

// edge case: with ESG on the columns and the preview use the ESG names
test("uses the ESG names when ESG is on", () => {
  expect(at(5, true).columns()[2].name).toBe("ESG Balanced");
  expect(at(5, true).preview(1).name).toBe("ESG Cautious");
});

// edge case: a new preference reuses the same estimates; a goal the planner skipped counts as 0
test("redraws for a new preference and treats a missing goal as 0", () => {
  const moved = at(5).withPreference(new RiskPreference({ maxRiskLevel: 1 }));
  expect(moved.currentLevel).toBe(1);
  expect(moved.levels).toBe(LEVELS);
  const extra = new RiskComparison({ levels: LEVELS, goals: [...GOALS, { id: 9, name: "Boat" }], preference: new RiskPreference() });
  expect(extra.rows()[2].chances.every((c) => c.value === 0)).toBe(true);
  expect(extra.chance("1", 1).value).toBe(0.95);   // an id given as text still finds the goal
});

// edge case: the comparison's job leaves out the risk level, so a new level doesn't compare again
test("jobFor drops the risk level and keeps the rest", () => {
  const job = { netWorth: 1000, monthlySaving: 200, maxRiskLevel: 3, goals: [{ id: 1, targetAmount: 500, months: 12 }] };
  expect(RiskComparison.jobFor(job)).toEqual({ netWorth: 1000, monthlySaving: 200, goals: job.goals });
  expect(job.maxRiskLevel).toBe(3);   // the job itself isn't changed
  expect(() => RiskComparison.jobFor(null)).toThrow(TypeError);
});

// wrong case: a level outside 1 to 5 can't be previewed or chosen; RiskPreference's message is used
test("rejects a level outside 1 to 5", () => {
  const comparison = at(5);
  for (const bad of [0, 6, 2.5, "3", null]) {
    expect(() => comparison.preview(bad)).toThrow("Choose a risk level from 1 to 5.");
    expect(() => comparison.choose(bad)).toThrow(RangeError);
  }
  expect(RiskComparison.validateLevel(3)).toBe("");
});

// wrong case: the comparison needs all five levels in order, at least one goal and a RiskPreference
test("rejects an incomplete comparison", () => {
  expect(() => new RiskComparison({ levels: LEVELS.slice(0, 4), goals: GOALS })).toThrow("all 5 risk levels");
  expect(() => new RiskComparison({ levels: [...LEVELS].reverse(), goals: GOALS })).toThrow("lowest risk first");
  expect(() => new RiskComparison({ levels: LEVELS, goals: [] })).toThrow("at least one goal");
  expect(() => new RiskComparison({ levels: LEVELS, goals: GOALS, preference: { maxRiskLevel: 3, esg: false } })).toThrow(TypeError);
});

// integration: works on what MultiGoalPlanner.compareRiskLevels really gives
test("reads the planner's compareRiskLevels answer", () => {
  const job = { netWorth: 8000, monthlySaving: 600, goals: [{ id: 1, targetAmount: 9000, months: 18 }, { id: 2, targetAmount: 60000, months: 120, priority: 5 }] };
  const levels = MultiGoalPlanner.compareRiskLevels(RiskComparison.jobFor({ ...job, maxRiskLevel: 2 }), { evalPaths: 400 });
  const comparison = new RiskComparison({ levels, goals: GOALS, preference: new RiskPreference({ maxRiskLevel: 2 }) });
  expect(comparison.columns()).toHaveLength(5);
  for (const row of comparison.rows()) {
    for (const chance of row.chances) expect(chance.value).toBeGreaterThanOrEqual(0);
  }
  const preview = comparison.preview(5);
  expect(preview.rows.map((r) => r.before)).toEqual(levels[1].goals.map((g) => g.pAny));
});
