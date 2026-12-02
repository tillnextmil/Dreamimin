# Usability Tests

Two usability tests on the working app, done in pairs. Every member interviews
at least once, and nobody leads more than one test.

| Test | Lead | Note-taker | Participant | Date |
|---|---|---|---|---|
| 1 | Jess | Autiana | John Stegeman | 11/29/2026 |
| 2 | Aiyan | Autiana | Y.B. | 11/30/2026 |

## In this folder

| Document | What it is |
|---|---|
| [interview-questions.md](interview-questions.md) | The interview script: intro, questions about how the participant plans today, tasks, and wrap-up |
| [consent-form.md](consent-form.md) | The consent form. Print it (or copy it into a doc); the participant and both interviewers sign it before the test |
| [notes-template.md](notes-template.md) | What each interviewer fills in on the day |
| [test-1/](test-1/), [test-2/](test-2/) | For each test: who signed the consent form (`consent.md`; the signed copy stays private because this repository is public) and each interviewer's notes (`notes-<name>.md`) |
| [processed-notes.md](processed-notes.md) | Both tests' notes combined: what happened in each task, and the problems we saw, most serious first |
| [summary.md](summary.md) | One paragraph per test: what we learned, with examples, and whether it changes the app and why or why not |

## Checklist for each test

1. Before: print the consent form and open the app on the latest `main`
   (`npm start`), with the database emptied (Start over).
2. Start: go through the consent form and get all three signatures. Ask
   before recording.
3. During: the lead reads the script; the note-taker fills in the notes
   template. Don't help unless the participant is stuck for about two minutes.
4. Same day: each interviewer finishes their own notes and adds them to
   `test-<number>/`, with the scanned consent form.
5. After both tests: write `processed-notes.md` and `summary.md`, and add any
   change it leads to as an issue or pull request.
