// API tests for GET, PUT and DELETE /api/retirement through every layer (route, service,
// repository, SQLite), checking the status codes and bodies of the contract (SPECIFICATIONS.md, item 12).
// Author: Aiyan Tong

const request = require("supertest");
const { openDatabase } = require("../server/db");
const { createApp } = require("../server/app");

const CHOICES = { currentAge: 35, retirementAge: 65, lastsToAge: 95, yearlyWithdrawal: 40000, riskLevel: 3 };

let db, app;
beforeEach(() => {
  db = openDatabase(":memory:");
  app = createApp({ db });
});

afterEach(() => {
  db.close();
});

// edge case: before the first PUT, every choice is null and the risk level is 3
test("GET /api/retirement before anything is saved", async () => {
  const res = await request(app).get("/api/retirement");
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ currentAge: null, retirementAge: null, lastsToAge: null, yearlyWithdrawal: null, riskLevel: 3 });
});

// normal case: PUT saves the choices and GET reads them back
test("PUT saves the choices and GET reads them back", async () => {
  const saved = await request(app).put("/api/retirement").send(CHOICES);
  expect(saved.status).toBe(200);
  expect(saved.body).toEqual(CHOICES);
  expect((await request(app).get("/api/retirement")).body).toEqual(CHOICES);
});

// wrong case: invalid choices are a 400 with the contract's message, and nothing changes
test("an invalid PUT is a 400 and changes nothing", async () => {
  await request(app).put("/api/retirement").send(CHOICES);
  const res = await request(app).put("/api/retirement").send({ ...CHOICES, lastsToAge: 60 });
  expect(res.status).toBe(400);
  expect(res.body).toEqual({ errors: { lastsToAge: "The money must last to an age after the retirement age." } });
  expect((await request(app).get("/api/retirement")).body).toEqual(CHOICES);
});

// normal case: DELETE removes the saved choices (Start over)
test("DELETE /api/retirement clears the choices", async () => {
  await request(app).put("/api/retirement").send(CHOICES);
  const res = await request(app).delete("/api/retirement");
  expect(res.status).toBe(204);
  expect((await request(app).get("/api/retirement")).body.currentAge).toBeNull();
});

// edge case: deleting the profile deletes its retirement plan too (ON DELETE CASCADE), leaving no orphan row
test("the retirement plan goes with its profile", async () => {
  await request(app).put("/api/retirement").send(CHOICES);
  db.exec("PRAGMA foreign_keys = ON; DELETE FROM profile");
  expect(db.prepare("SELECT COUNT(*) AS n FROM retirement_plan").get().n).toBe(0);
});
