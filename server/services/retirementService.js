/* ============================================================
   RetirementService: the user's retirement withdrawal choices,
   between the routes (HTTP) and the repository (SQL).
   RetirementPlan (src/retirementPlan.js) checks the values, the
   same rules the page uses (SPECIFICATIONS.md, items 12 and 15).
   The chance itself is worked out on the page, which also has
   the profile's net worth and monthly saving.
   ============================================================ */

const RetirementPlan = require("../../src/retirementPlan");
const ServiceError = require("./serviceError");

/* what GET gives before the first save: nothing chosen yet, Balanced */
const NOTHING_SAVED = Object.freeze({
  currentAge: null, retirementAge: null, lastsToAge: null, yearlyWithdrawal: null, riskLevel: RetirementPlan.DEFAULT_RISK_LEVEL,
});

class RetirementService {
  /* profileId: the user whose plan this is (one profile until sign-in exists) */
  constructor(retirementRepository, { profileId }) {
    this.retirements = retirementRepository;
    this.profileId = profileId;
  }

  /* the saved choices, or NOTHING_SAVED before the first PUT */
  getRetirement() {
    return this.retirements.find(this.profileId) || { ...NOTHING_SAVED };
  }

  /* The three ages and the yearly withdrawal are required; riskLevel is optional and keeps its saved
     value (3 at first) when it's left out. Other fields are ignored. A 400 with a message per invalid
     field otherwise, and nothing changes. */
  saveRetirement(input) {
    const body = input && typeof input === "object" && !Array.isArray(input) ? input : {};
    const fields = {
      currentAge: body.currentAge,
      retirementAge: body.retirementAge,
      lastsToAge: body.lastsToAge,
      yearlyWithdrawal: body.yearlyWithdrawal,
      riskLevel: body.riskLevel === undefined ? this.getRetirement().riskLevel : body.riskLevel,
    };
    const errors = RetirementPlan.validateChoices(fields);
    if (Object.keys(errors).length) throw ServiceError.invalid(errors);
    return this.retirements.save(this.profileId, fields);
  }

  /* Start over: GET gives NOTHING_SAVED again */
  clearRetirement() {
    this.retirements.remove(this.profileId);
  }
}

module.exports = RetirementService;
