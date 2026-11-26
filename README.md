# Anshumat Foundation - Assessment & Intelligence Platform

A full-stack assessment MVP built around the existing Express/TypeScript API, SQLite for local development, and a React/TypeScript frontend. The frontend consumes persisted backend data; scores, blueprint validation, attempt allocation, and response validation remain server-side.

## Features

- Role-specific admin and candidate sign-in using backend JWT authentication.
- Admin dashboard with live assessment, question, candidate, attempt, and result data.
- Question bank: create, edit, archive, and search single-answer MCQ, multiple-answer MCQ, Likert, and SJT questions; create categories.
- Assessment authoring: create/edit/archive, configure sections and blueprint quotas, validate availability, and publish through the API.
- Candidate portal: available assessments, start/resume, timed test, navigation, mark-for-review, response autosave, submission, and server-scored results.
- Candidate question payloads are sourced from the API's safe attempt response; the frontend never requests answer keys.

## Quick start (PowerShell)

Use two terminals from the project root.

**Terminal 1 - API**

```powershell
cd backend
npm ci
npm run dev
```

The API listens at `http://localhost:4000/api`. On first startup, the SQLite schema and seed data are initialized when the users table is empty.

**Terminal 2 - frontend**

```powershell
cd frontend
npm ci
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. Use `localhost` rather than `127.0.0.1` with the default backend CORS origin. Set `VITE_API_URL` in the frontend environment if the API is hosted elsewhere.

## Seeded demo accounts

| Workspace | Email | Password |
| --- | --- | --- |
| Admin | `admin@anshumat.org` | `Password1!` |
| Candidate | `rahul.gupta@test.com` | `Password1!` |
| Candidate (fresh attempt) | `meera.iyer@test.com` | `Password1!` |

These are local seed credentials only. Configure a strong `JWT_SECRET` and suitable CORS origin for production. See [`backend/.env.example`](./backend/.env.example).

## Validation commands

Run in the relevant package directory:

```powershell
# backend
cd backend
npm test
npm run typecheck
npm run build

# frontend (return to the project root first)
cd ..
cd frontend
npm run build
npm run lint
```

See [`docs/testing.md`](./docs/testing.md) for what the tests cover and the manual browser smoke checklist.

## Documentation

- [Demo workflow](./docs/demo-workflow.md)
- [API reference](./docs/api.md)
- [Architecture](./docs/architecture.md)
- [Database design and ER diagram](./docs/database.md)
- [Data-model decisions](./docs/data-model-decisions.md)
- [Useful SQL queries](./docs/sql-queries.md)
- [Testing guide](./docs/testing.md)

## Known MVP limits

- The frontend exposes the existing backend capabilities; it does not add candidate registration, reviewer-specific screens, analytics exports, or assessment retakes.
- Category hierarchy creation currently creates top-level categories; parent/child assignment is supported by the API but not exposed in the form.
- Psychometric results display the backend summary and disclaimer; this is not a clinical assessment.
- SQLite is intended for local development. PostgreSQL-compatible schema and design decisions are documented, but production PostgreSQL deployment is not validated here.

