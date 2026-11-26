-- =============================================================================
-- Assessment & Intelligence Platform — SQLite Local Development Schema
-- Anshumat Foundation — FullStack Internship — Assignment 01
--
-- PURPOSE:
--   Mirrors db/schema.sql (PostgreSQL 14+ canonical schema) for local SQLite
--   execution via Node.js built-in node:sqlite when PostgreSQL is unavailable.
--   All 13 mandatory tables, primary keys, foreign keys, check constraints,
--   unique constraints, and partial unique indexes are preserved.
-- =============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
    id              TEXT    NOT NULL PRIMARY KEY,
    email           TEXT    NOT NULL UNIQUE,
    name            TEXT    NOT NULL,
    role            TEXT    NOT NULL DEFAULT 'candidate' CHECK (role IN ('candidate', 'admin', 'reviewer')),
    password_hash   TEXT    NOT NULL,
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS question_categories (
    id          TEXT    NOT NULL PRIMARY KEY,
    parent_id   TEXT    NULL REFERENCES question_categories(id) ON DELETE RESTRICT,
    name        TEXT    NOT NULL UNIQUE,
    type        TEXT    NOT NULL DEFAULT 'topic' CHECK (type IN ('domain', 'topic', 'skill', 'sub_skill')),
    description TEXT    NULL,
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS questions (
    id              TEXT    NOT NULL PRIMARY KEY,
    category_id     TEXT    NOT NULL REFERENCES question_categories(id) ON DELETE RESTRICT,
    stem            TEXT    NOT NULL,
    question_type   TEXT    NOT NULL CHECK (question_type IN ('mcq_single', 'mcq_multi', 'likert', 'sjt')),
    difficulty      TEXT    NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy', 'medium', 'hard', 'expert')),
    default_marks   INTEGER NOT NULL DEFAULT 1 CHECK (default_marks > 0),
    negative_marks  REAL    NOT NULL DEFAULT 0.00 CHECK (negative_marks >= 0),
    is_archived     INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    version         INTEGER NOT NULL DEFAULT 1,
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS question_options (
    id              TEXT    NOT NULL PRIMARY KEY,
    question_id     TEXT    NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    option_text     TEXT    NOT NULL,
    display_order   INTEGER NOT NULL,
    is_correct      INTEGER NOT NULL DEFAULT 0 CHECK (is_correct IN (0, 1)),
    likert_value    INTEGER NULL CHECK (likert_value IS NULL OR (likert_value BETWEEN 1 AND 5)),
    is_archived     INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    CONSTRAINT uq_qopts_question_order UNIQUE (question_id, display_order)
);

CREATE TABLE IF NOT EXISTS scoring_dimensions (
    id              TEXT    NOT NULL PRIMARY KEY,
    name            TEXT    NOT NULL UNIQUE,
    description     TEXT    NULL,
    dimension_type  TEXT    NOT NULL DEFAULT 'technical' CHECK (dimension_type IN ('psychometric', 'technical', 'competency')),
    is_active       INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS question_dimension_mappings (
    id              TEXT    NOT NULL PRIMARY KEY,
    question_id     TEXT    NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    dimension_id    TEXT    NOT NULL REFERENCES scoring_dimensions(id) ON DELETE RESTRICT,
    weight          REAL    NOT NULL DEFAULT 1.00 CHECK (weight > 0),
    reverse_scored  INTEGER NOT NULL DEFAULT 0 CHECK (reverse_scored IN (0, 1)),
    CONSTRAINT uq_qdm_question_dim UNIQUE (question_id, dimension_id)
);

CREATE TABLE IF NOT EXISTS assessments (
    id                      TEXT    NOT NULL PRIMARY KEY,
    title                   TEXT    NOT NULL,
    description             TEXT    NULL,
    assessment_type         TEXT    NOT NULL DEFAULT 'technical' CHECK (assessment_type IN ('technical', 'psychometric', 'mixed')),
    total_time_minutes      INTEGER NULL CHECK (total_time_minutes IS NULL OR total_time_minutes > 0),
    allow_back_navigation   INTEGER NOT NULL DEFAULT 1 CHECK (allow_back_navigation IN (0, 1)),
    shuffle_questions       INTEGER NOT NULL DEFAULT 0 CHECK (shuffle_questions IN (0, 1)),
    is_published            INTEGER NOT NULL DEFAULT 0 CHECK (is_published IN (0, 1)),
    is_archived             INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
    created_at              TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at              TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS assessment_sections (
    id                  TEXT    NOT NULL PRIMARY KEY,
    assessment_id       TEXT    NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    title               TEXT    NOT NULL,
    display_order       INTEGER NOT NULL,
    time_limit_minutes  INTEGER NULL CHECK (time_limit_minutes IS NULL OR time_limit_minutes > 0),
    marks_per_question  INTEGER NULL CHECK (marks_per_question IS NULL OR marks_per_question > 0),
    negative_marks      REAL    NOT NULL DEFAULT 0.00 CHECK (negative_marks >= 0),
    shuffle_questions   INTEGER NOT NULL DEFAULT 0 CHECK (shuffle_questions IN (0, 1)),
    CONSTRAINT uq_asec_order UNIQUE (assessment_id, display_order)
);

CREATE TABLE IF NOT EXISTS assessment_blueprints (
    id                  TEXT    NOT NULL PRIMARY KEY,
    assessment_id       TEXT    NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    section_id          TEXT    NULL REFERENCES assessment_sections(id) ON DELETE CASCADE,
    category_id         TEXT    NOT NULL REFERENCES question_categories(id) ON DELETE RESTRICT,
    difficulty          TEXT    NULL CHECK (difficulty IS NULL OR difficulty IN ('easy','medium','hard','expert')),
    question_count      INTEGER NOT NULL CHECK (question_count > 0),
    marks_per_question  INTEGER NULL CHECK (marks_per_question IS NULL OR marks_per_question > 0),
    negative_marks      REAL    NULL CHECK (negative_marks IS NULL OR negative_marks >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_full
    ON assessment_blueprints (assessment_id, section_id, category_id, difficulty)
    WHERE section_id IS NOT NULL AND difficulty IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_section
    ON assessment_blueprints (assessment_id, category_id, difficulty)
    WHERE section_id IS NULL AND difficulty IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_difficulty
    ON assessment_blueprints (assessment_id, section_id, category_id)
    WHERE section_id IS NOT NULL AND difficulty IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_section_no_diff
    ON assessment_blueprints (assessment_id, category_id)
    WHERE section_id IS NULL AND difficulty IS NULL;

CREATE TABLE IF NOT EXISTS assessment_attempts (
    id              TEXT    NOT NULL PRIMARY KEY,
    assessment_id   TEXT    NOT NULL REFERENCES assessments(id) ON DELETE RESTRICT,
    candidate_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status          TEXT    NOT NULL DEFAULT 'created' CHECK (status IN ('created','in_progress','submitted','expired','abandoned')),
    started_at      TEXT    NULL,
    submitted_at    TEXT    NULL,
    expires_at      TEXT    NULL,
    meta            TEXT    NULL,
    CONSTRAINT uq_att_candidate_assessment UNIQUE (assessment_id, candidate_id)
);

CREATE TABLE IF NOT EXISTS attempt_questions (
    id                          TEXT    NOT NULL PRIMARY KEY,
    attempt_id                  TEXT    NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    section_id                  TEXT    NOT NULL REFERENCES assessment_sections(id) ON DELETE RESTRICT,
    question_id                 TEXT    NOT NULL REFERENCES questions(id) ON DELETE RESTRICT,
    display_order               INTEGER NOT NULL,
    question_snapshot           TEXT    NOT NULL,
    options_snapshot            TEXT    NOT NULL,
    allocated_marks             INTEGER NOT NULL CHECK (allocated_marks > 0),
    allocated_negative_marks    REAL    NOT NULL DEFAULT 0.00 CHECK (allocated_negative_marks >= 0),
    CONSTRAINT uq_aq_attempt_question UNIQUE (attempt_id, question_id),
    CONSTRAINT uq_aq_section_order    UNIQUE (attempt_id, section_id, display_order)
);

CREATE TABLE IF NOT EXISTS candidate_responses (
    id                      TEXT    NOT NULL PRIMARY KEY,
    attempt_id              TEXT    NOT NULL REFERENCES assessment_attempts(id) ON DELETE CASCADE,
    attempt_question_id     TEXT    NOT NULL REFERENCES attempt_questions(id) ON DELETE CASCADE,
    selected_option_ids     TEXT    NULL,
    likert_value            INTEGER NULL CHECK (likert_value IS NULL OR (likert_value BETWEEN 1 AND 5)),
    is_flagged              INTEGER NOT NULL DEFAULT 0 CHECK (is_flagged IN (0, 1)),
    responded_at            TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at              TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT uq_cr_attempt_question UNIQUE (attempt_question_id)
);

CREATE TABLE IF NOT EXISTS assessment_results (
    id                      TEXT    NOT NULL PRIMARY KEY,
    attempt_id              TEXT    NOT NULL REFERENCES assessment_attempts(id) ON DELETE RESTRICT,
    section_scores          TEXT    NOT NULL DEFAULT '{}',
    dimension_scores        TEXT    NOT NULL DEFAULT '{}',
    total_raw_score         REAL    NOT NULL DEFAULT 0.00,
    total_possible_score    INTEGER NOT NULL DEFAULT 0 CHECK (total_possible_score > 0),
    percentage              REAL    NOT NULL DEFAULT 0.00 CHECK (percentage BETWEEN 0 AND 100),
    grade                   TEXT    NULL,
    computed_at             TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    CONSTRAINT uq_ar_attempt UNIQUE (attempt_id)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_questions_category   ON questions (category_id);
CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions (difficulty);
CREATE INDEX IF NOT EXISTS idx_questions_archived   ON questions (is_archived) WHERE is_archived = 0;
CREATE INDEX IF NOT EXISTS idx_qopts_question       ON question_options (question_id);
CREATE INDEX IF NOT EXISTS idx_qdm_question         ON question_dimension_mappings (question_id);
CREATE INDEX IF NOT EXISTS idx_qdm_dimension        ON question_dimension_mappings (dimension_id);
CREATE INDEX IF NOT EXISTS idx_asec_assessment      ON assessment_sections (assessment_id);
CREATE INDEX IF NOT EXISTS idx_bp_assessment        ON assessment_blueprints (assessment_id);
CREATE INDEX IF NOT EXISTS idx_bp_category_diff     ON assessment_blueprints (category_id, difficulty);
CREATE INDEX IF NOT EXISTS idx_att_candidate        ON assessment_attempts (candidate_id);
CREATE INDEX IF NOT EXISTS idx_att_assessment       ON assessment_attempts (assessment_id);
CREATE INDEX IF NOT EXISTS idx_att_status           ON assessment_attempts (status) WHERE status IN ('created', 'in_progress');
CREATE INDEX IF NOT EXISTS idx_aq_attempt           ON attempt_questions (attempt_id);
CREATE INDEX IF NOT EXISTS idx_aq_section           ON attempt_questions (attempt_id, section_id);
CREATE INDEX IF NOT EXISTS idx_aq_question          ON attempt_questions (question_id);
CREATE INDEX IF NOT EXISTS idx_cr_attempt           ON candidate_responses (attempt_id);
CREATE INDEX IF NOT EXISTS idx_cr_aq                ON candidate_responses (attempt_question_id);
