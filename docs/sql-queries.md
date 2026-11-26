# Useful SQL Queries

The examples target the shared SQLite/PostgreSQL table names. SQLite uses `0/1` for boolean flags; PostgreSQL accepts `FALSE/TRUE`. Run read-only queries against the local development database only when it is safe to inspect current candidate data.

## Active question inventory by category and difficulty

```sql
SELECT c.name AS category, q.difficulty, COUNT(*) AS available_questions
FROM questions q
JOIN question_categories c ON c.id = q.category_id
WHERE q.is_archived = FALSE
GROUP BY c.name, q.difficulty
ORDER BY c.name, q.difficulty;
```

## Assessment blueprint quotas and current inventory

```sql
SELECT a.title,
       c.name AS category,
       b.difficulty,
       b.question_count AS required_count,
       COUNT(q.id) AS available_count
FROM assessment_blueprints b
JOIN assessments a ON a.id = b.assessment_id
JOIN question_categories c ON c.id = b.category_id
LEFT JOIN questions q
  ON q.category_id = b.category_id
 AND q.is_archived = FALSE
 AND (b.difficulty IS NULL OR q.difficulty = b.difficulty)
WHERE a.id = $1
GROUP BY a.title, c.name, b.difficulty, b.question_count
ORDER BY c.name, b.difficulty;
```

The API blueprint validator is authoritative; this query is for inspection and must not be used as a replacement for the publish endpoint.

## Attempts grouped by assessment and status

```sql
SELECT a.title AS assessment,
       at.status,
       COUNT(*) AS attempts
FROM assessment_attempts at
JOIN assessments a ON a.id = at.assessment_id
GROUP BY a.title, at.status
ORDER BY a.title, at.status;
```

## Candidate results with assessment and candidate identity

```sql
SELECT u.name AS candidate,
       u.email,
       a.title AS assessment,
       r.total_raw_score,
       r.total_possible_score,
       r.percentage,
       r.grade,
       r.computed_at
FROM assessment_results r
JOIN assessment_attempts at ON at.id = r.attempt_id
JOIN users u ON u.id = at.candidate_id
JOIN assessments a ON a.id = at.assessment_id
ORDER BY r.computed_at DESC;
```

## Average percentage by assessment

```sql
SELECT a.title,
       COUNT(r.id) AS scored_attempts,
       ROUND(AVG(r.percentage), 2) AS average_percentage
FROM assessment_results r
JOIN assessment_attempts at ON at.id = r.attempt_id
JOIN assessments a ON a.id = at.assessment_id
GROUP BY a.id, a.title
ORDER BY average_percentage DESC;
```

## Inspect response completion without answer keys

```sql
SELECT at.id AS attempt_id,
       u.email,
       a.title AS assessment,
       COUNT(DISTINCT aq.id) AS allocated_questions,
       COUNT(DISTINCT cr.attempt_question_id) AS saved_responses
FROM assessment_attempts at
JOIN users u ON u.id = at.candidate_id
JOIN assessments a ON a.id = at.assessment_id
LEFT JOIN attempt_questions aq ON aq.attempt_id = at.id
LEFT JOIN candidate_responses cr ON cr.attempt_question_id = aq.id
GROUP BY at.id, u.email, a.title
ORDER BY at.started_at DESC;
```

Do not expose `question_options.is_correct`, `options_snapshot.is_correct`, password hashes, JWT secrets, or other protected fields in candidate-facing queries or responses.

