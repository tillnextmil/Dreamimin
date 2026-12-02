# Usability Tests: Processed Notes

Both tests' notes combined: what happened in each task, then the problems we
saw, most serious first, and what we did about each one. The raw notes are in
[test-1/](test-1/) and `test-2/` (once test 2 is added).

## Test 1

John Stegeman, 11/29/2026, on a Discord call. Jessica Chang led and Autiana Wallace took
notes ([notes-autiana.md](test-1/notes-autiana.md)). Build tested: `main` at
`45096d9`. Not recorded.

### Who they are and how they plan today

They are saving for retirement, an engagement ring, a house and student loans,
and they track all of it in an Excel spreadsheet. They choose between goals by
importance and timing. When asked how they know they'll have enough, they
pointed to their amortization schedule but said "I'm not really sure." So they
are the kind of user we built Dreamimin for: several goals at once and no
clear way to tell whether each one will work out.

### Tasks

| Task | Result | What happened |
|---|---|---|
| Enter their money | Finished, 1 min | Easy, except they didn't know where savings went and put it in net worth |
| Record a dinner | Finished, 30 s | Read the "Record spending" button as the noun at first |
| Add both goals | Finished, 1 min | Set the trip's priority backwards (expected 1 to be highest), then went back and fixed it |
| Find the chance of each goal | Finished, 15 s | Found it right away; "now I can make a more informed decision about how much I need to save per month" |
| Update the trip | Finished, 1 min | Saw a value they didn't choose after scrolling up ("WHAT, I DIDN'T CHOOSE THAT"), then fixed it |
| Try saving $200 more | Finished, 1 min | Had to ask "Where?" first; the chance stayed at 100% and they wanted to know how much sooner they'd get there |
| Choose a risk level | Finished, 30 s | Looked around before finding it at the top of step 3 |
| Remove the trip | Finished, 15 s | Delete, confirm, done |

Tasks 8 (extra money) and 9 (search and sort) weren't in the script version we
used, so they weren't run. Every task that was run got finished without help.

### Problems, most serious first

Severity: **3** stopped the task, **2** slowed them down or confused them,
**1** small or cosmetic. Nothing stopped a task.

| # | Where | Problem | Severity | What we did |
|---|---|---|---|---|
| 1 | Step 2, goal form | "Priority 1 to 5" read backwards: they expected 1 to be the highest | 2 | **Changed** (`56710bc`): the field is now "Importance", with the choices in words, Highest to Lowest |
| 2 | Step 3, risk level | The risk choice was easy to miss at the top of step 3 | 2 | **Changed** (`478f19d`, `56710bc`): you now choose your risk right in the "Choose your risk" table that compares the five levels |
| 3 | Step 3, what-if slider | Had to look for it, and once a goal hits 100% it doesn't say how much sooner you'd get there | 2 | **Not changed**: the team decided it isn't core to the app |
| 4 | Step 2, editing a goal | After scrolling up, the form showed an amount they hadn't chosen | 2 | **Not fixed**: we haven't found the cause yet, so it's a known issue |
| 5 | Step 1, savings | No obvious field for savings, so they guessed net worth | 2 | **Changed** (`478f19d`): the (?) next to Net worth now says it covers savings and investments, which confirms where savings go |
| 6 | Step 1, spending | Read "Record spending" as the noun | 1 | **Changed** (`478f19d`): the buttons now say "Add spending" and "Add income or loss" |
| 7 | Whole app | No way to export the plan | 1 | **Not changed**: the team decided it isn't core to the app |

## Test 2

[Autiana adds test 2 here.]
