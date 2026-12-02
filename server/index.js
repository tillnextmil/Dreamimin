/* ============================================================
   Starts the server (`npm start`): opens the database file and
   serves the page and the API at http://localhost:3000.
   PORT and DB_FILE can be set to change either. Set
   ANTHROPIC_API_KEY (in .env, which git ignores) to turn on the
   "Explain my plan" button; the app runs without it.
   ============================================================ */

const path = require("node:path");
const { openDatabase } = require("./db");
const { createApp } = require("./app");
const { createClaudeClient } = require("./ai/claudeClient");

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, "..", "data", "dreamimin.db");

const db = openDatabase(DB_FILE);
const ai = createClaudeClient();
createApp({ db, ai }).listen(PORT, () => {
  console.log(`Dreamimin is running at http://localhost:${PORT} (data in ${DB_FILE})`);
  console.log(ai ? "AI explanations are on." : "AI explanations are off (no ANTHROPIC_API_KEY).");
});
