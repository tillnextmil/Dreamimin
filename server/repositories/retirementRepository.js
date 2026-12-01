/* ============================================================
   RetirementRepository: the SQL for the retirement_plan table,
   one row per profile. The only layer that knows the table's
   columns; it hands the service the API's camelCase fields.
   ============================================================ */

class RetirementRepository {
  constructor(db) {
    this.db = db;
  }

  /* { currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }, or null before the first save */
  find(profileId) {
    const row = this.db.prepare(`
      SELECT current_age, retirement_age, lasts_to_age, yearly_withdrawal, risk_level
      FROM retirement_plan WHERE profile_id = ?
    `).get(profileId);
    if (!row) return null;
    return {
      currentAge: row.current_age,
      retirementAge: row.retirement_age,
      lastsToAge: row.lasts_to_age,
      yearlyWithdrawal: row.yearly_withdrawal,
      riskLevel: row.risk_level,
    };
  }

  /* saves the user's choices, adding the row the first time; returns them as find reads them */
  save(profileId, { currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel }) {
    this.db.prepare(`
      INSERT INTO retirement_plan (profile_id, current_age, retirement_age, lasts_to_age, yearly_withdrawal, risk_level)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (profile_id) DO UPDATE SET
        current_age = excluded.current_age, retirement_age = excluded.retirement_age,
        lasts_to_age = excluded.lasts_to_age, yearly_withdrawal = excluded.yearly_withdrawal,
        risk_level = excluded.risk_level
    `).run(profileId, currentAge, retirementAge, lastsToAge, yearlyWithdrawal, riskLevel);
    return this.find(profileId);
  }

  /* removes the profile's retirement plan (Start over) */
  remove(profileId) {
    this.db.prepare("DELETE FROM retirement_plan WHERE profile_id = ?").run(profileId);
  }
}

module.exports = RetirementRepository;
