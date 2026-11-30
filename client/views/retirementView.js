/* ============================================================
   Step 4 view (Your retirement): the chance the money lasts
   with its verdict, what the money looks like at retirement and
   at the last age, the most that can be taken out and still be
   Realistic, and the chance at each of the five ways to invest.
   Display only; the retirement controller works out the plan
   and decides what to show.
   ============================================================ */

(function (D) {
  "use strict";

  const { format } = D;
  const $ = (id) => document.getElementById(id);
  const RING = 2 * Math.PI * 27;   // circumference of the r=27 ring, as on the goal cards
  /* simulated balances are rough, so they're shown short: $717.3K, $2.1M */
  const compact = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 });

  const probability = (value) => new GoalProbability(value);

  function text(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = content;
    return el;
  }

  /* fills the "How you invest" picker (levels: [{ value, label }]) and chooses `selected` */
  function showRiskLevels(levels, selected) {
    const select = $("retirementRisk");
    if (select.options.length !== levels.length) {
      select.replaceChildren(...levels.map(({ value, label }) => new Option(label, String(value))));
    }
    select.value = String(selected);
  }

  /* puts saved choices back in the fields; null leaves a field empty */
  function fillChoices({ currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }) {
    $("currentAge").value = currentAge ?? "";
    $("retirementAge").value = retirementAge ?? "";
    $("lastsToAge").value = lastsToAge ?? "";
    $("yearlyWithdrawal").value = yearlyWithdrawal === null || yearlyWithdrawal === undefined ? "" : format.plain(yearlyWithdrawal);
    $("retirementRisk").value = String(riskLevel);
  }

  function showEmpty(message) {
    $("retirement-empty").hidden = false;
    $("retirement-result").hidden = true;
    $("retirement-empty-text").textContent = message;
    $("retirement-empty-link").hidden = !message.includes("step 1");
  }

  /* while a new plan is worked out, the last one stays on screen, dimmed; the first time, says so */
  function showWorking() {
    const result = $("retirement-result");
    if (result.hidden) return showEmpty("Working out the chance your money lasts…");
    result.classList.add("is-working");
    result.setAttribute("aria-busy", "true");
  }

  /* "Starts from the $8,000 your goals start from, and saves the $1,300 a month you have left over until
     you retire at 65." netWorth is the money for goals: the available funds, or the net worth when
     they're empty, minus the emergency fund. */
  function startText({ netWorth, monthlySaving, currentAge, retirementAge }) {
    const saving = monthlySaving > 0 && retirementAge > currentAge;
    if (netWorth <= 0 && !saving) {
      return "There's no money to take out yet: nothing is left for your goals after your emergency fund, and nothing is left over each month. Add your savings or income in step 1 to see a real chance.";
    }
    const start = netWorth > 0 ? `Starts from the ${format.money(netWorth)} your goals start from`
      : "Starts from $0, since nothing is left for your goals after your emergency fund";
    if (retirementAge === currentAge) return `${start}, and you retire this year.`;
    if (!saving) return `${start}. You aren't saving anything each month, so only that grows until you retire at ${retirementAge}.`;
    return `${start}, and saves the ${format.money(monthlySaving)} a month you have left over until you retire at ${retirementAge}.`;
  }

  /* what the most that's still Realistic means next to what the user wants to take out */
  function sustainableText(most, wanted) {
    if (most <= 0) return "Even $1 a year doesn't reach an 80% chance. Retiring later or saving more each month would help.";
    if (most >= wanted) return `You could take out up to ${format.money(most)} a year and still have an 80% chance or better (Realistic).`;
    return `For an 80% chance or better (Realistic), take out up to ${format.money(most)} a year, or retire later or save more each month.`;
  }

  /* the chance at each way to invest, lowest risk first, with a button to use any other one */
  function showLevels(levels, chosen) {
    const list = $("retirement-levels");
    list.replaceChildren();
    for (const level of levels) {
      const chance = probability(level.chance);
      const item = document.createElement("li");
      item.className = "ways__item";
      item.dataset.tone = chance.tone;
      item.classList.toggle("is-chosen", level.riskLevel === chosen);
      const name = text("span", "ways__name", `${level.riskLevel} · ${level.name}`);
      const meter = document.createElement("span");
      meter.className = "ways__meter";
      meter.setAttribute("aria-hidden", "true");
      const fill = document.createElement("span");
      fill.className = "ways__fill";
      fill.style.width = `${Math.round(level.chance * 100)}%`;
      meter.append(fill);
      const value = text("span", "ways__value", chance.toPercent());
      const verdict = text("span", "sr-only", `, ${chance.verdict}`);
      item.append(name, meter, value, verdict);
      if (level.riskLevel === chosen) {
        item.append(text("span", "ways__chosen", "Your choice"));
      } else {
        const use = text("button", "link-btn ways__use", "Use");
        use.type = "button";
        use.dataset.riskLevel = String(level.riskLevel);
        use.setAttribute("aria-label", `Use ${level.name} (level ${level.riskLevel}), ${chance.toPercent()} chance`);
        item.append(use);
      }
      list.append(item);
    }
  }

  /* plan: the RetirementPlan's fields; summary: RetirementPlan.summary(); portfolio: the chosen one's name */
  function showResult({ plan, summary, portfolio }) {
    const chance = probability(summary.chance);
    $("retirement-empty").hidden = true;
    const result = $("retirement-result");
    result.hidden = false;
    result.classList.remove("is-working");
    result.setAttribute("aria-busy", "false");

    const card = $("retirement-chance");
    card.dataset.tone = chance.tone;
    card.querySelector(".chance__arc").setAttribute("stroke-dashoffset", String(RING * (1 - summary.chance)));
    card.querySelector(".chance__num").textContent = chance.toPercent();
    $("retirement-chance-name").textContent = `Money lasts to ${plan.lastsToAge}`;
    const years = plan.lastsToAge - plan.retirementAge;
    $("retirement-chance-meta").textContent =
      `Retire at ${plan.retirementAge} · ${format.money(plan.yearlyWithdrawal)} a year for ${format.plural(years, "year")} · ${portfolio}`;
    const status = $("retirement-verdict");
    status.className = "status status--" + chance.tone;
    status.textContent = chance.verdict;
    $("retirement-chance-detail").textContent =
      `Every withdrawal is paid in ${chance.toPercent()} of ${RetirementPlan.PATHS.toLocaleString("en-US")} simulated markets.`;

    $("retirement-start").textContent = startText(plan);
    const { p10, p50, p90 } = summary.balanceAtRetirement;
    $("retirement-at-start").textContent = compact.format(p50);
    $("retirement-range").textContent = `${compact.format(p10)} to ${compact.format(p90)}`;
    $("retirement-left-label").textContent = `Left at ${plan.lastsToAge}, typical market`;
    $("retirement-left").textContent = compact.format(summary.medianBalanceAtEnd);
    $("retirement-unlucky").textContent = summary.unluckyRunsOutAge === null
      ? `Still lasts to ${plan.lastsToAge}`
      : `Runs out at ${summary.unluckyRunsOutAge}`;
    $("retirement-sustainable").textContent = sustainableText(summary.sustainableWithdrawal, plan.yearlyWithdrawal);
    showLevels(summary.levels, plan.riskLevel);
  }

  /* the plan couldn't be worked out (a bug, not the user's input) */
  function showError() {
    showEmpty("Something went wrong working out your retirement. Change a value to try again.");
  }

  /* whether the choices are saved: a quiet line, or a red one when saving or loading failed */
  function showSaveStatus(message, isError = false) {
    const status = $("retirement-save-status");
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  D.views = D.views || {};
  D.views.retirement = { showRiskLevels, fillChoices, showEmpty, showWorking, showResult, showError, showSaveStatus };
})(window.Dreamimin);
