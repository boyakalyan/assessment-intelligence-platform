# Architecture

## System context

```mermaid
flowchart LR
  Admin[Admin browser] -->|HTTPS / JSON / JWT| API[Express API]
  Candidate[Candidate browser] -->|HTTPS / JSON / JWT| API
  API --> Auth[Authentication and role middleware]
  API --> AdminServices[Repositories and admin services]
  API --> AttemptServices[Allocation and scoring services]
  Auth --> DB[(SQLite local / PostgreSQL-compatible design)]
  AdminServices --> DB
  AttemptServices --> DB
```

The React application is a presentation client, not a second source of truth. It sends HTTP requests to the existing Express API. Authentication, role checks, validation, blueprint sufficiency, question allocation, response validation, and scoring are performed by backend routes/services.

## Runtime components

- **Frontend:** React 19, TypeScript, Vite, `lucide-react`. Admin and candidate experiences share sign-in and the typed API client in `frontend/src/api.ts`.
- **HTTP API:** Express mounted at `/api`, with JSON parsing, Helmet, configurable CORS, error middleware, and a health endpoint.
- **Authentication:** Password verification and JWT signing are in the backend auth service. Protected routes use bearer tokens and role middleware.
- **Persistence:** SQLite is initialized locally from `db/sqlite/schema.sql` and seeded on first empty-database startup. `DbAdapter` maps the existing parameterized query style to SQLite or PostgreSQL.
- **Core services:** Blueprint validation compares quotas with active question inventory. Allocation snapshots questions/options and persists attempt membership. Scoring reads persisted responses and answer snapshots to compute results.

## Main data flows

### Admin authoring

1. Admin logs in via `/auth/admin/login`; the client retains the returned bearer token for API calls.
2. The dashboard loads assessment, question, category, candidate, attempt, and result records from admin APIs.
3. Assessment create/edit, section creation, blueprint quota configuration, and question/category CRUD use the corresponding validated admin routes.
4. The UI displays the API blueprint report. Publish is sent only through `/admin/assessments/:id/publish`; the backend repeats validation and rejects shortages.

### Candidate attempt

1. Candidate logs in via `/auth/candidate/login` and fetches published assessments and their own attempt history.
2. Starting calls `POST /assessments/:id/attempts`. The endpoint is idempotent and returns the persisted candidate-safe snapshot.
3. Refresh/resume uses the same attempt and saved responses; the candidate GET payload excludes answer correctness/scoring fields.
4. Each response or review flag is sent to `PATCH /attempts/:id/responses`. The API validates option ownership/type and expiry.
5. Submission calls the backend scoring service. The candidate results screen displays the returned server-computed result; the browser does not calculate marks.

## Security boundaries

- Admin and staff route authorization is enforced server-side, irrespective of client route visibility.
- Candidate APIs scope attempt/result access to the authenticated candidate.
- Candidate question snapshots strip `is_correct` and Likert scoring values.
- The frontend surfaces API failures instead of substituting local or fabricated data.
- Use HTTPS, a strong configured JWT secret, and a restricted CORS origin outside local development.

## Deployment assumptions and limitations

- Local development defaults to `http://localhost:5173` for the frontend and `http://localhost:4000/api` for the API.
- SQLite is the local demo database. The PostgreSQL-compatible data model is described in [`database.md`](./database.md), but production deployment/migrations are not validated by this MVP.
- The frontend currently provides admin and candidate workspaces; reviewer accounts are accepted by some staff APIs but do not have a dedicated reviewer UI.
