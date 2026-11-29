/* ============================================================
   RiskComparison — every goal's chance at each of the five risk
   levels side by side (REQUIREMENTS.md, 16), from
   MultiGoalPlanner.compareRiskLevels. It previews a level
   against the user's current one (each goal's chance before and
   after, and how many goals are realistic) and turns a confirmed
   level into a RiskPreference, which keeps the ESG choice
   (SPECIFICATIONS.md, item 20).
   ============================================================ */

(function (global) {
  "use strict";

  const RiskPreference = global.RiskPreference || require("./riskPreference");
  const GoalProbability = global.GoalProbability || require("./goalProbability");

  const LEVELS = RiskPreference.MAX_RISK_LEVEL - RiskPreference.MIN_RISK_LEVEL + 1;

  class RiskComparison {
    /* The planner's job without its risk level: the comparison tries every level itself, so a
       new risk choice doesn't need a new comparison. */
    static jobFor(job) {
      if (!job || !Array.isArray(job.goals)) throw new TypeError("The comparison needs the planner's job.");
      const { maxRiskLevel, ...rest } = job;
      return rest;
    }

    /* levels: what compareRiskLevels gives, lowest risk first, each { maxRiskLevel, goals: [{ goalId,
       pAny }] }; goals: the planned goals [{ id, name }] in the order to show them; preference: the
       user's RiskPreference (the current level, and whether to use the ESG names) */
    constructor({ levels, goals, preference = new RiskPreference() }) {
      if (!Array.isArray(levels) || levels.length !== LEVELS) {
        throw new RangeError(`The comparison needs all ${LEVELS} risk levels.`);
      }
      levels.forEach((level, i) => {
        if (!level || level.maxRiskLevel !== i + 1 || !Array.isArray(level.goals)) {
          throw new RangeError("The risk levels must be in order, lowest risk first.");
        }
      });
      if (!Array.isArray(goals) || !goals.length) throw new RangeError("The comparison needs at least one goal.");
      if (!(preference instanceof RiskPreference)) throw new TypeError("The comparison needs a RiskPreference.");
      this.levels = levels;
      this.goals = goals;
      this.preference = preference;
      Object.freeze(this);
    }

    /* the same comparison for another preference (a new level or ESG choice), with no new estimate */
    withPreference(preference) {
      return new RiskComparison({ levels: this.levels, goals: this.goals, preference });
    }

    get currentLevel() {
      return this.preference.maxRiskLevel;
    }

    /* a goal's chance at a level, as a GoalProbability; a goal the planner didn't return counts as 0 */
    chance(goalId, maxRiskLevel) {
      const level = this.levels[maxRiskLevel - 1];
      const found = level && level.goals.find((g) => String(g.goalId) === String(goalId));
      return new GoalProbability(found ? found.pAny : 0);
    }

    realisticCount(maxRiskLevel) {
      return this.goals.filter((g) => this.chance(g.id, maxRiskLevel).isRealistic).length;
    }

    /* the columns, lowest risk first: { maxRiskLevel, name ("ESG Balanced" when ESG is on),
       isCurrent, realistic (how many goals are realistic) } */
    columns() {
      const names = this.preference.portfolioNames();
      return this.levels.map((_, i) => ({
        maxRiskLevel: i + 1,
        name: names[i],
        isCurrent: i + 1 === this.currentLevel,
        realistic: this.realisticCount(i + 1),
      }));
    }

    /* one row per goal: { goalId, name, chances: a GoalProbability per level, lowest risk first } */
    rows() {
      return this.goals.map((g) => ({
        goalId: g.id,
        name: g.name,
        chances: this.levels.map((_, i) => this.chance(g.id, i + 1)),
      }));
    }

    /* error message for a level that can't be previewed or chosen, or "" */
    static validateLevel(maxRiskLevel) {
      return RiskPreference.validate({ maxRiskLevel, esg: false }).maxRiskLevel || "";
    }

    /* How moving from the current level to this one changes things: { maxRiskLevel, name, isCurrent,
       realisticBefore, realisticAfter, rows: [{ goalId, name, before, after, change }] } with
       chances from 0 to 1. Throws a RangeError for a level outside 1 to 5. */
    preview(maxRiskLevel) {
      const error = RiskComparison.validateLevel(maxRiskLevel);
      if (error) throw new RangeError(error);
      const from = this.currentLevel;
      return {
        maxRiskLevel,
        name: this.preference.portfolioNames()[maxRiskLevel - 1],
        isCurrent: maxRiskLevel === from,
        realisticBefore: this.realisticCount(from),
        realisticAfter: this.realisticCount(maxRiskLevel),
        rows: this.goals.map((g) => {
          const before = this.chance(g.id, from).value;
          const after = this.chance(g.id, maxRiskLevel).value;
          return { goalId: g.id, name: g.name, before, after, change: after - before };
        }),
      };
    }

    /* The RiskPreference to save when the user confirms a level; the ESG choice stays as it is.
       RiskPreference checks the level and throws a RangeError for one outside 1 to 5. */
    choose(maxRiskLevel) {
      return new RiskPreference({ maxRiskLevel, esg: this.preference.esg });
    }
  }

  if (typeof module !== "undefined" && module.exports) module.exports = RiskComparison;
  else global.RiskComparison = RiskComparison;
})(typeof window !== "undefined" ? window : globalThis);
