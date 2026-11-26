# Database Design — Assessment & Intelligence Platform
**Anshumat Foundation — FullStack Internship — Assignment 01**
**Status:** v0.2-validated — All D-01 through D-06 decisions approved 2026-11-26

---

## Table of Contents

1. [ER Diagram](#1-er-diagram)
2. [Table Catalogue](#2-table-catalogue)
3. [Column Definitions & Data Types](#3-column-definitions--data-types)
4. [Primary Keys & Foreign Keys](#4-primary-keys--foreign-keys)
5. [Constraints & Relationships](#5-constraints--relationships)
6. [Indexes & Justification](#6-indexes--justification)
7. [Normalization](#7-normalization)
8. [Archiving & Lifecycle Decisions](#8-archiving--lifecycle-decisions)

---

## 1. ER Diagram

> Rendered with Mermaid. All foreign-key relationships are shown.

```mermaid
erDiagram

    users {
        UUID        id PK
        VARCHAR(255) email UK
        VARCHAR(255) name
        VARCHAR(50)  role
        BOOLEAN      is_active
        TIMESTAMPTZ  created_at
        TIMESTAMPTZ  updated_at
    }

    question_categories {
        UUID        id PK
        UUID        parent_id FK
        VARCHAR(100) name UK
        VARCHAR(50)  type
        TEXT         description
        BOOLEAN      is_active
        TIMESTAMPTZ  created_at
    }

    questions {
        UUID        id PK
        UUID        category_id FK
        TEXT        stem
        VARCHAR(30)  question_type
        VARCHAR(20)  difficulty
        INTEGER      default_marks
        NUMERIC(5_2) negative_marks
        BOOLEAN      is_archived
        INTEGER      version
        TIMESTAMPTZ  created_at
        TIMESTAMPTZ  updated_at
    }

    question_options {
        UUID        id PK
        UUID        question_id FK
        TEXT        option_text
        INTEGER      display_order
        BOOLEAN      is_correct
        INTEGER      likert_value
        BOOLEAN      is_archived
    }

    scoring_dimensions {
        UUID        id PK
        VARCHAR(100) name UK
        TEXT         description
        VARCHAR(30)  dimension_type
        BOOLEAN      is_active
        TIMESTAMPTZ  created_at
    }

    question_dimension_mappings {
        UUID        id PK
        UUID        question_id FK
        UUID        dimension_id FK
        NUMERIC(5_2) weight
        BOOLEAN      reverse_scored
    }

    assessments {
        UUID        id PK
        VARCHAR(255) title
        TEXT         description
        VARCHAR(30)  assessment_type
        INTEGER      total_time_minutes
        BOOLEAN      allow_back_navigation
        BOOLEAN      shuffle_questions
        BOOLEAN      is_published
        BOOLEAN      is_archived
        TIMESTAMPTZ  created_at
        TIMESTAMPTZ  updated_at
    }

    assessment_sections {
        UUID        id PK
        UUID        assessment_id FK
        VARCHAR(100) title
        INTEGER      display_order
        INTEGER      time_limit_minutes
        INTEGER      marks_per_question
        NUMERIC(5_2) negative_marks
        BOOLEAN      shuffle_questions
    }

    assessment_blueprints {
        UUID        id PK
        UUID        assessment_id FK
        UUID        section_id FK
        UUID        category_id FK
        VARCHAR(20)  difficulty
        INTEGER      question_count
        INTEGER      marks_per_question
        NUMERIC(5_2) negative_marks
    }

    assessment_attempts {
        UUID        id PK
        UUID        assessment_id FK
        UUID        candidate_id FK
        VARCHAR(20)  status
        TIMESTAMPTZ  started_at
        TIMESTAMPTZ  submitted_at
        TIMESTAMPTZ  expires_at
        JSONB        meta
    }

    attempt_questions {
        UUID        id PK
        UUID        attempt_id FK
        UUID        section_id FK
        UUID        question_id FK
        INTEGER      display_order
        JSONB        question_snapshot
        JSONB        options_snapshot
        INTEGER      allocated_marks
        NUMERIC(5_2) allocated_negative_marks
    }

    candidate_responses {
        UUID        id PK
        UUID        attempt_id FK
        UUID        attempt_question_id FK
        JSONB        selected_option_ids
        INTEGER      likert_value
        BOOLEAN      is_flagged
        TIMESTAMPTZ  responded_at
        TIMESTAMPTZ  updated_at
    }

    assessment_results {
        UUID         id PK
        UUID         attempt_id FK UK
        JSONB        section_scores
        JSONB        dimension_scores
        NUMERIC(8_2) total_raw_score
        INTEGER      total_possible_score
        NUMERIC(5_2) percentage
        VARCHAR(30)  grade
        TIMESTAMPTZ  computed_at
    }

    %% Relationships
    question_categories   ||--o{ question_categories          : "parent_id (self-ref)"
    question_categories   ||--o{ questions                    : "category_id"
    question_categories   ||--o{ assessment_blueprints        : "category_id"
    questions             ||--o{ question_options             : "question_id"
    questions             ||--o{ question_dimension_mappings  : "question_id"
    scoring_dimensions    ||--o{ question_dimension_mappings  : "dimension_id"
    assessments           ||--o{ assessment_sections          : "assessment_id"
    assessments           ||--o{ assessment_blueprints        : "assessment_id"
    assessments           ||--o{ assessment_attempts          : "assessment_id"
    assessment_sections   ||--o{ assessment_blueprints        : "section_id"
    assessment_sections   ||--o{ attempt_questions            : "section_id"
    assessment_attempts   ||--o{ attempt_questions            : "attempt_id"
    assessment_attempts   ||--o{ candidate_responses          : "attempt_id"
    assessment_attempts   ||--|| assessment_results           : "attempt_id"
    attempt_questions     ||--o{ candidate_responses          : "attempt_question_id"
    questions             ||--o{ attempt_questions            : "question_id"
    users                 ||--o{ assessment_attempts          : "candidate_id"
```

---

## 2. Table Catalogue

| # | Table | Purpose |
|---|-------|---------|
| 1 | `users` | Stores all platform users (candidates, admins) |
| 2 | `question_categories` | Hierarchical taxonomy for questions (topic → skill → sub-skill) |
| 3 | `questions` | Question library — all question types |
| 4 | `question_options` | Answer options for each question |
| 5 | `scoring_dimensions` | Named psychometric or technical dimensions |
| 6 | `question_dimension_mappings` | Maps questions to dimensions with weight and reverse-score flag |
| 7 | `assessments` | Assessment definitions (test configs) |
| 8 | `assessment_sections` | Sections within an assessment |
| 9 | `assessment_blueprints` | Quota rules: how many questions per category+difficulty per section |
| 10 | `assessment_attempts` | A single candidate's attempt at an assessment |
| 11 | `attempt_questions` | Allocated questions for a specific attempt (with snapshots) |
| 12 | `candidate_responses` | Candidate's answer(s) for each allocated question |
| 13 | `assessment_results` | Computed scores and grades per attempt |

---

## 3. Column Definitions & Data Types

> **Database target:** PostgreSQL 14+ — **confirmed** (D-01 approved 2026-11-26). No SQLite fallback required.

### 3.1 `users`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK, `gen_random_uuid()` |
| `email` | `VARCHAR(255)` | NOT NULL | UNIQUE |
| `name` | `VARCHAR(255)` | NOT NULL | |
| `role` | `VARCHAR(50)` | NOT NULL | CHECK IN ('candidate','admin','reviewer') |
| `password_hash` | `TEXT` | NOT NULL | bcrypt / argon2 hash |
| `is_active` | `BOOLEAN` | NOT NULL | DEFAULT TRUE |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

### 3.2 `question_categories`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `parent_id` | `UUID` | NULL | FK → self; NULL = root category |
| `name` | `VARCHAR(100)` | NOT NULL | UNIQUE |
| `type` | `VARCHAR(50)` | NOT NULL | CHECK IN ('topic','skill','sub_skill','domain') |
| `description` | `TEXT` | NULL | |
| `is_active` | `BOOLEAN` | NOT NULL | DEFAULT TRUE |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

### 3.3 `questions`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `category_id` | `UUID` | NOT NULL | FK → question_categories |
| `stem` | `TEXT` | NOT NULL | The question text |
| `question_type` | `VARCHAR(30)` | NOT NULL | CHECK IN ('mcq_single','mcq_multi','likert','sjt') |
| `difficulty` | `VARCHAR(20)` | NOT NULL | CHECK IN ('easy','medium','hard','expert') |
| `default_marks` | `INTEGER` | NOT NULL | DEFAULT 1 |
| `negative_marks` | `NUMERIC(5,2)` | NOT NULL | DEFAULT 0.00 |
| `is_archived` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |
| `version` | `INTEGER` | NOT NULL | DEFAULT 1 — increments on content edits |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

### 3.4 `question_options`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `question_id` | `UUID` | NOT NULL | FK → questions |
| `option_text` | `TEXT` | NOT NULL | |
| `display_order` | `INTEGER` | NOT NULL | Ordering within question |
| `is_correct` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |
| `likert_value` | `INTEGER` | NULL | NULL for MCQ; 1–5 for Likert |
| `is_archived` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |

### 3.5 `scoring_dimensions`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `name` | `VARCHAR(100)` | NOT NULL | UNIQUE |
| `description` | `TEXT` | NULL | |
| `dimension_type` | `VARCHAR(30)` | NOT NULL | CHECK IN ('psychometric','technical','competency') |
| `is_active` | `BOOLEAN` | NOT NULL | DEFAULT TRUE |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

### 3.6 `question_dimension_mappings`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `question_id` | `UUID` | NOT NULL | FK → questions |
| `dimension_id` | `UUID` | NOT NULL | FK → scoring_dimensions |
| `weight` | `NUMERIC(5,2)` | NOT NULL | DEFAULT 1.00; multiplier for dimension score |
| `reverse_scored` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |

UNIQUE(`question_id`, `dimension_id`)

### 3.7 `assessments`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `title` | `VARCHAR(255)` | NOT NULL | |
| `description` | `TEXT` | NULL | |
| `assessment_type` | `VARCHAR(30)` | NOT NULL | CHECK IN ('technical','psychometric','mixed') |
| `total_time_minutes` | `INTEGER` | NULL | NULL = unlimited |
| `allow_back_navigation` | `BOOLEAN` | NOT NULL | DEFAULT TRUE |
| `shuffle_questions` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |
| `is_published` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |
| `is_archived` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |
| `created_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

### 3.8 `assessment_sections`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `assessment_id` | `UUID` | NOT NULL | FK → assessments |
| `title` | `VARCHAR(100)` | NOT NULL | |
| `display_order` | `INTEGER` | NOT NULL | |
| `time_limit_minutes` | `INTEGER` | NULL | NULL = no per-section limit |
| `marks_per_question` | `INTEGER` | NULL | Overrides blueprint; NULL = use blueprint |
| `negative_marks` | `NUMERIC(5,2)` | NOT NULL | DEFAULT 0.00 |
| `shuffle_questions` | `BOOLEAN` | NOT NULL | DEFAULT FALSE |

UNIQUE(`assessment_id`, `display_order`)

### 3.9 `assessment_blueprints`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `assessment_id` | `UUID` | NOT NULL | FK → assessments |
| `section_id` | `UUID` | NULL | FK → assessment_sections; NULL = applies to whole assessment |
| `category_id` | `UUID` | NOT NULL | FK → question_categories |
| `difficulty` | `VARCHAR(20)` | NULL | NULL = any difficulty; CHECK IN ('easy','medium','hard','expert',NULL) |
| `question_count` | `INTEGER` | NOT NULL | CHECK > 0 |
| `marks_per_question` | `INTEGER` | NULL | NULL = inherit from section or question default |
| `negative_marks` | `NUMERIC(5,2)` | NULL | NULL = inherit from section |

Enforced via four partial unique indexes (`uq_bp_full`, `uq_bp_no_section`, `uq_bp_no_difficulty`, `uq_bp_no_section_no_diff`) to properly handle `NULL` values in `section_id` and `difficulty`.

### 3.10 `assessment_attempts`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `assessment_id` | `UUID` | NOT NULL | FK → assessments |
| `candidate_id` | `UUID` | NOT NULL | FK → users |
| `status` | `VARCHAR(20)` | NOT NULL | CHECK IN ('created','in_progress','submitted','expired','abandoned') |
| `started_at` | `TIMESTAMPTZ` | NULL | Set when candidate opens first question |
| `submitted_at` | `TIMESTAMPTZ` | NULL | Set on submission |
| `expires_at` | `TIMESTAMPTZ` | NULL | Computed from `started_at` + time limit |
| `meta` | `JSONB` | NULL | Extensible metadata (browser UA, IP hash, etc.) |

UNIQUE(`assessment_id`, `candidate_id`) — enforces one active attempt per candidate per assessment (idempotent creation)

### 3.11 `attempt_questions`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `attempt_id` | `UUID` | NOT NULL | FK → assessment_attempts |
| `section_id` | `UUID` | NOT NULL | FK → assessment_sections |
| `question_id` | `UUID` | NOT NULL | FK → questions (live reference kept for admin queries) |
| `display_order` | `INTEGER` | NOT NULL | Candidate-visible ordering |
| `question_snapshot` | `JSONB` | NOT NULL | Full copy of questions row at allocation time |
| `options_snapshot` | `JSONB` | NOT NULL | Full copy of options at allocation time |
| `allocated_marks` | `INTEGER` | NOT NULL | Mark value for this question in this attempt |
| `allocated_negative_marks` | `NUMERIC(5,2)` | NOT NULL | DEFAULT 0.00 |

UNIQUE(`attempt_id`, `question_id`) — **prevents duplicate question allocation within an attempt**
UNIQUE(`attempt_id`, `section_id`, `display_order`) — prevents two questions sharing the same position within a section

### 3.12 `candidate_responses`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `attempt_id` | `UUID` | NOT NULL | FK → assessment_attempts (denormalised for fast lookup) |
| `attempt_question_id` | `UUID` | NOT NULL | FK → attempt_questions |
| `selected_option_ids` | `JSONB` | NULL | Array of option UUIDs (supports multi-answer MCQ) |
| `likert_value` | `INTEGER` | NULL | 1–5 for Likert; NULL for MCQ |
| `is_flagged` | `BOOLEAN` | NOT NULL | DEFAULT FALSE — candidate review flag |
| `responded_at` | `TIMESTAMPTZ` | NOT NULL | First save timestamp |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | Last update timestamp |

UNIQUE(`attempt_question_id`) — one response row per allocated question

### 3.13 `assessment_results`

| Column | Type | Nullable | Notes |
|--------|------|----------|-------|
| `id` | `UUID` | NOT NULL | PK |
| `attempt_id` | `UUID` | NOT NULL | FK → assessment_attempts; UNIQUE |
| `section_scores` | `JSONB` | NOT NULL | `{ section_id: { raw, possible, percentage } }` |
| `dimension_scores` | `JSONB` | NOT NULL | `{ dimension_id: { raw, weighted, percentile_band } }` |
| `total_raw_score` | `NUMERIC(8,2)` | NOT NULL | Supports fractional net scores from negative marking |
| `total_possible_score` | `INTEGER` | NOT NULL | |
| `percentage` | `NUMERIC(5,2)` | NOT NULL | |
| `grade` | `VARCHAR(30)` | NULL | e.g. 'A', 'Pass', 'High Potential' |
| `computed_at` | `TIMESTAMPTZ` | NOT NULL | DEFAULT now() |

---

## 4. Primary Keys & Foreign Keys

| Table | PK | Foreign Keys |
|-------|----|--------------|
| `users` | `id` | — |
| `question_categories` | `id` | `parent_id → question_categories(id)` |
| `questions` | `id` | `category_id → question_categories(id)` |
| `question_options` | `id` | `question_id → questions(id)` |
| `scoring_dimensions` | `id` | — |
| `question_dimension_mappings` | `id` | `question_id → questions(id)`, `dimension_id → scoring_dimensions(id)` |
| `assessments` | `id` | — |
| `assessment_sections` | `id` | `assessment_id → assessments(id)` |
| `assessment_blueprints` | `id` | `assessment_id → assessments(id)`, `section_id → assessment_sections(id)`, `category_id → question_categories(id)` |
| `assessment_attempts` | `id` | `assessment_id → assessments(id)`, `candidate_id → users(id)` |
| `attempt_questions` | `id` | `attempt_id → assessment_attempts(id)`, `section_id → assessment_sections(id)`, `question_id → questions(id)` |
| `candidate_responses` | `id` | `attempt_id → assessment_attempts(id)`, `attempt_question_id → attempt_questions(id)` |
| `assessment_results` | `id` | `attempt_id → assessment_attempts(id)` |

---

## 5. Constraints & Relationships

### Key Unique Constraints

| Table | Columns | Purpose |
|-------|---------|---------|
| `users` | `email` | One account per email |
| `question_categories` | `name` | No duplicate category names |
| `question_options` | `(question_id, display_order)` | Unique option ordering per question |
| `question_dimension_mappings` | `(question_id, dimension_id)` | Each question mapped to a dimension only once |
| `assessment_sections` | `(assessment_id, display_order)` | Sections uniquely ordered within an assessment |
| `assessment_blueprints` | `(assessment_id, section_id, category_id, difficulty)` | Unique quota per combination (4 partial unique indexes for NULLs) |
| `assessment_attempts` | `(assessment_id, candidate_id)` | **Idempotent** — one attempt per candidate per assessment |
| `attempt_questions` | `(attempt_id, question_id)` | **No duplicate question** in one attempt |
| `attempt_questions` | `(attempt_id, section_id, display_order)` | Unique question ordering within each section |
| `candidate_responses` | `attempt_question_id` | One response per allocated question |
| `assessment_results` | `attempt_id` | One result per attempt |

### CHECK Constraints

| Table | Column | Rule |
|-------|--------|------|
| `users` | `role` | IN ('candidate','admin','reviewer') |
| `questions` | `question_type` | IN ('mcq_single','mcq_multi','likert','sjt') |
| `questions` | `difficulty` | IN ('easy','medium','hard','expert') |
| `questions` | `default_marks` | > 0 |
| `questions` | `negative_marks` | >= 0 |
| `assessments` | `assessment_type` | IN ('technical','psychometric','mixed') |
| `assessment_blueprints` | `question_count` | > 0 |
| `assessment_attempts` | `status` | IN ('created','in_progress','submitted','expired','abandoned') |
| `scoring_dimensions` | `dimension_type` | IN ('psychometric','technical','competency') |
| `candidate_responses` | `likert_value` | BETWEEN 1 AND 5 OR NULL |

---

## 6. Indexes & Justification

| Index Name | Table | Columns | Type | Justification |
|------------|-------|---------|------|---------------|
| `idx_questions_category` | `questions` | `category_id` | BTREE | Blueprint question selection filters by category |
| `idx_questions_difficulty` | `questions` | `difficulty` | BTREE | Blueprint selection also filters by difficulty |
| `idx_questions_archived` | `questions` | `is_archived` | BTREE | Quickly exclude archived questions from allocation |
| `idx_question_options_question` | `question_options` | `question_id` | BTREE | Load all options for a question |
| `idx_qdm_question` | `question_dimension_mappings` | `question_id` | BTREE | Dimension scoring lookup per question |
| `idx_qdm_dimension` | `question_dimension_mappings` | `dimension_id` | BTREE | All questions for a dimension |
| `idx_sections_assessment` | `assessment_sections` | `assessment_id` | BTREE | Load sections when rendering assessment |
| `idx_blueprints_assessment` | `assessment_blueprints` | `assessment_id` | BTREE | Retrieve quotas for attempt allocation |
| `idx_blueprints_category_diff` | `assessment_blueprints` | `(category_id, difficulty)` | BTREE | Join with question pool during allocation |
| `idx_attempts_candidate` | `assessment_attempts` | `candidate_id` | BTREE | Candidate dashboard: "my attempts" |
| `idx_attempts_assessment` | `assessment_attempts` | `assessment_id` | BTREE | Admin: all attempts for an assessment |
| `idx_attempts_status` | `assessment_attempts` | `status` | BTREE | Filter active / expired attempts |
| `idx_aq_attempt` | `attempt_questions` | `attempt_id` | BTREE | Load all questions for an attempt (hot path) |
| `idx_aq_section` | `attempt_questions` | `(attempt_id, section_id)` | BTREE | Load questions for a specific section in an attempt |
| `idx_aq_question` | `attempt_questions` | `question_id` | BTREE | Admin: which attempts used a question |
| `idx_responses_attempt` | `candidate_responses` | `attempt_id` | BTREE | Bulk-fetch all responses on submission |
| `idx_responses_aq` | `candidate_responses` | `attempt_question_id` | BTREE | Upsert single response (unique enforced) |

---

## 7. Normalization

The schema is designed to **3rd Normal Form (3NF)** with two deliberate departures:

### 3NF Compliance

- Every non-key column depends **only on the whole PK** of its table.
- No transitive dependencies between non-key columns.
- Repeated data (category name, dimension name, option text) lives in its own table, referenced by FK.

### Deliberate Departures (Justified)

| Departure | Table | Reason |
|-----------|-------|--------|
| `attempt_id` duplicated in `candidate_responses` | `candidate_responses` | Avoids a JOIN through `attempt_questions` on the hot read-all-responses path; `attempt_question_id` → `attempt_id` is a one-hop FK so the data is not "truly" denormalised |
| `question_snapshot` + `options_snapshot` JSONB in `attempt_questions` | `attempt_questions` | **Intentional snapshot isolation**: freezes question content at allocation time so edits/archiving of source questions never corrupt in-flight or historical attempts |
| `section_scores` + `dimension_scores` JSONB in `assessment_results` | `assessment_results` | Result breakdown structure varies per assessment type; JSONB avoids EAV anti-pattern |

---

## 8. Archiving & Lifecycle Decisions

### Questions

- Setting `questions.is_archived = TRUE` hides a question from future blueprint allocations.
- **Existing `attempt_questions` rows are unaffected** because they hold `question_snapshot` and reference `question_id` (which is never deleted).
- Hard-delete of questions is **not supported** at the schema level — the FK from `attempt_questions` prevents it without CASCADE.

### Assessments

- `assessments.is_archived = TRUE` prevents new attempts being created.
- Existing attempts continue to completion.
- Sections and blueprints are soft-deleted via the parent assessment archive flag; no separate archive flag is needed on sections.

### Attempts

- Status lifecycle: `created → in_progress → submitted | expired | abandoned`
- Once `submitted`, the attempt is immutable (enforced at application layer; schema timestamps provide audit trail).
- The UNIQUE(`assessment_id`, `candidate_id`) constraint means a second `INSERT` on the same pair fails at the DB level, making attempt creation **idempotent** — the application can safely retry on network errors.

### Users

- `users.is_active = FALSE` deactivates an account; existing attempt history is preserved via FK references.
- Hard-delete is restricted by FK references from `assessment_attempts`.

---

*Document version: 0.2-validated | Last updated: 2026-11-26 | Decisions D-01–D-06 approved*

---

## Appendix A — Audit Findings & Fixes (v0.1 → v0.2)

| Fix ID | Severity | Location | Issue | Resolution |
|--------|----------|----------|-------|-----------|
| FIX-01 | Low | schema.sql | `pgcrypto` extension not needed in PG 14+; `gen_random_uuid()` is built-in | Extension reference removed |
| FIX-02 | **Critical** | schema.sql | `assessment_results.total_raw_score` typed as `INTEGER` but net score can be fractional (e.g. 3.25) with negative marking | Changed to `NUMERIC(8,2)` |
| FIX-03 | Medium | schema.sql | No `UNIQUE(question_id, display_order)` on `question_options` — two options could share the same position | Added unique constraint |
| FIX-04 | Medium | schema.sql | No `UNIQUE(attempt_id, section_id, display_order)` on `attempt_questions` — two questions could share a position in one section | Added unique constraint |
| FIX-05 | Low | schema.sql | No `CHECK(total_possible_score > 0)` on `assessment_results` — zero would indicate corrupt data | Added CHECK constraint |
| FIX-06 | **Critical** | schema.sql | `UNIQUE(assessment_id, section_id, category_id, difficulty)` on blueprints fails for NULL columns in PostgreSQL (NULLs are always distinct in unique indexes) — duplicate rows were possible | Replaced with four partial unique indexes covering each NULL combination |
| FIX-07 | Low | schema.sql | `question_snapshot` mandatory field list not documented | Added detailed COMMENT ON COLUMN |
| FIX-08 | **Critical** | schema.sql | No documentation of API-layer security policy preventing exposure of `is_correct` / `likert_value` to candidates | Added SECURITY POLICY header + COMMENTs on all sensitive columns |
| FIX-09 | Medium | schema.sql | `updated_at` columns have no auto-update mechanism documented | Added trigger template + COMMENT ON COLUMN policy note |
| FIX-10 | Low | schema.sql | Header still referenced pending decisions | Updated to reflect all approved decisions |
| SEED-FIX-01 | **Critical** | seed.sql | `total_raw_score` inserted as integer (3) — invalid for NUMERIC column with fractional values | Fixed to 3.25 |
| SEED-FIX-02 | **Critical** | seed.sql | Section 2 score `raw=0` incorrect — Arjun answered Q2 (SQL HAVING) correctly, contributing to section 2 | Fixed: sec2 raw=0.25 (1pt correct − 0.75 negative = 0.25) |
| SEED-FIX-03 | Medium | seed.sql | Percentage was 42.86 (based on wrong totals) | Fixed: 46.43% (3.25/7) |
| SEED-FIX-04 | Low | seed.sql | Grade 'C' inconsistent with 46.43% | Fixed to 'D' |
| SEED-FIX-05 | Low | seed.sql | Blueprint comment said "2 easy questions" for DSA, actual count=1 | Comment corrected |
| SEED-FIX-06 | Low | seed.sql | No attempt in `created` status to demonstrate full lifecycle | Added Rahul's attempt (att004) |
| SEED-FIX-07 | Low | seed.sql | Blueprint bp004 had `difficulty='medium'` but Q5 is `difficulty='hard'` — mismatch | Fixed: bp004 difficulty='hard' |
| SEED-FIX-08 | Low | seed.sql | Snapshot JSON used inconsistent field name `text` instead of `option_text` | Fixed all snapshots to use `option_text` matching actual column name |
| SEED-FIX-09 | **Critical** | seed.sql | Non-hex UUID prefixes (`cat00001`, `q0000001`, `opt00001`, etc.) would fail PostgreSQL `UUID` parsing | Replaced with valid hex prefixes (`10000001`–`e0000001`); 298 UUIDs & 30 JSON literals validated |
