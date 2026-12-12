# HomeBudgetApp

[![CI](https://github.com/Noymlynekhit/HomeBudgetApp/actions/workflows/ci.yml/badge.svg)](https://github.com/Noymlynekhit/HomeBudgetApp/actions/workflows/ci.yml)

A household budget app that my partner and I use every day. It is built in Hebrew, works as an installable app on a phone, and has an AI advisor that answers questions about our real spending without making up numbers.

**Live app:** https://noymlynekhit.github.io/HomeBudgetApp/

**Try the demo (fake data, nothing is saved):** https://noymlynekhit.github.io/HomeBudgetApp/demo.html

## Screenshots

All screenshots come from the demo, which uses made-up data (no real finances).

| Monthly planning | Period report |
| --- | --- |
| <img src="docs/screenshots/monthly-planning.png" alt="Monthly planning with a live summary" width="360"> | <img src="docs/screenshots/report-summary.png" alt="Period report with comparison to the previous period" width="480"> |

| Spending by category | Trends |
| --- | --- |
| <img src="docs/screenshots/category-breakdown.png" alt="Donut chart of spending by category" width="480"> | <img src="docs/screenshots/trends.png" alt="Income and expenses over the last cycles" width="480"> |

## Why I built it

Most budget apps are either too simple or want to own your data. I wanted something that fits how our household actually works: money is planned per billing cycle (ours starts on the 10th), some expenses repeat every month, and two people need to enter transactions from two phones and see the same picture.

It started as a single HTML page. Over time it grew into a full-stack project with authentication, security rules, a server, and automated tests.

## What it does

- **Billing cycles instead of calendar months.** You choose the day a cycle starts, and every report follows it.
- **Monthly planning.** Set the expected income and a budget per category or sub-category, then see planned vs. actual at a glance. Categories that go over budget are flagged.
- **Recurring transactions.** Rent, subscriptions and salary are created automatically, including backfilling past cycles.
- **Savings goals** with an optional deadline and a suggested monthly deposit.
- **Reports.** Period summaries and a "where did the money go?" view that shows the biggest increases and decreases compared to the previous period.
- **Shared by two people.** Everyone signs in with a verified email, and each transaction shows who entered it.
- **Installable (PWA)**, with dark mode, designed mobile-first.
- **AI advisor.** Ask things like "how much did we spend on food compared to last month?" or "what are the five biggest expenses?". Receipts can be scanned too.

## Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser / installed app (index.html)"]
        UI["UI: Tailwind, Chart.js"]
        Logic["budget-logic.js<br/>pure functions"]
    end

    subgraph Firebase
        Auth["Firebase Auth<br/>verified email"]
        DB[("Firestore<br/>houses + transactions")]
        Fn["Cloud Functions<br/>askAssistant, askGemini, aiHealth"]
        Secret["Secret Manager<br/>Gemini API key"]
    end

    Gemini["Gemini API"]

    UI --> Logic
    UI -- "sign in" --> Auth
    UI -- "read / write<br/>(protected by security rules)" --> DB
    UI -- "ask a question" --> Fn
    Fn -- "check member of house" --> DB
    Fn -- "read transactions" --> DB
    Fn --> Secret
    Fn -- "tool calls" --> Gemini
```

The front end is a static site on GitHub Pages. There is no build step. Everything dynamic goes through Firebase.

## The AI advisor, and why it does not do the math

Language models are good at understanding a question and bad at arithmetic. If you paste a list of transactions into a prompt and ask "how much did we spend on food?", you can get a confident and wrong number.

So the advisor works with **tools** (function calling):

1. The user asks a question.
2. The model decides which tool it needs, for example `get_cycle_summary`, `list_transactions`, `compare_cycles`, `spending_trend` or `savings_goals`.
3. The server runs that tool in plain code on the real data from Firestore and returns the result.
4. The model only turns the result into a clear answer in Hebrew.

The system prompt tells the model never to estimate or compute a number on its own. The tools reuse the same functions the app itself uses for its reports, so the advisor and the screen always agree.

Other details of the server side (`functions/`):

- **Locked down.** A request is only accepted from a signed-in user with a verified email who is a member of the house they ask about. There is also a daily usage limit per user.
- **The API key never reaches the browser.** It lives in Secret Manager.
- **Resilient to model changes.** The server asks Gemini which models are available, tries them in order, remembers retired ones, and retries on overload or timeouts. A health-check function reports what works and what does not.

## Security

- Firestore rules require a signed-in user with a verified email, and access to a house's data only for members of that house.
- A member cannot remove themselves from a house, so a house cannot be locked by accident.
- User-entered text is escaped before it is rendered, and the server does not log the content of financial questions.

## Testing

| What | How | Count |
| --- | --- | --- |
| Billing cycles, recurring logic, budgets, reports, savings plans, demo build | `npm test` | 28 unit tests |
| Server: auth guards, model fallback, tools, assistant loop | `cd functions && node --test test/*.test.js` | 30 tests |
| Full app in a real browser (Playwright, fake Firebase) | `npm run test:e2e` | smoke test of the main flows |
| The demo page in a real browser | `npm run test:e2e:demo` | 8 checks |

The business logic lives in one pure module, `js/budget-logic.js`, with no DOM and no Firebase. This is what makes it easy to test, and the same file is shared with the server (a test makes sure the two copies are identical).

## Continuous integration

Every pull request and every push to `main` runs all of the above on GitHub Actions (`.github/workflows/ci.yml`): unit tests, server tests, and both browser tests. A change cannot silently break the app or leave the demo out of date.

## Tech stack

- **Front end:** HTML, vanilla JavaScript, Tailwind CSS (CDN), Chart.js, installable PWA with a service worker
- **Back end:** Firebase Authentication, Firestore, Cloud Functions v2 (Node 22), Secret Manager
- **AI:** Google Gemini with function calling
- **Hosting:** GitHub Pages for the app, Firebase for the server
- **Testing:** Node's built-in test runner, Playwright, GitHub Actions

## Project layout

```
index.html              page structure (markup only)
styles/app.css          styles, including dark mode
js/budget-logic.js      pure business logic, shared with the server
js/firebase-init.js     Firebase setup (Auth, Firestore, Functions)
js/app/                 the app, one file per area
  core.js               constants, state, helpers
  auth.js               sign-in and houses
  data.js               realtime sync, transactions, rendering
  planning.js           monthly planning
  recurring.js          recurring transactions
  savings.js            savings goals
  period-report.js      period reports
  charts.js             charts
  ai.js                 AI advisor, receipts
  settings.js, categories.js, ui.js
js/demo/                in-memory Firebase and fake data for demo.html
sw.js, manifest.*       PWA
firestore.rules         security rules
functions/              Cloud Functions (AI advisor, health check)
  lib/tools.js          the tools the AI can call
  lib/assistant.js      the tool-calling loop
  lib/gemini.js         model discovery, fallback and retries
tests/                  unit and browser tests
```

## Running it yourself

You need your own Firebase project, because the app signs in with Firebase Auth and stores data in Firestore.

```bash
npm install
npm test
npm run test:e2e          # needs Playwright's Chromium

cd functions
npm install
node --test test/*.test.js
firebase functions:secrets:set GEMINI_API_KEY
firebase deploy --only functions,firestore:rules
```

## What I would do next

- Importing credit card statements, with the matching done in code and AI used only for classification
- Email reminders when a category reaches 80% and 100% of its budget

## About

Built by Noy Mlynek, a computer science student. I wanted to build something real that my partner and I depend on, and to learn what it takes to keep it secure, tested and useful.
