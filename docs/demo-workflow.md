# Demo Workflow

## Start the services

From the repository root, use two PowerShell terminals:

```powershell
# Terminal 1
cd backend
npm ci
npm run dev
```

```powershell
# Terminal 2
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. The API is `http://localhost:4000/api`; use `localhost` so the default CORS origin matches.

## Admin / placement officer demo

1. Sign in as `admin@anshumat.org` with `Password1!`.
2. Review the dashboard's live assessment, active-question, candidate, attempt, and result counts.
3. Open **Question bank**. Create a category if needed, then create a question. For multiple-answer MCQ, mark each correct option. The API validates question type, options, difficulty, and marks.
4. Open **Assessments** and create a draft with a title, type, and duration.
5. Select **Configure**. Edit metadata, add one or more sections, and add blueprint quotas with category, difficulty, and required question count. Set marks and negative marks on section/quota controls.
6. Select **Validate blueprint** and review the API report. Resolve any shortages by adding eligible active questions.
7. Select **Publish assessment**. The API revalidates the blueprint; publishing is rejected if the required inventory is unavailable.
8. Use **Candidates** to enable/disable candidate access, and **Results** to review server-computed submissions.

## Candidate demo

1. Sign in as `meera.iyer@test.com` with `Password1!` for a fresh seeded candidate account.
2. Choose a published assessment. The instructions confirm autosave, timer behavior, and final submission before starting.
3. Answer questions, use the question navigator, mark an item for review, and verify the saved indicator. Refresh and resume to confirm the same attempt and saved responses are used.
4. Submit before time expires. The API scores the attempt and the result view displays its score/grade/summary.
5. Sign back in as admin and confirm the candidate submission appears under Results.

## Seed data notes

The seed also includes `admin@anshumat.org`, `arjun.sharma@test.com`, `rahul.gupta@test.com`, and `sneha.patel@test.com` (inactive); the seeded password is `Password1!`. The assignment schema enforces one attempt per candidate per assessment, so do not expect an archived/submitted candidate attempt to be restarted as a retake. In the current local ignored SQLite database, Rahul's technical attempt was submitted during browser smoke validation; use Meera for a new attempt.

## Troubleshooting

- **CORS error:** open `http://localhost:5173`, not `http://127.0.0.1:5173`, or set backend `CORS_ORIGIN` to the exact frontend origin and restart the API.
- **Cannot sign in:** verify the API is listening at port 4000 and that the SQLite database was initialized/seeded.
- **Blueprint invalid:** check each category/difficulty quota against active questions; archived questions do not count for new allocations.
- **Assessment already attempted:** the backend enforces one attempt per candidate/assessment. Use another seeded candidate or a pristine development DB.
