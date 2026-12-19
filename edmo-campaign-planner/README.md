# EDMO 360 Campaign Planner

A marketing user turns an event brief into approved, ready-to-launch campaigns for the fictional **Connected University**.
Brief → recommendations → drafts → checks → confirmed (simulated) launch, with roles and an audit log.
All data is fictional (`example.edu` addresses only).

## Setup (3 commands)

```bash
npm install
npm test          # 20 tests
npm start         # http://localhost:3000
```

Demo accounts (seeded on first start):

| Role | Email | Password |
| --- | --- | --- |
| Marketing | `maya.chen@example.edu` | `marketing123` |
| Admissions advisor | `sam.ortiz@example.edu` | `advisor123` |

Requires Node 20+. The only dependency is Express. Data is stored in `data/db.json` (override with `DATA_FILE`).

Optional LLM text generation: `GENERATOR=llm ANTHROPIC_API_KEY=... npm start` (model via `LLM_MODEL`).
The key is read from the environment only. Without it, the offline template generator is used.

## What it does

1. **Brief**: event type, program, title, date, time, audience, registration goal, paid budget.
2. **Recommendations**: 4 to 6 channels chosen by audience fit and budget (Meta, LinkedIn, Google Search, retargeting, email, organic).
   Each shows audience, reason, editable budget and estimated registrations (`floor(budget / CPR)`; CPRs are set per channel in `src/channels.js`).
   The selected total is shown against the budget and the registration goal. The user selects options and approves the plan.
3. **Drafts**: ad copy per approved channel, one landing page, one registration form. Each asset can be edited, regenerated or approved.
4. **Checks** (server side, on every approve and again at launch):
   - character limits per channel (Google headline 30, description 90, plus Meta, LinkedIn, email, organic, landing page)
   - language that promises admission or outcomes ("guaranteed", "you will be admitted", "get hired", "100% job placement", ...)
   - form must contain an email-consent checkbox
   - empty required fields
5. **Launch**: only when every asset is approved and the user confirms. Lists what went live (simulated URLs on `example.edu`).
6. **Roles and audit**: Marketing has full access. Admissions advisors get `403` on every planner endpoint (and a "no access" screen in the UI).
   Every plan creation, option edit, approval, blocked approval, edit, regeneration and launch is logged with user, time and action.

## Architecture

```
public/ (vanilla JS single page)
   │  fetch /api/*  (Bearer token)
   ▼
src/app.js        routes + error handler (thin)
   ├─ auth.js     login, sessions, authenticate, requireRole  ◄── role gate on the whole planner router
   ├─ service.js  ALL business rules: gates, state machine, audit
   │     ├─ recommend.js   channel choice + budget split + estimates
   │     ├─ checks.js      compliance checks (pure functions)
   │     ├─ content.js     content shape validation / normalisation
   │     └─ generators/    one interface, two implementations
   │           template.js (offline, required)   llm.js (optional, env key, falls back to template)
   └─ store.js    JSON file store (atomic write)
```

State machine: `plan: draft → approved → launched`, `asset: draft ⇄ approved` (any edit or regeneration sends an asset back to draft).

## Data model (`data/db.json`)

| Collection | Fields |
| --- | --- |
| `users` | id, name, email, role (`marketing` / `admissions_advisor`), passwordHash (scrypt) |
| `sessions` | token, userId, expiresAt |
| `plans` | id, status, brief{eventType, program, title, date, time, audience, goal, budget}, options[], approvedBy/At, launch{at, by, landingUrl, formUrl, live[]} |
| `plans[].options[]` | id, channel, label, audience, reason, cpr, budget, estRegistrations, selected |
| `assets` | id, planId, type (`ad_copy` / `landing_page` / `form`), optionId, channel, content, status, version, generator, approvedBy/At |
| `audit` | id, at, userId, userEmail, role, action, planId, detail |

## API

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/me` | session |
| `POST /api/plans`, `GET /api/plans`, `GET /api/plans/:id` | create from brief, list, read |
| `PATCH /api/plans/:id/options/:optionId` | change budget or selection (draft plans only) |
| `POST /api/plans/:id/approve` | needs at least one option and total within the paid budget |
| `POST /api/plans/:id/drafts` | needs an approved plan |
| `PUT /api/assets/:id`, `POST /api/assets/:id/regenerate`, `POST /api/assets/:id/approve` | asset review (approve returns `422` with `issues` if checks fail) |
| `POST /api/plans/:id/launch` | body `{ "confirm": true }`; `409` with `blockers` unless everything is approved |
| `GET /api/audit?planId=` | audit log |

## Key decisions

- **Rules live in one service module**, not in routes or the UI. The UI only reflects what the server allows.
- **The role gate is mounted on the planner router**, so a new route cannot forget it. Tests hit every route as advisor and anonymous.
- **Checks run in the approve endpoint and again at launch**, so an asset cannot slip through after an edit. Saving a draft that fails checks is allowed (users need to be able to fix it); approving it is not.
- **Any edit resets approval.** Approval always refers to the exact text that launches.
- **Plan budgets lock at approval**, which keeps the approved plan and the generated drafts consistent.
- **The consent checkbox is optional to tick** (`required: false`) because consent should be freely given. The check requires that the field exists.
- **Promise detection is regex-based and conservative.** It is a guardrail, not legal review (see next steps).
- **LLM output is untrusted.** It is shape-validated, goes through the same checks, and falls back to the template generator on any error.
- **JSON file store** keeps setup to one command. It sits behind a two-method interface (`data`, `save()`).
- **Vanilla JS front end** (no build step) so the whole app runs with `npm start`.

## Deployment

A `Dockerfile` is included (mount a volume at `/data`). It runs on Render, Railway or Fly.io with a persistent disk.
Vercel's serverless file system is read-only, so the JSON store would not persist there: swap `store.js` for Postgres or a hosted KV first.

## What I would build next

- Postgres store with migrations, per-user sessions with refresh, password reset, more roles (approver vs editor).
- Per-asset diff and version history; undo for regeneration.
- Real channel integrations (Meta, LinkedIn, Google Ads APIs) behind the same launch step, with idempotent launch and rollback.
- Better compliance: configurable rule sets per institution, an LLM-assisted second reviewer, and a reviewer sign-off.
- CPR learned from past campaign results instead of fixed constants; budget optimisation toward the registration goal.
- Stretch chat panel ("Plan a webinar for the Online MBA on Jan 14 with $4,000") calling the same service functions, with a confirm button before every approval or launch.
- Browser end-to-end tests (Playwright) and CI.

## How AI tools were used

This project was built with an AI assistant (Claude), which wrote the first version of the code, tests and this README.
The UI flow was smoke-tested with jsdom. **Before submitting, read every file and be ready to explain it in the review call**:
the places to know best are `src/service.js` (gates and audit), `src/checks.js`, `src/auth.js` (role gate) and `src/recommend.js`.
