/* ============================================================
   Step 3 controller (Your chances): plans every goal together
   with the MultiGoalPlanner, in a Web Worker when the browser
   allows it and on the page otherwise, keeps finished plans and
   saves each one on the server, answers the what-if slider from
   the planner's quick estimate, keeps the risk preference (the
   highest risk level the plan uses and the ESG choice, saved on
   the server), compares raising a goal with taking less risk
   when extra money comes in, asks for a saved plan's explanation
   in plain words (Claude, through the server), and tells the
   odds view and the step bar what to show.
   ============================================================ */

(function (D) {
  "use strict";

  const view = D.views.odds;
  const DEBOUNCE_MS = 450;          // wait for typing to pause before training
  const SLICE_MS = 30;              // keep each on-page slice under one frame
  const WHATIF_DEBOUNCE_MS = 120;   // wait for the slider to pause before estimating
  const WHATIF_STEP = 50;           // the slider moves the monthly saving in $50 steps
  const WHATIF_SPAN = 500;          // and reaches at least $500 above what is saved now

  const NO_GOALS = "Add your money and a goal to see your chances of reaching it if you invest.";

  /* the planner's fields of a goal, so renaming a goal doesn't retrain */
  const plannerGoal = ({ id, targetAmount, months, priority, minAcceptableAmount }) => ({ id, targetAmount, months, priority, minAcceptableAmount });

  /* notify(name, detail) tells the step bar (views/steps.js) what changed;
     showImpact(text) shows on step 1 how recorded spending changed the chance;
     savePlan(body) saves a finished plan (POST /api/plans) and returns a promise, or is null when
     there is no server to save to; riskApi is a RiskApi (HttpRiskApi), or null without a server;
     raiseGoal(goalId, targetAmount) saves a goal's new amount and returns a promise;
     explainPlan(planId) asks the server to explain a saved plan and resolves to { text }, or is
     null when there is no server;
     onJob({ job, planned, preference }) gets the planner's job each time it is worked out (null
     when there is nothing to plan), for the risk level comparison */
  function createOddsController({ notify, showImpact, savePlan = null, riskApi = null, raiseGoal, explainPlan = null, onJob = () => {} }) {
    /* the planner gives the same result for the same job, so finished plans are kept per job */
    const plans = new Map();
    let worker = null, runId = 0, debounce = null, currentKey = null;
    let plan = null;        // what the page shows: the planned goals, the money and today
    let shownLook = null;   // everything the page shows, so an update that changes nothing is skipped
    /* After spending is recorded or removed, step 1 says how the chosen goal's chance changed, e.g.
       "39% to 8%". lastChance is the chance shown most recently; chanceBefore is the one before. */
    let lastChance = null, chanceBefore = null, goalName = "";
    let preference = new RiskPreference();   // the highest risk level the plan uses, and the ESG choice
    let lastShown = null;                     // the last show() arguments, to plan again when the preference changes

    function stopPlanner() {
      runId++;
      clearTimeout(debounce);
      if (worker) worker.terminate();
      worker = null;
    }

    /* step is where the user can fix what's missing: "money" (step 1) or "goal" (step 2) */
    function clear(text, step = "money") {
      stopPlanner();
      upgrade.job = null;
      view.showUpgradeChoices(null);
      onJob(null);
      currentKey = shownLook = plan = null;
      lastChance = chanceBefore = null;
      resetWhatIf(null);
      showImpact("");
      view.showEmpty(text, step);
      view.showExplanation(null);
      notify("plan:empty");
    }

    /* Saves a finished plan once; done.saved says how that went ({ state: "saving" | "saved" |
       "failed", message }), and the page shows it while that plan is on screen. A plan that couldn't
       be saved is tried again when it is shown again. */
    function save(key, done) {
      if (savePlan && (!done.saved || done.saved.state === "failed")) {
        done.saved = { state: "saving" };
        savePlan(done.result.toJSON()).then(
          (saved) => { done.saved = { state: "saved", id: saved && saved.id }; },
          (error) => { done.saved = { state: "failed", message: error.message }; },
        ).then(() => {
          if (key !== currentKey) return;
          view.showSaved(done.saved);
          showExplanation(done);
        });
      }
      if (key === currentKey) {
        view.showSaved(done.saved);
        showExplanation(done);
      }
    }

    /* ---------- explain my plan ---------- */

    /* done.explanation is { state: "asking" | "done" | "failed", text, message } for that plan, so
       going back to a plan shows its answer again without asking twice */
    function showExplanation(done) {
      if (!explainPlan || !done) return view.showExplanation(null);
      view.showExplanation({ saved: done.saved && done.saved.state, ...done.explanation });
    }

    async function explain() {
      const key = currentKey, done = plans.get(key);
      if (!explainPlan || !done || !done.saved || !done.saved.id) return;
      if (done.explanation && ["asking", "done"].includes(done.explanation.state)) return;
      done.explanation = { state: "asking" };
      showExplanation(done);
      try {
        const { text } = await explainPlan(done.saved.id);
        done.explanation = { state: "done", text };
      } catch (error) {
        done.explanation = { state: "failed", message: error.message };
      }
      if (key === currentKey) showExplanation(done);
    }

    document.getElementById("explain-plan").addEventListener("click", explain);

    /* the planner's result as a MultiGoalPlan, its portfolios named for the preference ("ESG Balanced") */
    const toPlan = (message) => new MultiGoalPlan({ ...message, portfolios: preference.portfolioNames(message.portfolios) });

    /* done: { message: the planner's result, result: a MultiGoalPlan, esg, timeline, saved } */
    function showResult(done) {
      if (done.esg !== preference.esg) {   // the ESG choice only renames the portfolios, so no retraining
        done.result = toPlan(done.message);
        done.esg = preference.esg;
      }
      const { result, timeline } = done;
      view.showPlan(plan, result);
      view.showTimeline({
        points: timeline,
        start: Math.max(0, plan.wealth),
        goals: plan.goals.map((g) => ({ name: g.name, months: g.months, date: FinancialGoal.parseDate(g.targetDate) })),
        today: plan.today,
      });
      const chosen = result.goals.find((r) => String(r.goalId) === String(plan.selectedId));
      showSpendingImpact(chosen ? chosen.chance.toPercent() : null);
      const text = result.goals.length === 1
        ? result.goals[0].chance.toPercent()
        : `${result.realisticCount()} of ${result.goals.length} realistic`;
      notify("plan:result", { text });
    }

    function showSpendingImpact(now) {
      lastChance = now;
      if (!chanceBefore || !now) return showImpact("");
      const of = goalName ? `of reaching ${goalName}` : "of reaching your goal";
      showImpact(now === chanceBefore ? `Your chance ${of} stays at ${now}.` : `Your chance ${of} went from ${chanceBefore} to ${now}.`);
      chanceBefore = null;
    }

    /* ---------- training ---------- */

    /* Without a worker (browsers block them on file:// pages) the planner runs here, a slice at a time. */
    function runOnPage(job, id, onMessage) {
      const steps = MultiGoalPlanner.planSteps(job);
      const slice = () => {
        if (id !== runId) return;
        const until = performance.now() + SLICE_MS;
        try {
          while (performance.now() < until) {
            const next = steps.next();
            if (next.done) return onMessage({ type: "result", ...next.value });
            onMessage(next.value);
          }
        } catch (error) {
          console.error("MultiGoalPlanner failed", error);
          view.showTrainingError();
          return;
        }
        setTimeout(slice);
      };
      setTimeout(slice);
    }

    function runPlanner(job, key) {
      const id = runId;
      const onMessage = (m) => {
        if (id !== runId) return;
        if (m.type === "progress") {
          view.showTraining(m.done, m.total, m.goals);
          notify("plan:progress");
        } else if (m.type === "result") {
          let done;
          try {
            done = { message: m, result: toPlan(m), esg: preference.esg, timeline: m.timeline };
          } catch (error) {
            console.error("The plan didn't make sense", error);
            view.showTrainingError();
            return;
          }
          plans.set(key, done);
          showResult(done);
          save(key, done);
          if (worker) worker.terminate();
          worker = null;
        }
      };
      try {
        worker = new Worker("src/planner.worker.js");
        worker.onmessage = (ev) => onMessage(ev.data);
        worker.onerror = (ev) => {
          ev.preventDefault();
          if (id !== runId) return;
          worker.terminate();
          worker = null;
          runOnPage(job, id, onMessage);
        };
        worker.postMessage({ job });
      } catch {
        worker = null;
        runOnPage(job, id, onMessage);
      }
    }

    /* profile is a FinancialProfile or null; goals are all the saved goals (API shape); selected is
       the goal chosen in step 2, or null; wealth is where the money starts: the funds left when
       they're entered, otherwise the net worth, minus the emergency fund */
    function show(args) {
      lastShown = args;
      const { profile, goals, selected, fundsReady, wealth, latestIncome = null } = args;
      goalName = selected ? selected.name : "";
      if (!profile && !goals.length) return clear(NO_GOALS);
      if (!profile) return clear("Add your monthly income and spending in step 1 to see your chances.");
      if (!goals.length) return clear("Add a goal in step 2 to see your chances of reaching it if you invest.", "goal");
      if (!fundsReady) return clear("Fix your available funds to see your chances.");

      const today = new Date();
      const { planned, left } = GoalList.forPlanner(goals, today);
      if (!planned.length) {
        return clear(`None of your goals can be planned. In step 2, give each one a date after today and within ${GoalList.MAX_YEARS} years.`, "goal");
      }

      const job = { netWorth: wealth, monthlySaving: profile.monthlyCashFlow, maxRiskLevel: preference.maxRiskLevel, goals: planned.map(plannerGoal) };
      const key = JSON.stringify(job);
      const next = { goals: planned, left, wealth, keepsFund: profile.emergencyFund > 0, monthly: profile.monthlyCashFlow, today, selectedId: selected ? selected.id : null };
      onJob({ job, planned, preference });
      const look = JSON.stringify([key, planned.map((g) => [g.name, g.targetDate]), left, next.keepsFund, next.selectedId, preference.esg]);
      if (look === shownLook) return;   // nothing on the page would change
      const fresh = plan === null;
      shownLook = look;
      plan = next;
      if (key !== whatIf.key) resetWhatIf(job, key);
      else whatIf.goals = planned;   // the same job; names may have changed
      if (key !== upgrade.key) view.showUpgradeChoices(null);   // a compare from another job is out of date
      upgrade.job = job;
      upgrade.key = key;
      view.showUpgrade(planned, latestIncome);

      view.showWorking({ goals: planned, left, fresh, plan });
      view.showExplanation(null);   // shown again once this plan is ready and saved
      if (plans.has(key)) {
        stopPlanner();
        currentKey = key;
        showResult(plans.get(key));
        return save(key, plans.get(key));
      }
      if (key === currentKey) return;   // the same plan is still training; only names or the chosen goal changed
      currentKey = key;
      stopPlanner();
      view.showTraining(0, 0, null);
      notify("plan:progress");
      debounce = setTimeout(() => runPlanner(job, key), DEBOUNCE_MS);
    }

    /* ---------- what if ---------- */

    /* One request at a time goes to a worker of its own, so the slider never waits on training;
       while one runs, only the newest slider value waits for its turn. */
    const whatIf = { key: null, job: null, goals: [], run: 0, timer: null, busy: false, waiting: null, worker: undefined };
    const slider = document.getElementById("whatif-saving");

    function resetWhatIf(job, key = null) {
      whatIf.run++;
      clearTimeout(whatIf.timer);
      whatIf.key = key;
      whatIf.job = job;
      whatIf.goals = job ? plan.goals : [];
      if (!job) return;
      const current = job.monthlySaving;
      const min = current > 0 ? -Math.floor(current / WHATIF_STEP) * WHATIF_STEP : 0;
      const max = Math.max(WHATIF_SPAN, Math.ceil(Math.abs(current) / WHATIF_STEP) * WHATIF_STEP);
      view.setWhatIfRange({ current, min, max, step: WHATIF_STEP });
    }

    function estimate(delta) {
      const run = ++whatIf.run;
      if (delta === 0) return view.showWhatIf([]);
      view.showWhatIfWorking();
      const message = { task: "whatIf", job: whatIf.job, changes: { monthlySaving: whatIf.job.monthlySaving + delta } };
      quickTask(message, (m) => {
        if (run !== whatIf.run || !m) return;
        const names = new Map(whatIf.goals.map((g) => [String(g.id), g.name]));
        view.showWhatIf(m.goals
          .filter((g) => g.change !== null && names.has(String(g.goalId)))
          .map((g) => ({ name: names.get(String(g.goalId)), before: g.before, after: g.after, change: g.change })));
      });
    }

    function quickTask(message, onDone) {
      whatIf.waiting = { message, onDone };
      if (!whatIf.busy) sendWaiting();
    }

    function sendWaiting() {
      if (!whatIf.waiting) return;
      const { message, onDone } = whatIf.waiting;
      whatIf.waiting = null;
      whatIf.busy = true;
      const finish = (data) => {
        whatIf.busy = false;
        onDone(data);
        sendWaiting();
      };
      const onPage = () => setTimeout(() => {
        let data = null;
        try {
          data = MultiGoalPlanner.whatIf(message.job, message.changes);
        } catch (error) {
          console.error("What-if estimate failed", error);
        }
        finish(data);
      });
      if (whatIf.worker === undefined) {
        try {
          whatIf.worker = new Worker("src/planner.worker.js");
        } catch {
          whatIf.worker = null;
        }
      }
      if (!whatIf.worker) return onPage();
      whatIf.worker.onmessage = (ev) => finish(ev.data);
      whatIf.worker.onerror = (ev) => {
        ev.preventDefault();
        whatIf.worker.terminate();
        whatIf.worker = null;
        onPage();
      };
      whatIf.worker.postMessage(message);
    }

    slider.addEventListener("input", () => {
      if (!whatIf.job) return;
      const delta = Number(slider.value);
      view.showWhatIfValue(delta);
      clearTimeout(whatIf.timer);
      whatIf.timer = setTimeout(() => estimate(delta), WHATIF_DEBOUNCE_MS);
    });
    document.getElementById("whatif-reset").addEventListener("click", () => {
      slider.value = "0";
      view.showWhatIfValue(0);
      estimate(0);
      slider.focus();
    });

    /* ---------- extra money: raise a goal or take less risk ---------- */

    /* the job the comparison is for, and the two choices once worked out */
    const upgrade = { job: null, key: null, choices: null, run: 0 };

    /* the planner's per-goal changes as the view's rows, named and in plan order */
    function changeRows(result) {
      const names = new Map(plan.goals.map((g) => [String(g.id), g.name]));
      return result.goals
        .filter((g) => g.change !== null && names.has(String(g.goalId)))
        .map((g) => ({ name: names.get(String(g.goalId)), before: g.before, after: g.after, change: g.change }));
    }

    /* builds both choices (UpgradeChoice has the rules) and asks the planner's quick estimate how each
       changes every goal's chance */
    function compareChoices() {
      view.showUpgradeStatus("");
      if (!upgrade.job) return;
      const { extraText, goalId } = view.readUpgrade();
      let options;
      try {
        options = UpgradeChoice.options(upgrade.job, { extra: D.format.parseAmount(extraText), goalId });
      } catch (error) {
        view.showUpgradeChoices(null);
        return view.showUpgradeError(error.message);
      }
      view.showUpgradeError("");
      const run = ++upgrade.run;
      const job = upgrade.job;
      const goal = plan.goals.find((g) => String(g.id) === String(options.raise.goalId));
      const names = preference.portfolioNames();
      quickTask({ task: "whatIf", job, changes: options.raise.changes }, (raised) => {
        if (run !== upgrade.run || !raised) return;
        const finish = (safer) => {
          if (run !== upgrade.run) return;
          upgrade.choices = options;
          view.showUpgradeChoices({
            raise: { title: `Raise ${goal.name} to ${D.format.money(options.raise.targetAmount)}`, rows: changeRows(raised) },
            safer: options.safer && safer
              ? { title: `Move to level ${options.safer.maxRiskLevel} · ${names[options.safer.maxRiskLevel - 1]}`, rows: changeRows(safer) }
              : null,
          });
        };
        if (!options.safer) return finish(null);
        quickTask({ task: "whatIf", job, changes: options.safer.changes }, (safer) => finish(safer));
      });
    }

    /* applies a choice: saves the raised goal, or the safer risk level; the plan then trains again */
    async function applyRaise() {
      const options = upgrade.choices;
      if (!options) return;
      const goal = plan.goals.find((g) => String(g.id) === String(options.raise.goalId));
      try {
        await raiseGoal(options.raise.goalId, options.raise.targetAmount);
      } catch (error) {
        return view.showUpgradeError(error.message);
      }
      upgrade.choices = null;
      view.showUpgradeChoices(null);
      view.showUpgradeStatus(`${goal ? goal.name : "Your goal"} is now ${D.format.money(options.raise.targetAmount)}. Your chances are being worked out again.`);
    }

    async function applySafer() {
      const options = upgrade.choices;
      if (!options || !options.safer) return;
      upgrade.choices = null;
      view.showUpgradeChoices(null);
      await choose({ maxRiskLevel: options.safer.maxRiskLevel, esg: preference.esg });
      view.showUpgradeStatus(`Your highest risk level is now ${options.safer.maxRiskLevel}. Your chances are being worked out again.`);
    }

    document.getElementById("upgrade-compare").addEventListener("click", compareChoices);
    document.getElementById("upgrade-raise").addEventListener("click", applyRaise);
    document.getElementById("upgrade-safer").addEventListener("click", applySafer);

    /* ---------- risk preference ---------- */

    /* shows the preference, then plans again with it (the risk level is part of the planner's job).
       The level is chosen in the five-level table (the risk compare controller calls chooseRisk);
       the ESG box is the only risk control here. */
    function usePreference(next) {
      preference = next;
      view.showRisk(preference);
      view.showPortfolios(preference.describePortfolios());
      if (lastShown) show(lastShown);
    }

    /* With a server, loads the saved risk preference when the page opens. */
    async function loadRisk() {
      view.showRisk(preference);
      if (!riskApi) return;
      try {
        usePreference(new RiskPreference(await riskApi.get()));
      } catch (error) {
        view.showRiskStatus(`Your risk choice couldn't be loaded. ${error.message}`, true);
      }
    }

    /* saves a new choice (when there is a server) and plans again with it */
    async function choose(chosen) {
      let next;
      try {
        next = new RiskPreference(chosen);   // RiskPreference checks it
      } catch (error) {
        return view.showRiskStatus(error.message, true);
      }
      usePreference(next);
      if (!riskApi) return;
      try {
        await riskApi.save(next);
        view.showRiskStatus("Your risk choice is saved.");
      } catch (error) {
        view.showRiskStatus(`Your risk choice couldn't be saved. ${error.message}`, true);
      }
    }

    document.getElementById("riskEsg").addEventListener("change", () => choose({ maxRiskLevel: preference.maxRiskLevel, esg: view.readEsg() }));

    /* ---------- spending on step 1 ---------- */

    /* call just before spending changes, so the next result can say how the chance moved */
    function spendingChanged() {
      chanceBefore = lastChance;
      showImpact(chanceBefore ? "Working out your new chance…" : "");
    }

    /* Start over: also puts the risk choice back to level 5 without ESG and empties the extra money */
    function reset() {
      lastChance = chanceBefore = null;
      showImpact("");
      upgrade.choices = null;
      lastShown = null;   // the inputs from before Start over; the next update brings the new ones
      view.resetUpgrade();
      view.showRiskStatus("");
      const fresh = new RiskPreference();
      if (fresh.maxRiskLevel !== preference.maxRiskLevel || fresh.esg !== preference.esg) choose(fresh);
    }

    view.showPortfolios(preference.describePortfolios());
    return { show, spendingChanged, reset, loadRisk, chooseRisk: choose };
  }

  D.controllers = D.controllers || {};
  D.controllers.odds = createOddsController;
})(window.Dreamimin);