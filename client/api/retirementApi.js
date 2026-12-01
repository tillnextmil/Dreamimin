/* ============================================================
   Retirement API client: the only part of the page that talks
   to the server about retirement withdrawals: the three ages,
   the yearly withdrawal and the risk level (SPECIFICATIONS.md,
   item 12). The retirement controller calls it; views never do.
   Returns promises and throws an ApiError for any failed
   request. When the page is opened straight from disk there is
   no server, so the choices stay in memory.
   ============================================================ */

(function (global) {
  "use strict";

  const { sendJson } = (global.Dreamimin && global.Dreamimin.ApiRequest) || require("./request");

  class HttpRetirementApi {
    /* fetch is passed in so tests can replace it; base is where the API lives */
    constructor({ fetch = (...args) => global.fetch(...args), base = "/api" } = {}) {
      this.fetch = fetch;
      this.base = base;
    }

    /* { currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }; all but riskLevel are null
       until the first save */
    get() { return sendJson(this.fetch, this.base + "/retirement", "GET"); }
    save({ currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }) {
      return sendJson(this.fetch, this.base + "/retirement", "PUT", { currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel });
    }
    clear() { return sendJson(this.fetch, this.base + "/retirement", "DELETE"); }
  }

  const RetirementApi = { HttpRetirementApi };
  if (typeof module !== "undefined" && module.exports) module.exports = RetirementApi;
  else (global.Dreamimin = global.Dreamimin || {}).RetirementApi = RetirementApi;
})(typeof window !== "undefined" ? window : globalThis);
