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

  /* The (?) buttons next to a heading or field (class "info", aria-controls naming its box). A
     click, Enter or Space opens the longer explanation in a small box and keeps it open; a second
     click, Escape or a click anywhere else closes it. With a mouse, pointing at the heading or the
     button shows it too (styles.css). The text stays in the page while closed, so a field whose
     aria-describedby names it still reads it. */
  function wireInfoTips(root = document) {
    const buttons = [...root.querySelectorAll("button.info")];
    const boxOf = (button) => document.getElementById(button.getAttribute("aria-controls"));
    const isOpen = (button) => button.getAttribute("aria-expanded") === "true";
    function setOpen(button, open) {
      button.setAttribute("aria-expanded", String(open));
      boxOf(button).classList.toggle("is-open", open);
    }
    for (const button of buttons) {
      button.addEventListener("click", () => {
        const open = !isOpen(button);
        for (const other of buttons) if (other !== button && isOpen(other)) setOpen(other, false);
        setOpen(button, open);
      });
    }
    document.addEventListener("keydown", (event) => {
      const open = buttons.find(isOpen);
      if (event.key !== "Escape" || !open) return;
      setOpen(open, false);
      open.focus();
    });
    document.addEventListener("click", (event) => {
      if (event.target.closest("button.info, .info__box")) return;
      for (const button of buttons) if (isOpen(button)) setOpen(button, false);
    });
  }

  D.views = D.views || {};
  D.views.fields = { showFieldError, confirm, wireInfoTips };
})(window.Dreamimin);
