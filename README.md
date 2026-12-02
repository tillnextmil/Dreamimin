# Dreamimin

A goals-based financial planner. Enter your financial picture and your
savings goals to see how much each goal needs every month, whether you are
on track, your chance of reaching a goal if you invest, and whether it is
realistic.

Try it online at <https://dreamimin.onrender.com>. The first visit after a
quiet spell takes about a minute, and everyone who opens it shares the same
data (see [Publish it online](#publish-it-online)).

## Run the app

```bash
npm install
npm start
```

1. Install [Node.js 22 LTS](https://nodejs.org/), version 22.13 or newer.
   It comes with `npm` and the `node:sqlite` database the server uses.
2. Run the two commands above in the repository folder.
3. Open <http://localhost:3000>.
4. Enter your monthly income and spending in step 1, add your goals in
   step 2, see your chance of reaching each goal in step 3, and see
   whether your money lasts through retirement in step 4.

Stop the server with `Ctrl+C`.

### Change the port or the database file

```bash
PORT=4000 DB_FILE=/tmp/dreamimin.db npm start
```

| Variable | Default | Sets |
|---|---|---|
| `PORT` | `3000` | The port the page and the API are served on |
| `DB_FILE` | `data/dreamimin.db` | The SQLite file the server saves to (not committed) |
| `ANTHROPIC_API_KEY` | not set | Turns on "Explain my plan" in step 3 (see below) |

### Turn on "Explain my plan" (optional)

Step 3 can ask Claude to explain a plan in plain words. It needs an
Anthropic API key, which stays on the server: never put it in the page's
code, and never commit it.

1. Create a key at [console.anthropic.com](https://console.anthropic.com)
   and set a monthly spend limit there.
2. In the project folder, create a file named `.env` (git ignores it)
   with one line: `ANTHROPIC_API_KEY=your-key`
3. Check git won't commit it: `git check-ignore .env` should print `.env`.
4. `npm start` reads `.env` and prints "AI explanations are on."

Without a key everything else works, and the button says it isn't set up.

The API routes are under `/api` and are listed in
[SPECIFICATIONS.md](SPECIFICATIONS.md), item 12.

## Publish it online

`render.yaml` publishes the app on [Render](https://render.com) as one web
service, the page and the API together:

1. Sign in to Render with the GitHub account that can see this repository.
2. Choose New > Blueprint, pick this repository and Apply.
3. Render builds `main` with `npm ci --omit=dev`, starts it with
   `npm start`, and gives the app a public `https://….onrender.com`
   address. Every merge to `main` deploys again.
4. Optional: to turn on "Explain my plan", open the service's Environment
   page on Render and set `ANTHROPIC_API_KEY` there. Never put the key in
   `render.yaml`.

Our copy is live at <https://dreamimin.onrender.com>.

The free plan has no lasting disk, so the online copy keeps its data in
`/tmp`: it starts empty again after a redeploy or when the service wakes
up after 15 idle minutes (the first visit after that takes about a
minute). There is also only one profile until sign-in exists, so everyone
who opens the address shares the same data. For data that lasts, run the
app locally as above.

## Run the tests

```bash
npm install
npm test
```

CI runs the same `npm test` on every push and pull request, so a local
pass means a CI pass.

### End-to-end and accessibility tests

```bash
npx playwright install chromium   # once, to download the test browser
npm run test:e2e
```

[Playwright](https://playwright.dev/) runs the main flows in a real
browser against the real server: entering money and spending and finding
it again after a reload, adding, editing and deleting a goal, seeing the
chance of each goal, and Start over (`e2e/flows.spec.js`). The
accessibility tests (`e2e/accessibility.spec.js`) check every step with
[axe](https://github.com/dequelabs/axe-core) for WCAG 2.1 A and AA
problems (labels, contrast, names), on a desktop and a phone screen, and
use the step bar, the goal form and the delete dialog with the keyboard
alone. The tests start their own server on port 3200 with a new database
file, so they never touch `data/`. CI runs them as the `e2e` job on every
push and pull request; when one fails, its report and a trace are saved
as the run's `playwright-report` artifact.

## Project layout

```
index.html, styles.css   the page's markup and styles (served by npm start)
client/     the page's code: views, controllers and the API client
server/     the Express server: API routes, services, repositories, SQLite schema,
            and ai/, the only code that calls Claude and reads the API key
src/        domain classes and the goal planner, used by the page and the server; unit tested
tests/      unit and API tests; every tests/*.test.js file runs automatically
data/       the database npm start creates (not committed)
mvp/        standalone goal-probability page; uses the classes in src/
docs/       the project documents (see docs/README.md): proposal and interviews, diagrams, usability test
prototype/  early prototype with the planning engine; brought in for M2
.github/    CI configuration
```

The server is split into layers. Each layer only calls the one below it,
so each can be tested on its own:

| Layer | Where | Does |
|---|---|---|
| Routes | `server/routes/` | HTTP in and out: reads the request, sends JSON and the status code |
| Services | `server/services/` | What the app does: rules, validation with the domain classes, sorting and searching |
| Repositories | `server/repositories/` | The SQL for one table each (a plan's three tables share `planRepository.js`, since a plan is saved in one go); turns rows into plain objects |
| Domain | `src/` | The classes the page uses too, such as FinancialGoal and AvailableFunds |
| Database | `server/db.js`, `server/schema.sql` | Opens SQLite and creates the tables of the ER diagram |

`server/app.js` connects the layers and `server/index.js` starts the
server. The routes are `/api/profile`, `/api/funds`, `/api/expenses`,
`/api/funds-events`, `/api/goals`, `/api/risk-preference`,
`/api/retirement`, `/api/plans` and `/api/plans/:id/explanation`;
SPECIFICATIONS.md, item 12, is the
full contract. To add one, follow `/api/retirement`: a repository, a
service, a router, one line in `server/app.js`, and tests like
`tests/retirementService.test.js` and `tests/retirementApi.test.js`.

The page is split the same way (views and controllers in separate files):

| Layer | Where | Does |
|---|---|---|
| Views | `client/views/` | What's on screen for each step; no rules and no server calls. `timelineChart.js` turns the plan's timeline into the step 3 chart |
| Controllers | `client/controllers/` | User input in; calls the domain classes and the API client, then tells the views what to show |
| API clients | `client/api/` | The only code that talks to the server: `moneyApi.js` for step 1 (profile, funds, spending, income and losses), `goalApi.js` for goals (`MemoryGoalApi` follows the same contract in memory when the page is opened straight from disk), `riskApi.js` for the risk preference, `retirementApi.js` for step 4, `planApi.js` to save each finished plan, and `request.js`, which they all use to send JSON and turn failures into an `ApiError` |
| Domain | `src/` | The same classes the server uses |

`client/app.js` starts the page and keeps the steps in step. The
`SERVER_SAVES_GOALS` switch at its top chooses between the real API and
the in-memory one.


| Class | File | Does |
|---|---|---|
| FinancialProfile | `src/financialProfile.js` | Income, spending and net worth; monthly cash flow and savings rate |
| FinancialGoal | `src/financialGoal.js` | One goal with its priority and smallest acceptable amount; monthly saving required and whether you are on track |
| GoalList | `src/goalList.js` | The rules for the list of goals: at most 20, sorting and searching, and which goals the planner can plan |
| PpoPlanner | `src/ppoPlanner.js` | Works out the chance of reaching one goal, checked against a DP benchmark (used by the `mvp/` page) |
| GoalAnalysisResult | `src/goalAnalysisResult.js` | PpoPlanner's result: chance, benchmark, outcomes, portfolio each year |
| MultiGoalPlanner | `src/multiGoalPlanner.js` | Plans every goal together: which to fund in full, in part or skip, and how to invest, checked against a DP benchmark; compares the five risk levels and what-if changes |
| MultiGoalPlan | `src/multiGoalPlan.js` | That plan's result: each goal's chance and verdict, utility against the benchmark, risk level each year as stages; step 3 shows it |
| GoalProbability | `src/goalProbability.js` | A chance from 0 to 1, its verdict and its percent |
| RiskComparison | `src/riskComparison.js` | Every goal's chance at each of the five risk levels side by side; previews a level against the current one and gives the RiskPreference to save (step 3) |
| InvestmentPortfolio | `src/investmentPortfolio.js` | The five portfolios, low to high risk: expected return and volatility |
| RetirementPlan | `src/retirementPlan.js` | Yearly withdrawals from the retirement age on, and the chance the money lasts to a chosen age; `summary()` is everything step 4 shows, worked out in `src/retirement.worker.js` |
| AvailableFunds | `src/availableFunds.js` | The funds available for the goal, lowered by recorded spending; adds the spending up by category for the step 1 chart (drawn by `client/views/pieChart.js`) |
| Expense | `src/expense.js` | One recorded spending: amount, date, note and category |

## Diagrams

- ER diagram (final project): [docs/er-diagram.png](docs/er-diagram.png).
  To edit it, open [docs/er-diagram.drawio](docs/er-diagram.drawio) at
  [app.diagrams.net](https://app.diagrams.net) with File > Open from >
  Device, then export a new PNG over `docs/er-diagram.png`. The tables
  and the API that fills them are in SPECIFICATIONS.md, item 12.
- CRC diagram (final project): [docs/crc-diagram.png](docs/crc-diagram.png).
  To edit it, open [docs/crc-diagram.drawio](docs/crc-diagram.drawio)
  the same way and export a new PNG over `docs/crc-diagram.png`. Its cards are grouped by MVC layer: views,
  controllers (browser controllers and API routes), model (services,
  repositories, domain classes and the planners) and the database. Cards
  with a dashed border are planned and name their owner. The MVP's
  diagram is on
  [Figma](https://www.figma.com/design/UM2BklAjsoTZjnY2tivwa5/Financial-Planning-App-%E2%80%94-Domain-Model--UML-?node-id=0-1).

Every document the project hands in is listed in
[docs/README.md](docs/README.md). What the app does is in
[REQUIREMENTS.md](REQUIREMENTS.md); exactly how it
behaves is in [SPECIFICATIONS.md](SPECIFICATIONS.md).

## Add a test

Export the class or function from its file in `src/` with
`module.exports` and `require` it from a file in `tests/`, as
`src/financialGoal.js` and `tests/goalMonths.test.js` show. Tests are
written in JavaScript with [Jest](https://jestjs.io/).
