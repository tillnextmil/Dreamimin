/* ============================================================
   Starts the page: creates the API clients and the four step
   controllers, and keeps them in step. Whenever something
   changes, update() refreshes step 1, then the goals, then the
   chances for every goal, then retirement, and tells the step
   bar. Also handles Start over.

   The page's layers (see README.md):
     views/        what's on screen; no rules, no server calls
     controllers/  user input in, domain classes and API calls out
     api/          the only code that talks to the server
     ../src/       domain classes, shared with the server
   ============================================================ */

(function (D) {
  "use strict";

  /* Goals are saved on the server through /api/goals, step 1 (profile, funds, spending, income and
     losses) through /api/profile, /api/funds, /api/expenses and /api/funds-events, the risk choice
     through /api/risk-preference, retirement through /api/retirement, and each finished plan through
     /api/plans. On a page opened straight from disk, MemoryGoalApi keeps the goals instead (same
     contract, but they are gone after a reload), the rest stays in memory, and plans aren't saved. */
  const SERVER_SAVES_GOALS = true;
  const useServer = SERVER_SAVES_GOALS && location.protocol.startsWith("http");
  const api = useServer ? new D.GoalApi.HttpGoalApi() : new D.GoalApi.MemoryGoalApi();
  const planApi = useServer ? new D.PlanApi.HttpPlanApi() : null;
  const moneyApi = useServer ? new D.MoneyApi.HttpMoneyApi() : null;
  const riskApi = useServer ? new D.RiskApi.HttpRiskApi() : null;
  const retirementApi = useServer ? new D.RetirementApi.HttpRetirementApi() : null;

  const form = document.getElementById("plan-form");
  /* tells the step navigation (views/steps.js) what changed, so it can update the step bar */
  const notify = (name, detail = {}) => document.dispatchEvent(new CustomEvent(name, { detail }));

  const odds = D.controllers.odds({
    notify,
    showImpact: D.views.money.showSpendingImpact,
    savePlan: planApi && ((body) => planApi.save(body)), riskApi,
    explainPlan: planApi && ((planId) => planApi.explain(planId)),
    raiseGoal: (id, amount) => goals.raiseTarget(id, amount),
    onJob: (args) => riskCompare.show(args),
  });
  /* the five risk levels side by side; a confirmed level is saved like the risk picker's choice */
  const riskCompare = D.controllers.riskCompare({ view: D.views.riskCompare, choose: (preference) => odds.chooseRisk(preference) });
  const money = D.controllers.money({ form, api: moneyApi, onChange: update, onSpendingChanged: odds.spendingChanged });
  const goals = D.controllers.goals({ form, api, onChange: update });
  const retirement = D.controllers.retirement({ form, api: retirementApi, notify });

  function update() {
    const { profile, funds, fundsReady } = money.refresh();
    /* the money the goals start from: the available funds when they're entered, otherwise the net
       worth, minus the emergency fund (FinancialProfile.moneyForGoals). The goal check (step 2) and
       the chances (step 3) both start from it, so they agree. */
    const wealth = profile ? profile.moneyForGoals(funds ? funds.balance : null) : 0;
    const goal = goals.refresh(profile, wealth);
    const latestIncome = funds && funds.latestIncome ? funds.latestIncome.amount : null;
    odds.show({ profile, goals: goals.all(), selected: goal, fundsReady, wealth, latestIncome });
    retirement.refresh(profile, wealth);   // starts from the same money as the goals, and saves what's left over each month
    notify("plan:update", { profile, goal, goalCount: goals.count() });
  }

  /* ---------- Start over ---------- */

  async function startOver() {
    await money.reset();
    odds.reset();
    await retirement.reset();
    await goals.removeAll();   // updates the page when done
  }

  /* Start over asks first when there is something to lose; with nothing entered it just clears */
  document.getElementById("start-over").addEventListener("click", async () => {
    const somethingToLose = money.hasAnswers() || goals.count() > 0 || goals.hasTyped() || retirement.hasAnswers();
    if (!somethingToLose || (await D.views.fields.confirm(document.getElementById("start-over-dialog")))) {
      startOver();
    }
  });

  form.addEventListener("submit", (event) => event.preventDefault());
  D.views.fields.wireInfoTips();

  update();
  money.load();
  goals.load();
  odds.loadRisk();
  retirement.load();
})(window.Dreamimin);