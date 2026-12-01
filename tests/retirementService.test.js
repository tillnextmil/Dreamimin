// Unit tests for the retirement plan's SQL (server/repositories/retirementRepository.js) and rules
// (server/services/retirementService.js): saving the user's choices for retirement withdrawals.
// Author: Aiyan Tong

const { openDatabase, PROFILE_ID } = require("../server/db");
const RetirementRepository = require("../server/repositories/retirementRepository");
const RetirementService = require("../server/services/retirementService");
const ServiceError = require("../server/services/serviceError");

// 35 now, retiring at 65 and taking out $40,000 a year until 95, in the Growth portfolio
const CHOICES = { currentAge: 35, retirementAge: 65, lastsToAge: 95, yearlyWithdrawal: 40000, riskLevel: 4 };
const NOTHING = { currentAge: null, retirementAge: null, lastsToAge: null, yearlyWithdrawal: null, riskLevel: 3 };

let db, retirements, service;
beforeEach(() => {
  db = openDatabase(":memory:");
  retirements = new RetirementRepository(db);
  service = new RetirementService(retirements, { profileId: PROFILE_ID });
});

afterEach(() => {
  db.close();
});

// the ServiceError a call throws, so tests can check its status and body
function errorFrom(call) {
  try {
    call();
  } catch (error) {
    if (error instanceof ServiceError) return error;
    throw error;
  }
  throw new Error("expected a ServiceError");
}

// edge case: before anything is saved there is no row, and the service gives empty choices at Balanced
test("starts with nothing chosen, at risk level 3", () => {
  expect(retirements.find(PROFILE_ID)).toBeNull();
  expect(service.getRetirement()).toEqual(NOTHING);
});

// normal case: the choices are saved in the table's columns and read back in the API's shape
test("saves the choices and reads them back", () => {
  expect(service.saveRetirement(CHOICES)).toEqual(CHOICES);
  expect(db.prepare("SELECT current_age, retirement_age, lasts_to_age, yearly_withdrawal, risk_level FROM retirement_plan").get())
    .toEqual({ current_age: 35, retirement_age: 65, lasts_to_age: 95, yearly_withdrawal: 40000, risk_level: 4 });
  expect(service.getRetirement()).toEqual(CHOICES);
});

// normal case: saving again changes the same row instead of adding another
test("saving again updates the one row", () => {
  service.saveRetirement(CHOICES);
  service.saveRetirement({ ...CHOICES, retirementAge: 60, yearlyWithdrawal: 35000.5 });
  expect(db.prepare("SELECT COUNT(*) AS n FROM retirement_plan").get().n).toBe(1);
  expect(service.getRetirement()).toMatchObject({ retirementAge: 60, yearlyWithdrawal: 35000.5 });
});

// edge case: leaving out the risk level keeps the saved one (3 at first); unknown fields are ignored
test("keeps the saved risk level when it's left out", () => {
  const { riskLevel, ...withoutLevel } = CHOICES;
  expect(service.saveRetirement({ ...withoutLevel, color: "red" }).riskLevel).toBe(3);
  service.saveRetirement({ ...CHOICES, riskLevel: 5 });
  expect(service.saveRetirement(withoutLevel).riskLevel).toBe(5);
});

// edge case: retiring this year (retirement age = current age) is allowed
test("allows retiring at the current age", () => {
  expect(service.saveRetirement({ ...CHOICES, currentAge: 65 })).toMatchObject({ currentAge: 65, retirementAge: 65 });
});

// wrong case: invalid choices are a 400 with a message per field, and nothing changes
test("rejects invalid choices and keeps what was saved", () => {
  service.saveRetirement(CHOICES);
  const error = errorFrom(() => service.saveRetirement({ currentAge: 70, retirementAge: 65, lastsToAge: 65, yearlyWithdrawal: 0, riskLevel: 6 }));
  expect(error.status).toBe(400);
  expect(error.body).toEqual({
    errors: {
      retirementAge: "Retirement age can't be before the current age.",
      lastsToAge: "The money must last to an age after the retirement age.",
      yearlyWithdrawal: "Yearly withdrawal must be more than $0.",
      riskLevel: "Choose a risk level from 1 to 5.",
    },
  });
  expect(service.getRetirement()).toEqual(CHOICES);
});

// wrong case: ages outside 18 to 120, or that aren't whole numbers, are rejected
test.each([17, 121, 30.5, "35", null])("rejects a current age of %p", (currentAge) => {
  expect(errorFrom(() => service.saveRetirement({ ...CHOICES, currentAge })).body.errors)
    .toEqual({ currentAge: "Age must be a whole number from 18 to 120." });
});

// wrong case: a body that isn't an object counts as empty, so every required field is missing
test.each([undefined, "x", []])("rejects %p as an empty body", (body) => {
  expect(Object.keys(errorFrom(() => service.saveRetirement(body)).body.errors))
    .toEqual(["currentAge", "retirementAge", "lastsToAge", "yearlyWithdrawal"]);
});

// normal case: clearing removes the row (Start over), and clearing again is fine
test("clearRetirement removes the saved choices", () => {
  service.saveRetirement(CHOICES);
  service.clearRetirement();
  expect(service.getRetirement()).toEqual(NOTHING);
  expect(() => service.clearRetirement()).not.toThrow();
});

// wrong case: the table's checks stop bad ages or amounts even if the service is skipped
test("the table rejects bad values", () => {
  expect(() => retirements.save(PROFILE_ID, { ...CHOICES, currentAge: 10 })).toThrow();
  expect(() => retirements.save(PROFILE_ID, { ...CHOICES, retirementAge: 30 })).toThrow();
  expect(() => retirements.save(PROFILE_ID, { ...CHOICES, lastsToAge: 65 })).toThrow();
  expect(() => retirements.save(PROFILE_ID, { ...CHOICES, yearlyWithdrawal: -1 })).toThrow();
  expect(() => retirements.save(PROFILE_ID, { ...CHOICES, riskLevel: 0 })).toThrow();
  expect(retirements.find(PROFILE_ID)).toBeNull();
});
