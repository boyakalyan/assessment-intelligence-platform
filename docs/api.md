# API Reference

The API base path is `/api`; the local development origin is `http://localhost:4000/api`. JSON request bodies are validated by the backend. Protected requests use `Authorization: Bearer <JWT>`. Authentication and authorization are enforced by the API, not by frontend navigation.

## Health and authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | Public | API/database health |
| POST | `/auth/login` | Public | Login, any active role |
| POST | `/auth/admin/login` | Public | Admin-only login |
| POST | `/auth/candidate/login` | Public | Candidate-only login |
| POST | `/auth/register` | Public | Register a candidate account |
| GET | `/auth/me` | Authenticated | Current active user |

Login returns `{ token, user: { id, email, name, role } }`. Candidate registration requires an email, name, and password of at least eight characters.

## Admin question bank and taxonomy

Admin role required unless noted.

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/admin/categories` | List or create domain/topic/skill categories |
| PATCH | `/admin/categories/:id` | Update category metadata or active status |
| GET / POST | `/admin/dimensions` | List or create scoring dimensions |
| GET | `/admin/questions` | List/filter active questions (`search`, `category_id`, `difficulty`, `question_type`) |
| POST | `/admin/questions` | Create question and options |
| GET | `/admin/questions/:id` | Get question details (admin only; includes answer metadata) |
| PATCH | `/admin/questions/:id` | Update question and/or options |
| PATCH | `/admin/questions/:id/archive` | Archive or unarchive a question (`{ "is_archived": true }`) |

Question types: `mcq_single`, `mcq_multi`, `likert`, `sjt`. Difficulty values: `easy`, `medium`, `hard`, `expert`. Question create bodies contain `category_id`, `stem`, `question_type`, `difficulty`, `default_marks`, `negative_marks`, and `options` with ordered `option_text` and `is_correct`; Likert options also carry unique `likert_value` values 1-5.

## Admin assessments and blueprint

Admin role required.

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/admin/assessments` | List or create assessments |
| GET / PATCH | `/admin/assessments/:id` | Read or edit assessment metadata |
| POST | `/admin/assessments/:id/archive` | Archive assessment and unpublish it |
| POST | `/admin/assessments/:id/sections` | Add a section |
| PATCH | `/admin/sections/:id` | Edit section settings |
| POST | `/admin/assessments/:id/blueprints` | Add a category/difficulty question quota |
| PATCH | `/admin/blueprints/:id` | Edit a quota |
| GET | `/admin/assessments/:id/blueprint-validation` | Compare required quotas with available questions |
| POST | `/admin/assessments/:id/publish` | Publish only when backend validation succeeds |

Assessment types are `technical`, `psychometric`, and `mixed`. A publish validation response includes `is_valid` and quota details. Publishing an invalid blueprint returns a validation error rather than publishing.

## Candidate administration and results (staff)

`/admin/candidates` and candidate status changes require admin. `/admin/attempts` and `/admin/results` allow admin or reviewer roles.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/admin/candidates` | List candidate accounts |
| PATCH | `/admin/candidates/:id/status` | Set `{ "is_active": boolean }` |
| GET | `/admin/attempts` | List attempts; optional `assessment_id` and `status` filters |
| GET | `/admin/results` | List server-computed results with candidate and assessment detail |

## Candidate assessment and attempt lifecycle

Candidate role required.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/assessments` | List published assessments |
| GET | `/attempts` | List the candidate's attempts |
| POST | `/assessments/:id/attempts` | Start or resume idempotently; allocates and persists the question snapshot |
| GET | `/attempts/:id` | Fetch safe question payload and saved responses |
| PATCH | `/attempts/:id/responses` | Save response/flag; requires `attempt_question_id`, optionally selected option IDs and `is_flagged` |
| POST | `/attempts/:id/submit` | Submit and score idempotently on the server |
| GET | `/attempts/:id/result` | Fetch the candidate's own computed result |

Candidate question payloads include option IDs/text/order and saved response state; answer correctness and Likert scoring values are not returned. The candidate UI resends the existing attempt ID on resume and does not allocate another set on page refresh.

## Errors

Errors use a non-2xx status and a JSON `error` object containing a human-readable `message` and a stable error `code`; validation and blueprint errors may include details. The frontend surfaces API error messages in the current screen.
