/* ============================================================
   Step 3 controller: compare the five risk levels. Asks the
   planner worker's compare task (MultiGoalPlanner.
   compareRiskLevels) for every goal's chance at each level,
   builds a RiskComparison from it, and tells the risk compare
   view what to show. Pressing a level previews it; Use level n
   saves it through choose(), which checks it with
   RiskPreference and saves it with the risk API, and the plan
   trains again. The rules (what a preview shows, which
   preference to save) live in RiskComparison.
   ============================================================ */

(function (global) {
  "use strict";

  const D = global.Dreamimin || {};
  const RiskComparison = global.RiskComparison || require("../../src/riskComparison");

  const DEBOUNCE_MS = 200;   // wait for typing to pause before comparing

  /* Sends { task: "compare", job } to a worker of its own and calls onDone(levels), or null when it
     failed. Without a worker (browsers block them on file:// pages) it runs on the page. A new job
     while the worker is still comparing an old one stops that worker and starts a fresh one, so the
     old answer can't arrive and be shown for the new job. */
  function workerCompare() {
    let worker;
    let busy = false;
    const onPage = (job, onDone) => setTimeout(() => {
      try {
        onDone(global.MultiGoalPlanner.compareRiskLevels(job));
      } catch (error) {
        console.error("Risk comparison failed", error);
        onDone(null);
      }
    });
    return (job, onDone) => {
      if (worker && busy) {
        worker.terminate();
        worker = undefined;
      }
      if (worker === undefined) {
        try {
          worker = new Worker("src/planner.worker.js");
        } catch {
          worker = null;
        }
      }
      if (!worker) return onPage(job, onDone);
      busy = true;
      worker.onmessage = (ev) => {
        busy = false;
        onDone(ev.data.levels);
      };
      worker.onerror = (ev) => {
        ev.preventDefault();
        busy = false;
        worker.terminate();
        worker = null;
        onPage(job, onDone);
      };
      worker.postMessage({ task: "compare", job });
    };
  }

  /* view: the risk compare view; choose(preference) saves a RiskPreference and plans again (the odds
     controller's choice, PUT /api/risk-preference) and returns a promise; compare(job, onDone) runs
     the compare task (a worker by default; tests pass their own); wait(fn, ms) delays a call */
  function createRiskCompareController({ view, choose, compare = workerCompare(), wait = setTimeout, stopWait = clearTimeout }) {
    let key = null;          // the job the comparison is for (without its risk level)
    let levels = null;       // compareRiskLevels' answer for that job
    let goals = [];          // the planned goals, to name the rows
    let preference = null;   // the user's RiskPreference
    let comparison = null;   // the RiskComparison on screen
    let previewing = null;   // the level being previewed, or null
    let confirmed = null;    // the level last saved here, while its "is now" line is shown
    let run = 0, timer = null;

    function render() {
      comparison = new RiskComparison({ levels, goals, preference });
      view.showComparison({ columns: comparison.columns(), rows: comparison.rows(), previewing });
      view.showPreview(previewing === null ? null : comparison.preview(previewing), comparison.currentLevel);
    }

    function clear() {
      run++;
      stopWait(timer);
      key = levels = comparison = previewing = confirmed = null;
      goals = [];
      view.clear();
    }

    /* job: the planner's job; planned: the planned goals [{ id, name }]; preference: the current
       RiskPreference. null clears the section. A new risk level or ESG choice, or renamed goals,
       only redraws; other changes to the job compare again. */
    function show(args) {
      if (!args || !args.job) return clear();
      goals = args.planned.map(({ id, name }) => ({ id, name }));
      preference = args.preference;
      if (confirmed !== null && confirmed !== preference.maxRiskLevel) {   // chosen elsewhere since
        confirmed = null;
        view.showStatus("");
      }
      const job = RiskComparison.jobFor(args.job);
      const nextKey = JSON.stringify(job);
      if (nextKey === key) {
        if (levels) render();
        return;
      }
      key = nextKey;
      levels = comparison = previewing = null;
      view.showPreview(null);
      view.showError("");
      view.showWorking();
      const id = ++run;
      stopWait(timer);
      timer = wait(() => compare(job, (answer) => {
        if (id !== run) return;   // the job changed while comparing
        if (!answer) return view.showError("The risk levels couldn't be compared. Try changing your plan again.");
        try {
          levels = answer;
          render();
        } catch (error) {
          levels = null;
          view.showError(error.message);
        }
      }), DEBOUNCE_MS);
    }

    /* shows how a level compares with the current one; nothing is saved yet */
    function preview(level) {
      if (!comparison) return;
      view.showStatus("");
      try {
        comparison.preview(level);   // checks the level
      } catch (error) {
        return view.showError(error.message);
      }
      view.showError("");
      previewing = level;
      render();
    }

    function cancel() {
      const level = previewing;
      previewing = null;
      if (comparison) render();
      if (level !== null) view.focusLevel(level);
    }

    /* saves the previewed level as the new RiskPreference (with the same ESG choice) */
    async function confirm(level) {
      if (!comparison || level !== previewing) return;
      let next;
      try {
        next = comparison.choose(level);
      } catch (error) {
        return view.showError(error.message);
      }
      previewing = null;
      confirmed = next.maxRiskLevel;
      render();   // closes the preview
      const saving = choose(next);   // uses the level right away (redrawing this table), then saves it
      view.focusLevel(next.maxRiskLevel);   // Use is gone with the preview, so focus the level just chosen
      await saving;   // shows whether it saved, and plans again
      if (confirmed === next.maxRiskLevel) view.showStatus(`Your highest risk level is now ${next.maxRiskLevel}. Your chances are being worked out again.`);
    }

    view.onPreview(preview);
    view.onConfirm(confirm);
    view.onCancel(cancel);

    return { show, preview, confirm, cancel, reset: clear };
  }

  const api = { create: createRiskCompareController, DEBOUNCE_MS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else {
    D.controllers = D.controllers || {};
    D.controllers.riskCompare = createRiskCompareController;
  }
})(typeof window !== "undefined" ? window : globalThis);
