// Unit tests for the goal check's calendar export (client/views/goalCalendar.js): the Google
// Calendar link and the .ics file for a goal's target date.
// Author: Aiyan Tong

const GoalCalendar = require("../client/views/goalCalendar");

const TRIP = { id: 7, name: "Japan trip", targetAmount: 3000, targetDate: "2027-09-01", priority: 4, minAcceptableAmount: 0 };
const HOUSE = { id: 8, name: "House down payment", targetAmount: 40000, targetDate: "2030-06-30", priority: 5, minAcceptableAmount: 30000 };
const NOW = new Date(Date.UTC(2026, 10, 30, 22, 15, 0));

/* the .ics text unfolded (a line that goes on after CRLF and a space joins the one before) */
const unfold = (text) => text.replace(/\r\n /g, "");

// normal case: the link opens Google Calendar's new-event page with an all-day event on the target date
test("googleUrl fills in Google Calendar's new event for the goal's date", () => {
  const url = new URL(GoalCalendar.googleUrl(TRIP));
  expect(url.origin + url.pathname).toBe("https://calendar.google.com/calendar/render");
  expect(url.searchParams.get("action")).toBe("TEMPLATE");
  expect(url.searchParams.get("text")).toBe("Japan trip: $3,000 goal");
  expect(url.searchParams.get("dates")).toBe("20270901/20270902");   // all day; the end is the next day
  expect(url.searchParams.get("details")).toBe("Your Dreamimin goal: $3,000 by September 1, 2027 (high importance).");
});

// normal case: the smallest amount the user would accept goes in the details when there is one
test("googleUrl mentions the smallest amount the user would accept", () => {
  const url = new URL(GoalCalendar.googleUrl(HOUSE));
  expect(url.searchParams.get("details")).toContain("You'd accept $30,000.");
});

// edge case: the last day of a month ends on the first of the next one
test("an all-day event on the last day of a month ends on the 1st of the next", () => {
  expect(new URL(GoalCalendar.googleUrl(HOUSE)).searchParams.get("dates")).toBe("20300630/20300701");
  const newYear = { ...TRIP, targetDate: "2027-12-31" };
  expect(new URL(GoalCalendar.googleUrl(newYear)).searchParams.get("dates")).toBe("20271231/20280101");
});

// normal case: an .ics file has one all-day event per goal, with a reminder a month before
test("ics has one all-day event per goal, each with a reminder a month before", () => {
  const text = unfold(GoalCalendar.ics([TRIP, HOUSE], NOW));
  expect(text.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
  expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  expect(text).toContain("UID:goal-7@dreamimin");
  expect(text).toContain("DTSTAMP:20261130T221500Z");
  expect(text).toContain("DTSTART;VALUE=DATE:20270901\r\nDTEND;VALUE=DATE:20270902");
  expect(text).toContain("SUMMARY:House down payment: $40\\,000 goal");
  expect(text.match(/TRIGGER:-P30D/g)).toHaveLength(2);
});

// edge case: commas, semicolons, backslashes and line breaks in a name are escaped, so they can't break the file
test("ics escapes the characters that mean something in an .ics file", () => {
  const odd = { ...TRIP, name: "Trip; Tokyo, Kyoto\\Osaka\nsoon" };
  expect(unfold(GoalCalendar.ics([odd], NOW))).toContain("SUMMARY:Trip\\; Tokyo\\, Kyoto\\\\Osaka\\nsoon: $3\\,000 goal");
});

// edge case: long lines are folded at 75 bytes without splitting a character, also for Chinese names
test("ics folds lines longer than 75 bytes without cutting a character in two", () => {
  const long = { ...TRIP, name: "为啥我".repeat(12) };
  const text = GoalCalendar.ics([long], NOW);
  for (const line of text.split("\r\n")) expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
  expect(unfold(text)).toContain(`SUMMARY:${"为啥我".repeat(12)}: $3\\,000 goal`);
});

// edge case: no goals still gives a valid, empty calendar
test("ics with no goals is an empty calendar", () => {
  const text = GoalCalendar.ics([], NOW);
  expect(text).not.toContain("BEGIN:VEVENT");
  expect(text).toContain("END:VCALENDAR");
});

// normal case: the download link carries the file, and its name comes from the goal's name
test("icsHref is a calendar download, and fileName is made from the goal's name", () => {
  const href = GoalCalendar.icsHref([TRIP], NOW);
  expect(href.startsWith("data:text/calendar;charset=utf-8,")).toBe(true);
  expect(decodeURIComponent(href.split(",").slice(1).join(","))).toContain("SUMMARY:Japan trip");
  expect(GoalCalendar.fileName("Japan trip!")).toBe("japan-trip.ics");
  expect(GoalCalendar.fileName("为啥我")).toBe("goal.ics");
});
