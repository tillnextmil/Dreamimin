/* ============================================================
   A goal's target date as a calendar event, for step 2's goal
   check: a Google Calendar link that opens a new event already
   filled in, and an iCalendar (.ics) file for Apple Calendar,
   Outlook and the rest, with a reminder a month before. Both
   are all-day events on the target date. Nothing is sent
   anywhere until the user opens the link or the file, and no
   account or key is needed.

   googleUrl() and ics() only turn goals into text, so they run
   in the tests too.
   ============================================================ */

(function (global) {
  "use strict";

  const format = (global.Dreamimin && global.Dreamimin.format) || require("../format");

  const GOOGLE = "https://calendar.google.com/calendar/render";
  const REMINDER = "-P30D";   // a month before the target date
  const MAX_OCTETS = 75;      // an .ics line's length limit (RFC 5545)

  /* "2027-09-01" -> "20270901", and the day after it, for an all-day event (its end is exclusive) */
  function days(targetDate) {
    const [y, m, d] = targetDate.split("-").map(Number);
    const ymd = (date) => date.toISOString().slice(0, 10).replaceAll("-", "");
    return { start: ymd(new Date(Date.UTC(y, m - 1, d))), end: ymd(new Date(Date.UTC(y, m - 1, d + 1))) };
  }

  /* goal: { name, targetAmount, targetDate ("YYYY-MM-DD"), priority (1 to 5), minAcceptableAmount } */
  const title = (goal) => `${goal.name}: ${format.money(goal.targetAmount)} goal`;

  function details(goal) {
    const [y, m, d] = goal.targetDate.split("-").map(Number);
    const by = format.longDate(new Date(y, m - 1, d));
    let text = `Your Dreamimin goal: ${format.money(goal.targetAmount)} by ${by} (${format.importance(goal.priority).toLowerCase()} importance).`;
    if (goal.minAcceptableAmount > 0) text += ` You'd accept ${format.money(goal.minAcceptableAmount)}.`;
    return text;
  }

  /* a link that opens Google Calendar with a new all-day event for the goal, ready to save */
  function googleUrl(goal) {
    const { start, end } = days(goal.targetDate);
    const params = new URLSearchParams({ action: "TEMPLATE", text: title(goal), dates: `${start}/${end}`, details: details(goal) });
    return `${GOOGLE}?${params}`;
  }

  /* text for an .ics value: backslashes, semicolons, commas and line breaks are escaped */
  const escapeText = (text) => String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

  /* Splits a line longer than 75 octets (UTF-8 bytes) into several, each going on after a space,
     without cutting a character in two. */
  function fold(line) {
    const bytes = (ch) => new TextEncoder().encode(ch).length;
    const out = [];
    let current = "", size = 0;
    for (const ch of line) {
      const n = bytes(ch);
      if (size + n > MAX_OCTETS) {
        out.push(current);
        current = " ";
        size = 1;
      }
      current += ch;
      size += n;
    }
    out.push(current);
    return out;
  }

  /* "20261130T221500Z": a moment in UTC, as DTSTAMP wants it */
  const stamp = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

  /* An .ics calendar with one all-day event per goal, each with a reminder a month before.
     goals are saved goals (with their id, so the same goal keeps the same UID); now dates the file. */
  function ics(goals, now = new Date()) {
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Dreamimin//Goals//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
    for (const goal of goals) {
      const { start, end } = days(goal.targetDate);
      lines.push(
        "BEGIN:VEVENT",
        `UID:goal-${goal.id}@dreamimin`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART;VALUE=DATE:${start}`,
        `DTEND;VALUE=DATE:${end}`,
        `SUMMARY:${escapeText(title(goal))}`,
        `DESCRIPTION:${escapeText(details(goal))}`,
        "TRANSP:TRANSPARENT",
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:${REMINDER}`,
        `DESCRIPTION:${escapeText(`${goal.name} is due in a month`)}`,
        "END:VALARM",
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR");
    return lines.flatMap(fold).join("\r\n") + "\r\n";
  }

  /* the .ics as a link the browser downloads (href), and a file name made from the goal's name */
  const icsHref = (goals, now) => "data:text/calendar;charset=utf-8," + encodeURIComponent(ics(goals, now));
  function fileName(name) {
    const slug = String(name).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    return `${slug || "goal"}.ics`;
  }

  const GoalCalendar = { googleUrl, ics, icsHref, fileName };
  if (typeof module !== "undefined" && module.exports) module.exports = GoalCalendar;
  else (global.Dreamimin = global.Dreamimin || {}).GoalCalendar = GoalCalendar;
})(typeof window !== "undefined" ? window : globalThis);
