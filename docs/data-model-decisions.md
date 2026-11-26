# Data Model Decisions
**Assessment & Intelligence Platform — Assignment 01**
**Status:** v0.2-validated — All decisions resolved (approved 2026-11-26)

---

## Overview

This document records every significant design decision made during the database design phase, the rationale behind each choice, explicit assumptions, and audit findings from the Phase 1 validation pass.

---

## Table of Contents

1. [Approved Decisions](#1-approved-decisions)
2. [Design Decisions Made](#2-design-decisions-made)
3. [Assumptions](#3-assumptions)
4. [Rejected Alternatives](#4-rejected-alternatives)
5. [Audit Findings Log (v0.1 → v0.2)](#5-audit-findings-log-v01--v02)

---

## 1. Approved Decisions

All six decisions from D-01 through D-06 were approved on 2026-11-26. No items are pending approval.

| Decision | Approved Value | Schema Impact |
|----------|---------------|---------------|
| **D-01** Database engine | **PostgreSQL 14+** | `gen_random_uuid()` built-in; JSONB, TIMESTAMPTZ, partial indexes used throughout |
| **D-02** Retakes policy | **No retakes.** One attempt per candidate per assessment. | `UNIQUE(assessment_id, candidate_id)` on `assessment_attempts` retained |
| **D-03** Delete policy | **Soft-delete / archive only.** No hard deletion of historical data. | All entity FKs use `ON DELETE RESTRICT`; boolean `is_archived` flags used |
| **D-04** Scoring location | **Application-layer scoring service.** | `assessment_results` populated by app service after submission; no DB triggers for scoring |
| **D-05** SJT scoring | **Binary scoring.** One `is_correct = TRUE` option per SJT question. | `question_options.is_correct` used for SJT; `negative_marks = 0.00` on all SJT questions in seed |
| **D-06** MCQ multi scoring | **All-or-nothing.** Full marks only if ALL correct options selected. | `negative_marks` deducted from net score when wrong; scoring service applies all-or-nothing logic |

---

## 2. Design Decisions Made

These decisions were made autonomously based on the requirements and are recorded for transparency.

---

### DD-01 — JSONB Snapshots in `attempt_questions`

**Decision:** Copy the full `questions` row and all `question_options` rows into `question_snapshot` and `options_snapshot` JSONB columns at allocation time.

**Rationale:**
- The requirement explicitly states: *"Preserve question and option snapshots after an attempt starts."*
- Without snapshots, editing or archiving a question after an attempt starts would corrupt the candidate's view and make scoring impossible.
- Snapshots make each attempt fully self-contained for scoring and audit.

**Mandatory snapshot fields documented in schema.sql:**
- `question_snapshot`: id, stem, question_type, difficulty, default_marks, negative_marks, category_id, version
- `options_snapshot` per option: id, option_text, display_order, is_correct, likert_value

**Security requirement:** `is_correct` and `likert_value` from `options_snapshot` MUST be stripped by the API layer before serving to candidates. The candidate-facing response object should only contain `id`, `option_text`, and `display_order`.

**Trade-off:** Increased storage per attempt. Acceptable given question sizes (typically < 2 KB per question including options).

---

### DD-02 — Hierarchical Categories (Self-Join)

**Decision:** `question_categories` uses a self-referencing `parent_id` FK.

**Rationale:** Allows unlimited depth (domain → topic → skill → sub_skill) without schema changes. Adequate for the described taxonomy depth.

**Known limitation:** Deep recursive queries require `WITH RECURSIVE` CTE in PostgreSQL. For very deep hierarchies (> 5 levels), a Closure Table or Materialized Path would be more efficient. Deferred until depth requirement is confirmed.

---

### DD-03 — `attempt_id` Denormalised in `candidate_responses`

**Decision:** `attempt_id` is stored directly on `candidate_responses` even though it can be inferred via `attempt_question_id → attempt_questions.attempt_id`.

**Rationale:** The most critical path — fetching all responses for an attempt on submission — needs to avoid an extra JOIN. The redundancy is one UUID column, is always consistent (enforced by application), and justified by query pattern performance.

---

### DD-04 — JSONB for `assessment_results.section_scores` and `dimension_scores`

**Decision:** Score breakdowns stored as JSONB rather than separate normalised rows.

**Rationale:** The number of sections and dimensions varies per assessment. Creating a `result_section_scores` table (EAV-style) would add complexity without query benefit for the expected access pattern (always read all scores for one attempt). JSONB is readable, documented (column comments define the schema), and queried via `result->>'section_id'` when needed.

**Documented JSON schema:**
```
section_scores:   { "<section_id>": { "raw": N.NN, "possible": N, "pct": N.NN } }
dimension_scores: { "<dimension_id>": { "raw": N.NN, "weighted": N.NN, "band": "High|Medium|Low" } }
```

---

### DD-05 — `allocated_marks` Stored in `attempt_questions`

**Decision:** Marks and negative marks are resolved at allocation time and stored in `attempt_questions`.

**Rationale:** The marks for a question in an attempt depend on the blueprint, section override, and question default — a cascade of fallback rules. Resolving at allocation time and freezing the value ensures consistent scoring even if the blueprint is later changed. This also simplifies the scoring query significantly.

**Inheritance chain:** `blueprint.marks_per_question` → `assessment_sections.marks_per_question` → `questions.default_marks`

---

### DD-06 — Idempotent Attempt Creation via Unique Constraint

**Decision:** `UNIQUE(assessment_id, candidate_id)` on `assessment_attempts`.

**Rationale:** The requirement states *"support idempotent attempt creation"*. A database-level unique constraint is the safest enforcement. The application should use:

```sql
INSERT INTO assessment_attempts (assessment_id, candidate_id, ...)
ON CONFLICT ON CONSTRAINT uq_att_candidate_assessment DO NOTHING
RETURNING *;
```

This safely returns the existing attempt if one already exists, with no race condition.

---

### DD-07 — `version` Column on `questions`

**Decision:** A monotonically increasing `version` integer is stored on each question.

**Rationale:** The snapshot stores the version it captured. This provides a quick audit check: `attempt_questions.question_snapshot->>'version'` vs `questions.version` can tell an admin whether the snapshot is current or the question was edited after the attempt started. The column is incremented by the application on content changes.

---

### DD-08 — Separate `scoring_dimensions` and `question_dimension_mappings` Tables

**Decision:** Dimensions are a separate normalised entity, not embedded in questions.

**Rationale:** The requirement states *"Support mapping one question to multiple scoring dimensions."* A separate mapping table with a unique constraint on `(question_id, dimension_id)` satisfies this cleanly. Weights and reverse-score flags per mapping row support psychometric scoring requirements without overloading the questions table.

---

### DD-09 — Four Partial Unique Indexes for Blueprint Uniqueness (FIX-06)

**Decision:** Replaced `UNIQUE(assessment_id, section_id, category_id, difficulty)` on `assessment_blueprints` with four partial unique indexes.

**Rationale:** PostgreSQL treats `NULL` values as distinct in multi-column unique constraints. This means two rows with `section_id = NULL` and the same `category_id` and `difficulty` would NOT conflict on a standard unique index — allowing accidental duplicate blueprints. The fix uses four partial indexes covering each combination of NULL presence:

```sql
-- section IS NOT NULL AND difficulty IS NOT NULL
CREATE UNIQUE INDEX uq_bp_full ON assessment_blueprints (assessment_id, section_id, category_id, difficulty)
  WHERE section_id IS NOT NULL AND difficulty IS NOT NULL;
-- (+ 3 more for remaining NULL combinations)
```

---

### DD-10 — NUMERIC(8,2) for `total_raw_score` (FIX-02)

**Decision:** `assessment_results.total_raw_score` changed from `INTEGER` to `NUMERIC(8,2)`.

**Rationale:** With negative marking enabled (D-06 all-or-nothing), a candidate's net score can be fractional. Example: 4 marks earned − 0.75 negative marking = 3.25. An INTEGER column would truncate this to 3, introducing a systematic scoring error. `NUMERIC(8,2)` supports values up to 999999.99 with two decimal places.

---

## 3. Assumptions

| # | Assumption | Approved/Noted | Impact if Wrong |
|---|-----------|----------------|-----------------|
| A-01 | One candidate can only have one attempt per assessment (no retakes). | ✅ Approved D-02 | Schema unique constraint must be relaxed |
| A-02 | Questions are never hard-deleted; only archived. | ✅ Approved D-03 | FK constraints enforce this |
| A-03 | The scoring engine is an application-layer service, not a DB trigger. | ✅ Approved D-04 | Triggers could be added without schema changes |
| A-04 | Likert questions do not have a "correct" answer — scoring is purely dimensional. `is_correct = FALSE` for all Likert options. | ✅ Noted | If Likert had correct answers, `is_correct` on options would need to be used or a separate column added |
| A-05 | A question belongs to exactly one category (not multi-category). | ✅ Noted | A junction table `question_category_mappings` would be needed for multi-category |
| A-06 | Every assessment has at least one section row in `assessment_sections`. | ✅ Noted | Blueprints reference `section_id`; NULL section_id = whole-assessment quota |
| A-07 | The `meta` JSONB on attempts is append-only and unstructured. | ✅ Noted | A structured metadata table may be needed if meta fields must be queried via SQL |
| A-08 | Assessment results are computed once on submission. Re-scoring requires explicit admin action. | ✅ Noted | A `recomputed_at` column or result versioning would be needed for automated re-scoring |
| A-09 | The platform is English-only at this phase. | ✅ Noted | Adding `language`/`locale` columns to questions and options would be needed for i18n |
| A-10 | Password hashing is handled by the application layer (bcrypt/argon2id). | ✅ Noted | No impact on schema |
| A-11 | SJT questions use binary scoring: one `is_correct = TRUE` option, no `negative_marks`. | ✅ Approved D-05 | A `score_value` column on options would be needed for ranked/partial SJT scoring |
| A-12 | MCQ multi questions use all-or-nothing scoring: full marks only when all correct options are selected. | ✅ Approved D-06 | Partial credit would require a scoring weight per option |
| A-13 | The `question_snapshot` JSON is served to the candidate after stripping `is_correct` and `likert_value` fields from `options_snapshot`. The API layer is responsible for this filtering. | ✅ Security policy | Leaking `is_correct` to candidates would expose answers |

---

## 4. Rejected Alternatives

### R-01 — EAV (Entity–Attribute–Value) for Flexible Question Fields

**Rejected because:** EAV makes type safety, constraints, and queries very complex. JSONB snapshots in `attempt_questions` and JSONB result breakdowns achieve the same flexibility without EAV's drawbacks.

### R-02 — Separate Tables for Each Question Type

e.g., `mcq_questions`, `likert_questions`, `sjt_questions`

**Rejected because:** The question types share 90% of their columns. A single `questions` table with a `question_type` discriminator and nullable `likert_value` on options is cleaner and avoids JOIN complexity during blueprint allocation.

### R-03 — Storing Correct Answers Inline in `questions`

e.g., a `correct_option_ids JSONB` column on `questions`

**Rejected because:** The existing `question_options.is_correct` column is normalised, explicit, and supports both single and multi-answer questions without special handling.

### R-04 — Trigger-Based Snapshot on Question Edit

A trigger that automatically copies question content to a history table on every UPDATE.

**Rejected because:** The snapshot is taken at **allocation time** (not edit time), and stores only what the candidate actually saw. A full edit-history table is a separate concern (audit log) and beyond the current scope.

### R-05 — Multi-Column UNIQUE Constraint for Blueprint Uniqueness

`UNIQUE(assessment_id, section_id, category_id, difficulty)` as a table constraint.

**Rejected because (FIX-06):** PostgreSQL treats NULLs as distinct in unique indexes. Two rows with `section_id = NULL` would not conflict. Replaced with four partial indexes covering each NULL combination.

### R-06 — INTEGER for `total_raw_score`

**Rejected because (FIX-02):** With negative marking enabled, net scores can be fractional (e.g. 3.25). INTEGER would truncate to 3, introducing a systematic scoring error. `NUMERIC(8,2)` is used instead.

---

## 5. Audit Findings Log (v0.1 → v0.2)

This section documents all issues found during the Phase 1 validation audit conducted on 2026-11-26 against the approved decisions.

| ID | Severity | File | Finding | Fix Applied |
|----|----------|------|---------|------------|
| FIX-01 | Low | schema.sql | Unnecessary `pgcrypto` extension; PG 14 has `gen_random_uuid()` built-in | Extension removed |
| FIX-02 | **Critical** | schema.sql | `total_raw_score INTEGER` cannot hold fractional negative-marked scores | Changed to `NUMERIC(8,2)` |
| FIX-03 | Medium | schema.sql | No `UNIQUE(question_id, display_order)` on `question_options` | Constraint added |
| FIX-04 | Medium | schema.sql | No `UNIQUE(attempt_id, section_id, display_order)` on `attempt_questions` | Constraint added |
| FIX-05 | Low | schema.sql | No `CHECK(total_possible_score > 0)` | CHECK added |
| FIX-06 | **Critical** | schema.sql | Multi-column UNIQUE with NULLable columns allows duplicate blueprint rows in PostgreSQL | Replaced with 4 partial unique indexes |
| FIX-07 | Low | schema.sql | `question_snapshot` mandatory fields not specified | COMMENT ON COLUMN added |
| FIX-08 | **Critical** | schema.sql | No security policy documented for candidate API exposure of `is_correct`/`likert_value` | SECURITY POLICY header + per-column COMMENTs added |
| FIX-09 | Medium | schema.sql | `updated_at` has no auto-update mechanism documented | Trigger template provided; policy note added |
| FIX-10 | Low | schema.sql | Header referenced pending decisions | Updated to approved decisions |
| SEED-FIX-01 | **Critical** | seed.sql | `total_raw_score = 3` (INTEGER literal) instead of `3.25` (NUMERIC) | Fixed to `3.25` |
| SEED-FIX-02 | **Critical** | seed.sql | Section 2 score showed `raw=0` but Q2 (SQL HAVING) was answered correctly | Fixed to `raw=0.25` (1pt correct − 0.75 negative) |
| SEED-FIX-03 | Medium | seed.sql | Percentage `42.86` was wrong (based on raw=3/7) | Fixed to `46.43` (3.25/7) |
| SEED-FIX-04 | Low | seed.sql | Grade 'C' inconsistent with corrected percentage | Fixed to 'D' |
| SEED-FIX-05 | Low | seed.sql | Blueprint comment said "2 easy questions" (count=1) | Comment corrected |
| SEED-FIX-06 | Low | seed.sql | No attempt in `created` status | Rahul's attempt (att004) added |
| SEED-FIX-07 | Medium | seed.sql | Blueprint bp004 had `difficulty='medium'` but Q5 is `difficulty='hard'` | Fixed to `'hard'` |
| SEED-FIX-08 | Medium | seed.sql | Snapshot JSON used key `"text"` instead of `"option_text"` | All snapshots fixed |
| SEED-FIX-09 | **Critical** | seed.sql | Non-hex UUID prefixes (`cat00001`, `q0000001`, `opt00001`, etc.) would fail PostgreSQL `UUID` type validation | Replaced with valid hex prefixes (`10000001`–`e0000001`); 298 UUIDs & 30 JSON literals validated |

**Critical findings count: 7** — All resolved in v0.2.

---

*Document version: 0.2-validated | Audit completed: 2026-11-26 | All decisions D-01–D-06 approved*
