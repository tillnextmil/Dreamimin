// Unit tests for the page's retirement API client (client/api/retirementApi.js): HttpRetirementApi
// sends the contract's requests for /api/retirement (SPECIFICATIONS.md, item 12) and turns errors into ApiErrors.
// Author: Aiyan Tong

const { HttpRetirementApi } = require("../client/api/retirementApi");
const { ApiError } = require("../client/api/request");

const CHOICES = { currentAge: 35, retirementAge: 65, lastsToAge: 95, yearlyWithdrawal: 40000, riskLevel: 3 };

function fakeFetch(status = 200, body = {}) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, method: options.method, body: options.body ? JSON.parse(options.body) : undefined });
    return { status, ok: status >= 200 && status < 300, json: async () => body };
  };
  return { fetch, calls };
}

// normal case: GET, PUT and DELETE /api/retirement, sending only the contract's fields
test("gets, saves and clears the retirement choices", async () => {
  const { fetch, calls } = fakeFetch(200, CHOICES);
  const api = new HttpRetirementApi({ fetch });
  expect(await api.get()).toEqual(CHOICES);
  await api.save({ ...CHOICES, netWorth: 12000, extra: "ignored" });
  await api.clear();
  expect(calls).toEqual([
    { url: "/api/retirement", method: "GET", body: undefined },
    { url: "/api/retirement", method: "PUT", body: CHOICES },
    { url: "/api/retirement", method: "DELETE", body: undefined },
  ]);
});

// edge case: DELETE answers 204, which has no body
test("a 204 resolves to null", async () => {
  const { fetch } = fakeFetch(204);
  expect(await new HttpRetirementApi({ fetch }).clear()).toBeNull();
});

// wrong case: a 400 becomes an ApiError with the message per field
test("a 400 becomes an ApiError", async () => {
  const errors = { lastsToAge: "The money must last to an age after the retirement age." };
  const { fetch } = fakeFetch(400, { errors });
  const error = await new HttpRetirementApi({ fetch }).save(CHOICES).catch((e) => e);
  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(400);
  expect(error.errors).toEqual(errors);
  expect(error.message).toBe(errors.lastsToAge);
});

// wrong case: a server that can't be reached is status 0 with a message the page can show
test("a server that can't be reached becomes status 0", async () => {
  const fetch = async () => { throw new TypeError("Failed to fetch"); };
  const error = await new HttpRetirementApi({ fetch }).get().catch((e) => e);
  expect(error.status).toBe(0);
  expect(error.message).toMatch(/Couldn't reach the server/);
});
