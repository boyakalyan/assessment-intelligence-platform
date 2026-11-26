# Testing and Validation

## Backend automated suite

Run from `backend/`:

```powershell
npm test
npm run typecheck
npm run build
```

The allocation integration suite in `backend/tests/allocation.test.ts` uses a real in-memory SQLite adapter plus HTTP requests against the Express app. Its six cases verify seeded partial-attempt completion, preservation of existing snapshots/responses, idempotent start/refresh without duplicate questions, insufficient-inventory rollback, archive-safe attempt snapshots, and randomized sets for different candidates.

The current automated backend suite is allocation-focused. It does not claim comprehensive automated coverage of every auth, role, authoring, scoring, or results route.

## Frontend checks

Run from `frontend/`:

```powershell
npm run build
npm run lint
```

The build runs the TypeScript project build before Vite bundles the app. There is no dedicated automated frontend component/E2E test runner configured; the browser smoke checks below are manual.

## Browser smoke checklist

Use the seeded database and open the frontend at `http://localhost:5173` (the default backend CORS origin is `localhost`). Confirm:

1. Admin sign-in loads live dashboard counts and recent assessments.
2. Admin can open Question Bank, search questions, view create/edit forms, and navigate to categories.
3. Admin can open an assessment, edit metadata, add a section/quota, inspect blueprint validation, and publish only when the API reports valid.
4. Candidate sign-in loads published assessments and own attempt history.
5. Starting/resuming a candidate attempt loads the backend question snapshot; selecting an option or review flag persists through the response endpoint.
6. Reload and resume use the same attempt and saved responses; the timer is based on the backend expiry timestamp.
7. Candidate submission shows the server-computed result; admin Results reflects persisted results.

## Smoke verification performed for this MVP

- Admin and candidate login were exercised against the running local API.
- Admin dashboard loaded the live seeded counts; Question Bank and category/question forms rendered.
- Starting Rahul's seeded partial technical attempt returned four questions through the actual start endpoint.
- A candidate response was saved, and the result view loaded a server-scored result.
- Frontend build and backend commands are run separately and reported in the completion summary with their actual exit status.

The current local ignored SQLite database now contains Rahul's submitted smoke-test attempt/result. Use Meera's seeded account for a fresh in-progress candidate demo, or use a clean local database when a pristine seed is required. No database or seed source file was committed.
