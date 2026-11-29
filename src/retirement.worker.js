/* ============================================================
   Works out a retirement plan off the page, so typing an age
   doesn't freeze it (the summary plays out 4,000 markets many
   times over to find the most that can be taken out).

   { id, plan } with RetirementPlan's fields posts
   { id, summary } (RetirementPlan.summary), or { id, error }.
   ============================================================ */

"use strict";

importScripts("ppoPlanner.js", "goalProbability.js", "retirementPlan.js");

self.onmessage = (ev) => {
  const { id, plan } = ev.data;
  try {
    self.postMessage({ id, summary: new RetirementPlan(plan).summary() });
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
