/* ============================================================
   Step 4 controller (Your retirement): reads the ages, the
   yearly withdrawal and how to invest, builds a RetirementPlan
   with the money for goals and the monthly saving from step 1
   (the same money steps 2 and 3 start from), and works
   out its summary in a Web Worker (on the page when the browser
   blocks workers). With a server, it loads the saved choices
   when the page opens and saves each change through the
   retirement API client, so they're still there after a reload.
   The rules live in RetirementPlan; this file only passes input
   to it and tells the retirement view what to show.
   ============================================================ */

(function (D) {
  "use strict";

  const { format } = D;
  const view = D.views.retirement;

  /* the fields this step reads, each with its message for when it's left empty */
  const FIELDS = {
    currentAge: "Enter your age.",
    retirementAge: "Enter the age you want to retire at.",
    lastsToAge: "Enter the age your money should last to.",
    yearlyWithdrawal: "Enter how much you'll take out each year.",
  };
  const RUN_DELAY_MS = 250;    // waits this long after the last change before working the plan out
  const SAVE_DELAY_MS = 500;   // and this long before saving it

  /* the "How you invest" choices: "3 · Balanced" */
  const LEVELS = InvestmentPortfolio.all().map((p) => ({ value: p.riskLevel, label: `${p.riskLevel} · ${p.name}` }));

  /* the saved fields in one order, so two sets of choices can be compared */
  const choicesKey = ({ currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }) =>
    JSON.stringify({ currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel });

  /* api is a RetirementApi (HttpRetirementApi), or null when the page is opened straight from disk
     and the choices stay in memory. notify(name, detail) tells the step bar what changed. */
  function createRetirementController({ form, api = null, notify }) {
    const touched = new Set();
    let profile = null;          // step 1's FinancialProfile, or null while step 1 isn't valid
    let wealth = 0;              // the money for goals (FinancialProfile.moneyForGoals), as app.js works it out
    let savedKey = null;         // the choices the server has (choicesKey), or null when it has none
    let loaded = !api;           // nothing is saved until what's saved has been loaded
    let runTimer = null, saveTimer = null, runId = 0, shownKey = null;
    let worker, busy = false;    // worker: undefined until first needed, null when the browser blocks it

    /* the choices, and a message per field that's empty or invalid (RetirementPlan.validateChoices) */
    function read() {
      const values = {}, errors = {};
      let started = false, filled = true;
      for (const [name, missing] of Object.entries(FIELDS)) {
        const value = format.parseAmount(form.elements[name].value);
        if (value === null) {
          errors[name] = missing;
          filled = false;
        } else {
          started = true;
        }
        values[name] = value;
      }
      values.riskLevel = Number(form.elements.retirementRisk.value);
      const checked = RetirementPlan.validateChoices(values);
      for (const name of Object.keys(checked)) if (!errors[name]) errors[name] = checked[name];
      return { values, errors, started, filled, valid: Object.keys(errors).length === 0 };
    }

    /* Reads the fields and shows their errors (once a field has been left), saves valid choices, and
       works the plan out again when anything it uses changed. nextProfile is step 1's
       FinancialProfile, or null, and nextWealth the money for goals the other steps start from;
       leaving them out keeps the last ones. */
    function refresh(nextProfile = profile, nextWealth = wealth) {
      profile = nextProfile;
      wealth = nextWealth;
      const input = read();
      for (const name of Object.keys(FIELDS)) {
        D.views.fields.showFieldError(form, name, touched.has(name) ? input.errors[name] || "" : "");
      }
      if (api && loaded) scheduleSave(input);

      if (!input.started) return showNothing("Enter your age, when you'd like to retire, what you'll take out each year and how long it should last.");
      if (!input.filled) return showNothing("Fill in all four fields to see the chance your money lasts.");
      if (!input.valid) return showNothing(Object.values(input.errors)[0]);
      if (!profile) return showNothing("Add your monthly income and spending in step 1 to see the chance your money lasts.");

      // what the plan starts from and saves: the same money for goals as steps 2 and 3 (a negative
      // amount counts as $0), and what's left over each month
      const plan = { ...input.values, netWorth: wealth, monthlySaving: Math.max(0, profile.monthlyCashFlow) };
      const key = JSON.stringify(plan);
      if (key === shownKey) return;   // nothing the plan uses has changed
      shownKey = key;
      run(plan);
    }

    function showNothing(message) {
      runId++;
      clearTimeout(runTimer);
      shownKey = null;
      view.showEmpty(message);
      notify("plan:retirement", { text: "" });
    }

    /* ---------- working the plan out ---------- */

    function run(plan) {
      clearTimeout(runTimer);
      const id = ++runId;
      view.showWorking();
      runTimer = setTimeout(() => work(plan, id, (summary) => {
        if (id !== runId) return;   // the user changed something since; that plan is on its way
        if (!summary) {
          shownKey = null;
          view.showError();
          notify("plan:retirement", { text: "" });
          return;
        }
        view.showResult({ plan, summary, portfolio: InvestmentPortfolio.fromRiskLevel(plan.riskLevel).name });
        notify("plan:retirement", { text: new GoalProbability(summary.chance).toPercent() });
      }), RUN_DELAY_MS);
    }

    /* RetirementPlan.summary for `plan`, in the worker or on the page; onDone(null) if it fails */
    function work(plan, id, onDone) {
      const onPage = () => setTimeout(() => {
        let summary = null;
        try {
          summary = new RetirementPlan(plan).summary();
        } catch (error) {
          console.error("The retirement plan failed", error);
        }
        onDone(summary);
      });

      if (busy && worker) {   // still on an older plan: drop it rather than wait for it
        worker.terminate();
        worker = undefined;
      }
      if (worker === undefined) {
        try {
          worker = new Worker("src/retirement.worker.js");
        } catch {
          worker = null;   // browsers block workers on pages opened from disk
        }
      }
      if (!worker) return onPage();
      busy = true;
      worker.onmessage = (ev) => {
        if (ev.data.id !== id) return;
        busy = false;
        if (ev.data.error) console.error("The retirement plan failed", ev.data.error);
        onDone(ev.data.summary || null);
      };
      worker.onerror = (ev) => {
        ev.preventDefault();
        busy = false;
        worker.terminate();
        worker = null;
        onPage();
      };
      worker.postMessage({ id, plan });
    }

    /* ---------- saving to the server ---------- */

    /* Saves valid choices a moment after they change. Invalid input isn't saved: what was saved last
       stays until the input is valid again. With every field emptied, the saved choices go too. */
    function scheduleSave(input) {
      clearTimeout(saveTimer);
      if (input.valid) {
        const key = choicesKey(input.values);
        if (key !== savedKey) saveTimer = setTimeout(() => save(input.values, key), SAVE_DELAY_MS);
      } else if (!input.started && savedKey !== null) {
        saveTimer = setTimeout(clearSaved, SAVE_DELAY_MS);
      }
    }

    /* Server calls run one after another, in the order they were made, so a save still on its way
       can't reach the server after the clear Start over sends (and bring the answers back). */
    let calls = Promise.resolve();
    function inOrder(call) {
      const next = calls.then(call);
      calls = next.catch(() => {});
      return next;
    }

    async function save(values, key) {
      try {
        await inOrder(() => api.save(values));
        savedKey = key;
        view.showSaveStatus("Your retirement plan is saved.");
      } catch (error) {
        view.showSaveStatus(`Your retirement plan couldn't be saved. ${error.message}`, true);
      }
    }

    async function clearSaved() {
      try {
        await inOrder(() => api.clear());
        savedKey = null;
        view.showSaveStatus("");
      } catch (error) {
        view.showSaveStatus(`Your retirement plan couldn't be cleared. ${error.message}`, true);
      }
    }

    /* With a server, puts the saved choices back in the fields when the page opens. */
    async function load() {
      if (!api) return;
      try {
        const saved = await api.get();
        if (saved.currentAge !== null) {
          view.fillChoices(saved);
          savedKey = choicesKey(saved);
        } else {
          view.showRiskLevels(LEVELS, saved.riskLevel);
        }
      } catch (error) {
        view.showSaveStatus(`Your saved retirement plan couldn't be loaded. ${error.message}`, true);
      }
      loaded = true;
      refresh();
    }

    /* ---------- Start over ---------- */

    /* true when something has been typed, so Start over would lose it */
    const hasAnswers = () => Object.keys(FIELDS).some((name) => form.elements[name].value.trim() !== "");

    /* empties the step and, with a server, what was saved */
    async function reset() {
      for (const name of Object.keys(FIELDS)) form.elements[name].value = "";
      view.showRiskLevels(LEVELS, RetirementPlan.DEFAULT_RISK_LEVEL);
      touched.clear();
      view.showSaveStatus("");
      savedKey = null;   // so refresh has nothing to save or clear; the clear below does it
      refresh();
      clearTimeout(saveTimer);
      if (!api) return;
      try {
        await inOrder(() => api.clear());   // after any save that's still on its way
      } catch (error) {
        view.showSaveStatus(`Your saved retirement plan couldn't be cleared. ${error.message}`, true);
      }
    }

    /* ---------- events ---------- */

    const isRetirementField = (target) => Boolean(target && (target.name in FIELDS || target.name === "retirementRisk"));
    form.addEventListener("input", (event) => { if (isRetirementField(event.target)) refresh(); });
    form.addEventListener("change", (event) => { if (isRetirementField(event.target)) refresh(); });

    /* on leaving a field: mark it touched and tidy the amount, e.g. 40000 -> 40,000 */
    form.addEventListener("focusout", (event) => {
      const input = event.target;
      if (!input || !(input.name in FIELDS)) return;
      touched.add(input.name);
      const value = format.parseAmount(input.value);
      if (input.name === "yearlyWithdrawal" && value !== null && !Number.isNaN(value)) input.value = format.plain(value);
      refresh();
    });

    /* "Use" on another way to invest: choose it in the picker, which then has the focus */
    document.getElementById("retirement-levels").addEventListener("click", (event) => {
      const use = event.target.closest("[data-risk-level]");
      if (!use) return;
      form.elements.retirementRisk.value = use.dataset.riskLevel;
      form.elements.retirementRisk.focus();
      refresh();
    });

    view.showRiskLevels(LEVELS, RetirementPlan.DEFAULT_RISK_LEVEL);
    return { load, refresh, reset, hasAnswers };
  }

  D.controllers = D.controllers || {};
  D.controllers.retirement = createRetirementController;
})(window.Dreamimin);
