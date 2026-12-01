/* ============================================================
   Field and dialog views shared by the steps: an error message
   under a form field, a confirm dialog that answers with a
   promise, and the (?) buttons that open a longer explanation.
   Display only; the controllers decide what to show.
   ============================================================ */

(function (D) {
  "use strict";

  /* shows `message` under the field named `name` (or clears it with "") and marks the input */
  function showFieldError(form, name, message) {
    const error = document.getElementById(name + "-error");
    if (error) error.textContent = message;
    const input = form.elements[name];
    input.setAttribute("aria-invalid", message ? "true" : "false");
    input.closest(".field").classList.toggle("has-error", Boolean(message));
  }

  /* Opens a <dialog> whose buttons close it with value "confirm" or "cancel". Resolves to true
     only for "confirm"; Escape and a click on the dim area outside the box resolve to false.
     It answers as soon as the dialog closes (its open attribute goes), not on the "close" event:
     browsers send that event with the next painted frame, so in a tab that isn't painting a late
     event could answer for the wrong opening. */
  function confirm(dialog) {
    if (!dialog.dataset.ready) {
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();   // the dim area outside the box
      });
      dialog.dataset.ready = "true";
    }
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
      const watch = new MutationObserver(() => {
        if (dialog.open) return;
        watch.disconnect();
        resolve(dialog.returnValue === "confirm");
      });
      watch.observe(dialog, { attributes: true, attributeFilter: ["open"] });
    });
  }

  /* The (?) buttons next to a heading or field (class "info", aria-controls naming its box). The
     box floats above and to the right of its (?). Pointing at the (?) with a mouse shows it, and it
     stays while the pointer moves onto the box; a click, Enter or Space keeps it open until a
     second click, Escape or a click anywhere else. Touch screens use the tap. The box is a popover
     (drawn above everything, wherever the (?) is), with a plain fixed box where popovers aren't
     supported. Its text stays in the page while closed, so a field whose aria-describedby names it
     still reads it. */
  function wireInfoTips(root = document) {
    const buttons = [...root.querySelectorAll("button.info")];
    const boxOf = (button) => document.getElementById(button.getAttribute("aria-controls"));
    const usePopover = "showPopover" in HTMLElement.prototype;
    const GRACE_MS = 150;   // time to move the pointer from the (?) onto its box
    let pinned = null;      // the (?) whose box a click or key opened
    let peeking = null;     // the (?) the mouse is on (or on its box)
    let leaveTimer = null;
    if (usePopover) for (const button of buttons) boxOf(button).setAttribute("popover", "manual");

    /* Above and to the right of the (?), or to its left when there's no room on the right. When the
       step bar or the top of the window leaves too little room above, the box moves down only as
       far as it must and stays beside the (?), so it still opens upward and the (?) stays in view;
       only on a screen too narrow to keep it beside the (?) does it go under it. */
    function place(button, box) {
      const gap = 4, edge = 8;
      const at = button.getBoundingClientRect();
      const width = box.offsetWidth, height = box.offsetHeight;
      const bar = document.querySelector(".steps");
      const highest = bar ? bar.getBoundingClientRect().bottom + edge : edge;
      let x = at.right + gap;
      if (x + width > innerWidth - edge) x = at.left - gap - width;
      x = Math.max(edge, Math.min(x, innerWidth - edge - width));
      const coversButton = x < at.right && x + width > at.left;
      let y = at.top - gap - height;
      if (y < highest) y = coversButton || highest + height > innerHeight - edge ? at.bottom + gap : highest;
      box.style.left = `${Math.round(x)}px`;
      box.style.top = `${Math.round(y)}px`;
    }

    function render(button) {
      if (!button) return;
      const box = boxOf(button);
      // a (?) in a step that isn't showing has nothing to point at
      const show = (button === pinned || button === peeking) && button.getClientRects().length > 0;
      if (usePopover) {
        if (show && !box.matches(":popover-open")) box.showPopover();
        if (!show && box.matches(":popover-open")) box.hidePopover();
      } else {
        box.classList.toggle("is-open", show);
      }
      if (show) place(button, box);
    }
    function pin(button) {
      const before = pinned;
      pinned = button;
      for (const b of buttons) b.setAttribute("aria-expanded", String(b === pinned));
      render(before);
      render(pinned);
    }
    function peek(button) {
      clearTimeout(leaveTimer);
      if (button === peeking) return;
      const before = peeking;
      peeking = button;
      render(before);
      render(peeking);
    }
    function leaveSoon() {
      clearTimeout(leaveTimer);
      leaveTimer = setTimeout(() => peek(null), GRACE_MS);
    }

    for (const button of buttons) {
      const box = boxOf(button);
      button.addEventListener("click", () => pin(pinned === button ? null : button));
      button.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") peek(button); });
      button.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse") leaveSoon(); });
      box.addEventListener("pointerenter", () => { if (peeking === button) clearTimeout(leaveTimer); });
      box.addEventListener("pointerleave", (event) => { if (event.pointerType === "mouse" && peeking === button) leaveSoon(); });
    }

    // Escape closes whatever is showing (WCAG 1.4.13); the focus goes back to a pinned box's (?)
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || (!pinned && !peeking)) return;
      const back = pinned;
      pin(null);
      peek(null);
      if (back) back.focus();
    });
    // a click anywhere but a (?) or its box closes the pinned one
    document.addEventListener("click", (event) => {
      if (pinned && !event.target.closest("button.info, .info__box")) pin(null);
    });
    // a box follows its (?) when the page scrolls or resizes, and closes when the step changes
    const follow = () => { render(pinned); if (peeking !== pinned) render(peeking); };
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    window.addEventListener("hashchange", () => { pin(null); peek(null); });
  }

  D.views = D.views || {};
  D.views.fields = { showFieldError, confirm, wireInfoTips };
})(window.Dreamimin);
