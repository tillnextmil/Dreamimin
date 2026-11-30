// Unit tests for the risk comparison controller (client/controllers/riskCompareController.js):
// it asks the compare task for the five levels, shows them, previews a level and saves the
// confirmed one as a RiskPreference. The view, the compare task and the save are fakes.
// Author: Jessica Chang

const { create } = require("../client/controllers/riskCompareController");
const RiskPreference = require("../src/riskPreference");

const PLANNED = [{ id: 1, name: "Trip", targetDate: "2028-01-01" }, { id: 2, name: "House" }];
const JOB = { netWorth: 5000, monthlySaving: 400, maxRiskLevel: 5, goals: [{ id: 1, targetAmount: 3000, months: 12 }, { id: 2, targetAmount: 50000, months: 100 }] };
const LEVELS = [0.2, 0.4, 0.6, 0.85, 0.9].map((p, i) => ({ maxRiskLevel: i + 1, goals: [{ goalId: 1, pAny: 0.99 }, { goalId: 2, pAny: p }] }));

/* a view that records every call, and keeps the handlers the controller gives it */
function fakeView() {
  const calls = [];
  const handlers = {};
  const record = (name) => (...args) => calls.push([name, ...args]);
  const view = {
    calls, handlers,
    showWorking: record("showWorking"), showComparison: record("showComparison"), showPreview: record("showPreview"),
    showError: record("showError"), showStatus: record("showStatus"), clear: record("clear"), focusLevel: record("focusLevel"),
    onPreview: (h) => { handlers.preview = h; }, onConfirm: (h) => { handlers.confirm = h; }, onCancel: (h) => { handlers.cancel = h; },
    last: (name) => [...calls].reverse().find((c) => c[0] === name),
  };
  return view;
}

/* runs waits straight away, and answers the compare task when told to */
function setup({ answer = LEVELS } = {}) {
  const view = fakeView();
  const jobs = [];
  const pending = [];
  const saved = [];
  const controller = create({
    view,
    choose: async (preference) => { saved.push(preference); },
    compare: (job, onDone) => { jobs.push(job); pending.push(() => onDone(answer)); },
    wait: (fn) => { fn(); return 0; },
    stopWait: () => {},
  });
  const answerAll = () => pending.splice(0).forEach((fn) => fn());
  return { view, controller, jobs, saved, answerAll };
}

const args = (level = 5, esg = false) => ({ job: { ...JOB, maxRiskLevel: level }, planned: PLANNED, preference: new RiskPreference({ maxRiskLevel: level, esg }) });

// normal case: shows working, asks for the job without its risk level, then shows the five levels
test("compares the five levels for the job", () => {
  const { view, controller, jobs, answerAll } = setup();
  controller.show(args());
  expect(view.last("showWorking")).toBeTruthy();
  expect(jobs).toHaveLength(1);
  expect(jobs[0].maxRiskLevel).toBeUndefined();
  answerAll();
  const [, shown] = view.last("showComparison");
  expect(shown.columns.map((c) => c.isCurrent)).toEqual([false, false, false, false, true]);
  expect(shown.rows.map((r) => r.name)).toEqual(["Trip", "House"]);
  expect(shown.previewing).toBeNull();
});

// normal case: pressing a level previews it; nothing is saved
test("previews a level without saving it", () => {
  const { view, controller, saved, answerAll } = setup();
  controller.show(args());
  answerAll();
  view.handlers.preview(3);
  const [, preview, current] = view.last("showPreview");
  expect(preview).toMatchObject({ maxRiskLevel: 3, name: "Balanced", isCurrent: false });
  expect(current).toBe(5);
  expect(view.last("showComparison")[1].previewing).toBe(3);
  expect(saved).toEqual([]);
});

// normal case: Use level n saves it through choose() as a RiskPreference with the same ESG choice
test("confirming saves the previewed level as a RiskPreference", async () => {
  const { view, controller, saved, answerAll } = setup();
  controller.show(args(5, true));
  answerAll();
  view.handlers.preview(2);
  await view.handlers.confirm(2);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toBeInstanceOf(RiskPreference);
  expect(saved[0]).toEqual(new RiskPreference({ maxRiskLevel: 2, esg: true }));
  expect(view.last("showStatus")[1]).toBe("Your highest risk level is now 2. Your chances are being worked out again.");
  expect(view.last("showPreview")[1]).toBeNull();
  expect(view.last("focusLevel")[1]).toBe(2);   // Use is gone, so the focus goes to the chosen level
});

// edge case: the "is now" line goes when the level is changed somewhere else afterwards
test("clears the confirmed line after another risk choice", async () => {
  const { view, controller, answerAll } = setup();
  controller.show(args(5));
  answerAll();
  view.handlers.preview(3);
  await view.handlers.confirm(3);
  controller.show(args(3));   // the odds controller plans again with the saved level
  expect(view.last("showStatus")[1]).toMatch("now 3");
  controller.show(args(4));   // then the user picks 4 in the picker
  expect(view.last("showStatus")[1]).toBe("");
});

// edge case: a new risk level redraws from the same estimates, with no new comparison
test("a new risk level only redraws", () => {
  const { view, controller, jobs, answerAll } = setup();
  controller.show(args(5));
  answerAll();
  controller.show(args(2));
  expect(jobs).toHaveLength(1);
  expect(view.last("showComparison")[1].columns[1].isCurrent).toBe(true);
});

// edge case: a changed job compares again, and a late answer for the old job is ignored
test("compares again when the job changes and ignores a stale answer", () => {
  const { view, controller, jobs, answerAll } = setup();
  controller.show(args());
  controller.show({ ...args(), job: { ...JOB, monthlySaving: 900 } });
  expect(jobs).toHaveLength(2);
  answerAll();
  expect(view.calls.filter((c) => c[0] === "showComparison")).toHaveLength(1);
});

/* a fake Worker for the default compare task: records each worker made and whether it was stopped */
function withFakeWorkers(fn) {
  const workers = [];
  global.Worker = class {
    constructor() { this.posted = []; this.terminated = false; workers.push(this); }
    postMessage(message) { this.posted.push(message); }
    terminate() { this.terminated = true; }
  };
  try {
    const view = fakeView();
    const controller = create({ view, choose: async () => {}, wait: (f) => { f(); return 0; }, stopWait: () => {} });
    fn({ view, controller, workers });
  } finally {
    delete global.Worker;
  }
}

// edge case: a new job while the worker is still comparing the old one stops that worker,
// so the old answer can't be shown for the new job
test("a new job stops the worker still comparing the old one", () => {
  withFakeWorkers(({ view, controller, workers }) => {
    controller.show(args());
    controller.show({ ...args(), job: { ...JOB, monthlySaving: 900 } });
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
    expect(workers[1].posted[0]).toMatchObject({ task: "compare", job: { monthlySaving: 900 } });
    workers[1].onmessage({ data: { levels: LEVELS } });
    expect(view.calls.filter((c) => c[0] === "showComparison")).toHaveLength(1);
  });
});

// normal case: once the worker has answered, the next job reuses it
test("reuses the worker once it has answered", () => {
  withFakeWorkers(({ controller, workers }) => {
    controller.show(args());
    workers[0].onmessage({ data: { levels: LEVELS } });
    controller.show({ ...args(), job: { ...JOB, monthlySaving: 900 } });
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(false);
    expect(workers[0].posted).toHaveLength(2);
  });
});

// edge case: Cancel closes the preview and puts the focus back on that level
test("cancel closes the preview", () => {
  const { view, controller, answerAll } = setup();
  controller.show(args());
  answerAll();
  view.handlers.preview(4);
  view.handlers.cancel();
  expect(view.last("showPreview")[1]).toBeNull();
  expect(view.last("focusLevel")[1]).toBe(4);
});

// edge case: nothing to plan clears the section
test("clears without a job", () => {
  const { view, controller } = setup();
  controller.show(null);
  expect(view.last("clear")).toBeTruthy();
});

// wrong case: a bad level shows RiskPreference's message; confirming a level that isn't previewed does nothing
test("rejects a bad level and an unpreviewed confirm", async () => {
  const { view, controller, saved, answerAll } = setup();
  controller.show(args());
  answerAll();
  view.handlers.preview(7);
  expect(view.last("showError")[1]).toBe("Choose a risk level from 1 to 5.");
  await view.handlers.confirm(3);
  expect(saved).toEqual([]);
});

// wrong case: a failed compare task says so
test("says when the comparison failed", () => {
  const { view, controller, answerAll } = setup({ answer: null });
  controller.show(args());
  answerAll();
  expect(view.last("showError")[1]).toMatch("couldn't be compared");
  expect(view.calls.some((c) => c[0] === "showComparison")).toBe(false);
});
