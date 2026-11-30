/* ============================================================
   Step 3 view: the five risk levels side by side. A table with
   a column per level and a row per goal (each goal's chance at
   that level), a button per level to preview it, and the
   preview with its Use and Cancel buttons. Display only; the
   risk comparison controller decides what to show and handles
   the buttons it is given through onPreview, onConfirm and
   onCancel.
   ============================================================ */

(function (D) {
  "use strict";

  const $ = (id) => document.getElementById(id);

  function text(tag, className, content) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    el.textContent = content;
    return el;
  }

  const goalsWord = (n) => `${n} ${n === 1 ? "goal" : "goals"}`;

  /* the section is only there while there is a plan to compare */
  function showSection(visible) {
    $("compare-section").hidden = !visible;
  }

  function showWorking() {
    showSection(true);
    $("compare-working").hidden = false;
    $("compare-table").classList.add("is-working");
    $("compare-table").setAttribute("aria-busy", "true");
  }

  /* columns: [{ maxRiskLevel, name, isCurrent, realistic }]; rows: [{ name, chances: [{ toPercent(),
     tone }] }], one chance per column; previewing: the level being previewed, or null */
  function showComparison({ columns, rows, previewing = null }) {
    showSection(true);
    $("compare-working").hidden = true;
    const table = $("compare-table");
    table.classList.remove("is-working");
    table.removeAttribute("aria-busy");

    // redrawing replaces the level buttons, so remember which one had the focus and give it back
    const active = document.activeElement;
    const focused = active && active.closest ? active.closest("#compare-head .levels__level") : null;
    const keepFocus = focused ? Number(focused.dataset.level) : null;

    const head = $("compare-head");
    head.replaceChildren(text("th", "levels__corner", "Goal"));
    head.firstChild.scope = "col";
    for (const col of columns) {
      const th = document.createElement("th");
      th.scope = "col";
      th.className = "levels__col" + (col.isCurrent ? " is-current" : "") + (col.maxRiskLevel === previewing ? " is-previewing" : "");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "levels__level";
      button.dataset.level = String(col.maxRiskLevel);
      button.setAttribute("aria-pressed", String(col.maxRiskLevel === previewing));
      // the name is what the button shows, after a "Preview" only screen readers hear, so it
      // includes the visible text (WCAG 2.5.3)
      button.append(
        text("span", "sr-only", "Preview "),
        text("span", "levels__num", `Level ${col.maxRiskLevel}`),
        text("span", "levels__name", col.name),
      );
      if (col.isCurrent) button.append(text("span", "levels__badge", "Yours"));
      th.append(button);
      head.append(th);
    }
    if (keepFocus !== null) focusLevel(keepFocus);

    const body = $("compare-body");
    body.replaceChildren();
    for (const row of rows) {
      const tr = document.createElement("tr");
      const name = text("th", "levels__goal", row.name);
      name.scope = "row";
      tr.append(name);
      row.chances.forEach((chance, i) => {
        const td = text("td", "levels__cell", chance.toPercent());
        td.dataset.tone = chance.tone;
        if (columns[i].isCurrent) td.classList.add("is-current");
        if (columns[i].maxRiskLevel === previewing) td.classList.add("is-previewing");
        tr.append(td);
      });
      body.append(tr);
    }

    const foot = $("compare-foot");
    const tr = document.createElement("tr");
    const label = text("th", "levels__goal", "Realistic (80%+)");
    label.scope = "row";
    tr.append(label);
    for (const col of columns) {
      const td = text("td", "levels__cell levels__total", `${col.realistic} of ${rows.length}`);
      if (col.isCurrent) td.classList.add("is-current");
      if (col.maxRiskLevel === previewing) td.classList.add("is-previewing");
      tr.append(td);
    }
    foot.replaceChildren(tr);
  }

  /* preview: { maxRiskLevel, name, isCurrent, realisticBefore, realisticAfter, rows } (see
     RiskComparison.preview), or null to close it; current: the user's level now */
  function showPreview(preview, current) {
    const box = $("compare-preview");
    box.hidden = !preview;
    if (!preview) return;
    $("compare-preview-title").textContent = `Level ${preview.maxRiskLevel} · ${preview.name}`;
    if (preview.isCurrent) {
      $("compare-preview-summary").textContent = "This is the level your plan uses now.";
      $("compare-preview-list").replaceChildren();
    } else {
      const total = preview.rows.length;
      const same = preview.realisticAfter === preview.realisticBefore;
      $("compare-preview-summary").textContent = `Compared with your level ${current}: ${preview.realisticAfter} of ${goalsWord(total)} realistic`
        + (same ? ", the same as now." : ` instead of ${preview.realisticBefore}.`);
      D.views.odds.showChanges($("compare-preview-list"), preview.rows);
    }
    const confirm = $("compare-confirm");
    confirm.hidden = preview.isCurrent;
    confirm.textContent = `Use level ${preview.maxRiskLevel}`;
    confirm.dataset.level = String(preview.maxRiskLevel);
  }

  const showError = (message) => { $("compare-error").textContent = message; };

  function showStatus(message, isError = false) {
    const status = $("compare-status");
    status.textContent = message;
    status.classList.toggle("is-error", isError);
  }

  /* hides everything (no plan, or Start over) */
  function clear() {
    showSection(false);
    showPreview(null);
    showError("");
    showStatus("");
    $("compare-head").replaceChildren();
    $("compare-body").replaceChildren();
    $("compare-foot").replaceChildren();
  }

  /* handler(level) when a level's button is pressed */
  function onPreview(handler) {
    $("compare-head").addEventListener("click", (event) => {
      const button = event.target.closest(".levels__level");
      if (button) handler(Number(button.dataset.level));
    });
  }
  const onConfirm = (handler) => $("compare-confirm").addEventListener("click", () => handler(Number($("compare-confirm").dataset.level)));
  const onCancel = (handler) => $("compare-cancel").addEventListener("click", () => handler());

  /* puts the focus back on a level's button, e.g. after Cancel */
  function focusLevel(level) {
    const button = $("compare-head").querySelector(`.levels__level[data-level="${level}"]`);
    if (button) button.focus();
  }

  D.views = D.views || {};
  D.views.riskCompare = {
    showWorking, showComparison, showPreview, showError, showStatus, clear,
    onPreview, onConfirm, onCancel, focusLevel,
  };
})(window.Dreamimin);
