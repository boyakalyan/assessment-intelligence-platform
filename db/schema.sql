-- =============================================================================
-- Assessment & Intelligence Platform — Database Schema
-- Anshumat Foundation — FullStack Internship — Assignment 01
-- Version : 0.2-validated
-- Target  : PostgreSQL 14+   ✅ CONFIRMED (D-01 approved 2026-11-26)
--
-- Changes from v0.1-draft → v0.2-validated
--   FIX-01  Removed unnecessary pgcrypto extension; gen_random_uuid() is built-in
--           in PostgreSQL 13+ (pg_catalog). No extension required for PG 14+.
--   FIX-02  total_raw_score changed INTEGER → NUMERIC(8,2) to support fractional
--           scores arising from negative marking (e.g. 3.25 = 4 − 0.75).
--   FIX-03  Added UNIQUE(question_id, display_order) to question_options to
--           prevent ambiguous option ordering within a question.
--   FIX-04  Added UNIQUE(attempt_id, section_id, display_order) to attempt_questions
--           to prevent two questions sharing the same position within a section.
--   FIX-05  Added CHECK(total_possible_score > 0) to assessment_results.
--   FIX-06  Replaced UNIQUE(assessment_id, section_id, category_id, difficulty) on
--           assessment_blueprints with a UNIQUE partial index per NULL handling:
--           PostgreSQL treats NULLs as distinct in multi-column unique constraints,
--           so two rows with section_id=NULL or difficulty=NULL would not conflict.
--           Replaced with four partial unique indexes covering each NULL combination.
--   FIX-07  Added mandatory question_snapshot field documentation in COMMENT.
--   FIX-08  Added API-layer security policy comments: candidate-facing queries must
--           NEVER return is_correct or likert_value from options_snapshot / live tables.
--   FIX-09  Documented updated_at policy: application layer must set updated_at on
--           every UPDATE; a trigger template is provided at the bottom of this file.
--   FIX-10  Approved decisions D-02 through D-06 reflected in header comments.
--
-- Run with:  psql -d <dbname> -f db/schema.sql
--            Then:  psql -d <dbname> -f db/seed.sql
--
-- APPROVED DECISIONS (from review 2026-11-26):
--   D-01  PostgreSQL 14+
--   D-02  One attempt per candidate per assessment. No retakes.
--   D-03  Soft-delete / archive only. No hard deletion.
--   D-04  Application-layer scoring service.
--   D-05  Binary scoring for SJT (one correct option per question).
--   D-06  All-or-nothing scoring for mcq_multi questions.
--
-- SECURITY POLICY (enforced at application layer):
--   Candidate-facing APIs MUST NOT expose:
--     - question_options.is_correct
--     - question_options.likert_value
--     - question_dimension_mappings (weights, reverse_scored)
--     - questions.negative_marks (scoring internals)
--     - attempt_questions.options_snapshot fields: is_correct, likert_value
--   Only assessment_results rows owned by the requesting candidate may be returned.
-- =============================================================================


-- =============================================================================
-- SECTION 1: USERS / CANDIDATES
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
    id              UUID            NOT NULL DEFAULT gen_random_uuid(),
    email           VARCHAR(255)    NOT NULL,
    name            VARCHAR(255)    NOT NULL,
    role            VARCHAR(50)     NOT NULL DEFAULT 'candidate',
    password_hash   TEXT            NOT NULL,
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_users                 PRIMARY KEY (id),
    CONSTRAINT uq_users_email           UNIQUE      (email),
    CONSTRAINT ck_users_role            CHECK       (role IN ('candidate', 'admin', 'reviewer'))
);

COMMENT ON TABLE  users               IS 'Platform users: candidates, admins, and reviewers.';
COMMENT ON COLUMN users.role          IS 'candidate | admin | reviewer';
COMMENT ON COLUMN users.password_hash IS 'bcrypt or argon2id hash — NEVER store plaintext.';
COMMENT ON COLUMN users.is_active     IS 'FALSE = soft-disabled. Historical attempt data is preserved.';
COMMENT ON COLUMN users.updated_at    IS 'Application layer must SET updated_at = NOW() on every UPDATE.';


-- =============================================================================
-- SECTION 2: QUESTION TAXONOMY
-- =============================================================================

CREATE TABLE IF NOT EXISTS question_categories (
    id          UUID            NOT NULL DEFAULT gen_random_uuid(),
    parent_id   UUID            NULL,                        -- Self-referencing; NULL = root node
    name        VARCHAR(100)    NOT NULL,
    type        VARCHAR(50)     NOT NULL DEFAULT 'topic',
    description TEXT            NULL,
    is_active   BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_question_categories       PRIMARY KEY (id),
    CONSTRAINT uq_question_categories_name  UNIQUE      (name),
    CONSTRAINT fk_qcat_parent               FOREIGN KEY (parent_id)
                                            REFERENCES  question_categories(id)
                                            ON DELETE RESTRICT,
    CONSTRAINT ck_qcat_type                 CHECK       (type IN ('domain', 'topic', 'skill', 'sub_skill'))
);

COMMENT ON TABLE  question_categories           IS 'Hierarchical question taxonomy: domain > topic > skill > sub_skill.';
COMMENT ON COLUMN question_categories.parent_id IS 'NULL = root category. Self-referencing FK for unlimited hierarchy depth.';
COMMENT ON COLUMN question_categories.type      IS 'domain | topic | skill | sub_skill';


-- =============================================================================
-- SECTION 3: QUESTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS questions (
    id              UUID            NOT NULL DEFAULT gen_random_uuid(),
    category_id     UUID            NOT NULL,
    stem            TEXT            NOT NULL,
    question_type   VARCHAR(30)     NOT NULL,
    difficulty      VARCHAR(20)     NOT NULL DEFAULT 'medium',
    default_marks   INTEGER         NOT NULL DEFAULT 1,
    negative_marks  NUMERIC(5,2)    NOT NULL DEFAULT 0.00,
    is_archived     BOOLEAN         NOT NULL DEFAULT FALSE,
    version         INTEGER         NOT NULL DEFAULT 1,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_questions             PRIMARY KEY (id),
    CONSTRAINT fk_questions_category    FOREIGN KEY (category_id)
                                        REFERENCES  question_categories(id)
                                        ON DELETE RESTRICT,
    CONSTRAINT ck_questions_type        CHECK       (question_type IN ('mcq_single', 'mcq_multi', 'likert', 'sjt')),
    CONSTRAINT ck_questions_difficulty  CHECK       (difficulty IN ('easy', 'medium', 'hard', 'expert')),
    CONSTRAINT ck_questions_marks       CHECK       (default_marks > 0),
    CONSTRAINT ck_questions_neg_marks   CHECK       (negative_marks >= 0)
);

COMMENT ON TABLE  questions               IS 'Master question library. Supports MCQ (single/multi), Likert, and SJT.';
COMMENT ON COLUMN questions.question_type IS 'mcq_single | mcq_multi | likert | sjt';
COMMENT ON COLUMN questions.difficulty    IS 'easy | medium | hard | expert';
COMMENT ON COLUMN questions.negative_marks IS 'Marks deducted for a wrong answer (D-06: all-or-nothing). 0 = no deduction.';
COMMENT ON COLUMN questions.is_archived   IS 'TRUE = excluded from new attempt allocations. Existing snapshots unaffected.';
COMMENT ON COLUMN questions.version       IS 'Incremented by application on every stem/option content edit. Captured in snapshot.';
COMMENT ON COLUMN questions.updated_at    IS 'Application layer must SET updated_at = NOW() on every UPDATE.';


-- =============================================================================
-- SECTION 4: QUESTION OPTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS question_options (
    id              UUID        NOT NULL DEFAULT gen_random_uuid(),
    question_id     UUID        NOT NULL,
    option_text     TEXT        NOT NULL,
    display_order   INTEGER     NOT NULL,
    is_correct      BOOLEAN     NOT NULL DEFAULT FALSE,
    likert_value    INTEGER     NULL,       -- 1–5 for Likert scales; NULL for MCQ/SJT
    is_archived     BOOLEAN     NOT NULL DEFAULT FALSE,

    CONSTRAINT pk_question_options          PRIMARY KEY (id),
    CONSTRAINT fk_qopts_question            FOREIGN KEY (question_id)
                                            REFERENCES  questions(id)
                                            ON DELETE RESTRICT,
    -- FIX-03: Prevents two options sharing the same position within a question.
    CONSTRAINT uq_qopts_question_order      UNIQUE      (question_id, display_order),
    CONSTRAINT ck_qopts_likert              CHECK       (likert_value IS NULL OR (likert_value BETWEEN 1 AND 5))
);

COMMENT ON TABLE  question_options              IS 'Answer options for a question. Supports MCQ, Likert, and SJT choices.';
COMMENT ON COLUMN question_options.is_correct   IS 'SECURITY: NEVER expose this field to candidates via any API endpoint.';
COMMENT ON COLUMN question_options.likert_value IS 'SECURITY: NEVER expose this field to candidates. Numeric scale value (1–5) used for scoring only.';
COMMENT ON COLUMN question_options.is_archived  IS 'Soft-archive; existing attempt snapshots are unaffected.';


-- =============================================================================
-- SECTION 5: SCORING DIMENSIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS scoring_dimensions (
    id              UUID            NOT NULL DEFAULT gen_random_uuid(),
    name            VARCHAR(100)    NOT NULL,
    description     TEXT            NULL,
    dimension_type  VARCHAR(30)     NOT NULL DEFAULT 'technical',
    is_active       BOOLEAN         NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_scoring_dimensions        PRIMARY KEY (id),
    CONSTRAINT uq_scoring_dimensions_name   UNIQUE      (name),
    CONSTRAINT ck_sd_type                   CHECK       (dimension_type IN ('psychometric', 'technical', 'competency'))
);

COMMENT ON TABLE  scoring_dimensions                IS 'Named scoring axes: psychometric traits, technical skills, competencies.';
COMMENT ON COLUMN scoring_dimensions.dimension_type IS 'psychometric | technical | competency';


-- =============================================================================
-- SECTION 6: QUESTION → DIMENSION MAPPINGS
-- =============================================================================

CREATE TABLE IF NOT EXISTS question_dimension_mappings (
    id              UUID            NOT NULL DEFAULT gen_random_uuid(),
    question_id     UUID            NOT NULL,
    dimension_id    UUID            NOT NULL,
    weight          NUMERIC(5,2)    NOT NULL DEFAULT 1.00,
    reverse_scored  BOOLEAN         NOT NULL DEFAULT FALSE,

    CONSTRAINT pk_qdm               PRIMARY KEY (id),
    CONSTRAINT fk_qdm_question      FOREIGN KEY (question_id)
                                    REFERENCES  questions(id)
                                    ON DELETE RESTRICT,
    CONSTRAINT fk_qdm_dimension     FOREIGN KEY (dimension_id)
                                    REFERENCES  scoring_dimensions(id)
                                    ON DELETE RESTRICT,
    CONSTRAINT uq_qdm_question_dim  UNIQUE      (question_id, dimension_id),
    CONSTRAINT ck_qdm_weight        CHECK       (weight > 0)
);

COMMENT ON TABLE  question_dimension_mappings                IS 'SECURITY: This entire table is internal scoring config. Never expose to candidates.';
COMMENT ON COLUMN question_dimension_mappings.weight         IS 'Score multiplier for this dimension. Default 1.00.';
COMMENT ON COLUMN question_dimension_mappings.reverse_scored IS 'TRUE = apply (max_scale - raw) before multiplying by weight. Used for psychometric Likert items.';


-- =============================================================================
-- SECTION 7: ASSESSMENTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS assessments (
    id                      UUID            NOT NULL DEFAULT gen_random_uuid(),
    title                   VARCHAR(255)    NOT NULL,
    description             TEXT            NULL,
    assessment_type         VARCHAR(30)     NOT NULL DEFAULT 'technical',
    total_time_minutes      INTEGER         NULL,       -- NULL = no overall time limit
    allow_back_navigation   BOOLEAN         NOT NULL DEFAULT TRUE,
    shuffle_questions       BOOLEAN         NOT NULL DEFAULT FALSE,
    is_published            BOOLEAN         NOT NULL DEFAULT FALSE,
    is_archived             BOOLEAN         NOT NULL DEFAULT FALSE,
    created_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_assessments       PRIMARY KEY (id),
    CONSTRAINT ck_assessments_type  CHECK       (assessment_type IN ('technical', 'psychometric', 'mixed')),
    CONSTRAINT ck_assessments_time  CHECK       (total_time_minutes IS NULL OR total_time_minutes > 0)
);

COMMENT ON TABLE  assessments                     IS 'Assessment configuration templates.';
COMMENT ON COLUMN assessments.assessment_type     IS 'technical | psychometric | mixed';
COMMENT ON COLUMN assessments.is_published        IS 'TRUE = visible and accessible to candidates.';
COMMENT ON COLUMN assessments.is_archived         IS 'TRUE = no new attempts may be created. Existing attempts are unaffected (D-03).';
COMMENT ON COLUMN assessments.updated_at          IS 'Application layer must SET updated_at = NOW() on every UPDATE.';


-- =============================================================================
-- SECTION 8: ASSESSMENT SECTIONS
-- =============================================================================

CREATE TABLE IF NOT EXISTS assessment_sections (
    id                  UUID            NOT NULL DEFAULT gen_random_uuid(),
    assessment_id       UUID            NOT NULL,
    title               VARCHAR(100)    NOT NULL,
    display_order       INTEGER         NOT NULL,
    time_limit_minutes  INTEGER         NULL,       -- NULL = no per-section time limit
    marks_per_question  INTEGER         NULL,       -- NULL = use blueprint or question default
    negative_marks      NUMERIC(5,2)    NOT NULL DEFAULT 0.00,
    shuffle_questions   BOOLEAN         NOT NULL DEFAULT FALSE,

    CONSTRAINT pk_assessment_sections   PRIMARY KEY (id),
    CONSTRAINT fk_asec_assessment       FOREIGN KEY (assessment_id)
                                        REFERENCES  assessments(id)
                                        ON DELETE CASCADE,
    CONSTRAINT uq_asec_order            UNIQUE      (assessment_id, display_order),
    CONSTRAINT ck_asec_time             CHECK       (time_limit_minutes IS NULL OR time_limit_minutes > 0),
    CONSTRAINT ck_asec_marks            CHECK       (marks_per_question IS NULL OR marks_per_question > 0),
    CONSTRAINT ck_asec_neg_marks        CHECK       (negative_marks >= 0)
);

COMMENT ON TABLE  assessment_sections                    IS 'Named, ordered sections within an assessment (e.g. Verbal, Numerical, Psychometric).';
COMMENT ON COLUMN assessment_sections.marks_per_question IS 'Section-level marks override. NULL = fall back to blueprint or question default.';
COMMENT ON COLUMN assessment_sections.negative_marks     IS 'Section-level negative marking override. Applied at allocation time.';


-- =============================================================================
-- SECTION 9: ASSESSMENT BLUEPRINTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS assessment_blueprints (
    id                  UUID            NOT NULL DEFAULT gen_random_uuid(),
    assessment_id       UUID            NOT NULL,
    section_id          UUID            NULL,           -- NULL = whole-assessment quota (no-section mode)
    category_id         UUID            NOT NULL,
    difficulty          VARCHAR(20)     NULL,           -- NULL = accept any difficulty from this category
    question_count      INTEGER         NOT NULL,
    marks_per_question  INTEGER         NULL,           -- NULL = inherit from section then question default
    negative_marks      NUMERIC(5,2)    NULL,           -- NULL = inherit from section

    CONSTRAINT pk_blueprints            PRIMARY KEY (id),
    CONSTRAINT fk_bp_assessment         FOREIGN KEY (assessment_id)
                                        REFERENCES  assessments(id)
                                        ON DELETE CASCADE,
    CONSTRAINT fk_bp_section            FOREIGN KEY (section_id)
                                        REFERENCES  assessment_sections(id)
                                        ON DELETE CASCADE,
    CONSTRAINT fk_bp_category           FOREIGN KEY (category_id)
                                        REFERENCES  question_categories(id)
                                        ON DELETE RESTRICT,
    -- NOTE: The old UNIQUE(assessment_id, section_id, category_id, difficulty) is replaced below
    -- with partial indexes (FIX-06) because PostgreSQL treats NULLs as distinct in unique indexes,
    -- meaning two rows with section_id=NULL would not conflict on a standard multi-column unique.
    CONSTRAINT ck_bp_question_count     CHECK       (question_count > 0),
    CONSTRAINT ck_bp_difficulty         CHECK       (difficulty IS NULL OR difficulty IN ('easy','medium','hard','expert')),
    CONSTRAINT ck_bp_marks              CHECK       (marks_per_question IS NULL OR marks_per_question > 0),
    CONSTRAINT ck_bp_neg_marks          CHECK       (negative_marks IS NULL OR negative_marks >= 0)
);

COMMENT ON TABLE  assessment_blueprints            IS 'Quota rules: allocate N questions from category+difficulty per section.';
COMMENT ON COLUMN assessment_blueprints.section_id IS 'NULL = quota applies at whole-assessment level (single-section assessments).';
COMMENT ON COLUMN assessment_blueprints.difficulty IS 'NULL = accept any difficulty from this category.';

-- FIX-06: Four partial unique indexes covering every NULL combination for blueprint uniqueness.
-- Together these replace the broken multi-column unique that allowed NULL duplicates.

-- Case A: section_id IS NOT NULL AND difficulty IS NOT NULL
CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_full
    ON assessment_blueprints (assessment_id, section_id, category_id, difficulty)
    WHERE section_id IS NOT NULL AND difficulty IS NOT NULL;

-- Case B: section_id IS NULL AND difficulty IS NOT NULL
CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_section
    ON assessment_blueprints (assessment_id, category_id, difficulty)
    WHERE section_id IS NULL AND difficulty IS NOT NULL;

-- Case C: section_id IS NOT NULL AND difficulty IS NULL
CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_difficulty
    ON assessment_blueprints (assessment_id, section_id, category_id)
    WHERE section_id IS NOT NULL AND difficulty IS NULL;

-- Case D: section_id IS NULL AND difficulty IS NULL
CREATE UNIQUE INDEX IF NOT EXISTS uq_bp_no_section_no_diff
    ON assessment_blueprints (assessment_id, category_id)
    WHERE section_id IS NULL AND difficulty IS NULL;


-- =============================================================================
-- SECTION 10: ASSESSMENT ATTEMPTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS assessment_attempts (
    id              UUID            NOT NULL DEFAULT gen_random_uuid(),
    assessment_id   UUID            NOT NULL,
    candidate_id    UUID            NOT NULL,
    status          VARCHAR(20)     NOT NULL DEFAULT 'created',
    started_at      TIMESTAMPTZ     NULL,       -- Set when candidate opens first question
    submitted_at    TIMESTAMPTZ     NULL,       -- Set on final submission
    expires_at      TIMESTAMPTZ     NULL,       -- Computed: started_at + assessment time limit
    meta            JSONB           NULL,       -- Extensible: browser UA, IP hash, proctoring flags

    CONSTRAINT pk_attempts                  PRIMARY KEY (id),
    CONSTRAINT fk_att_assessment            FOREIGN KEY (assessment_id)
                                            REFERENCES  assessments(id)
                                            ON DELETE RESTRICT,
    CONSTRAINT fk_att_candidate             FOREIGN KEY (candidate_id)
                                            REFERENCES  users(id)
                                            ON DELETE RESTRICT,
    -- D-02: One attempt per candidate per assessment. No retakes.
    -- Idempotent creation: INSERT ... ON CONFLICT ON CONSTRAINT uq_att_candidate_assessment DO NOTHING
    CONSTRAINT uq_att_candidate_assessment  UNIQUE      (assessment_id, candidate_id),
    CONSTRAINT ck_att_status                CHECK       (status IN ('created','in_progress','submitted','expired','abandoned'))
);

COMMENT ON TABLE  assessment_attempts IS 'One row per candidate-attempt. UNIQUE(assessment_id, candidate_id) enforces one-attempt-per-candidate (D-02) and makes creation idempotent.';
COMMENT ON COLUMN assessment_attempts.status     IS 'Lifecycle: created → in_progress → submitted | expired | abandoned';
COMMENT ON COLUMN assessment_attempts.expires_at IS 'Set by app on first question open: started_at + total_time_minutes. NULL = no time limit.';
COMMENT ON COLUMN assessment_attempts.meta       IS 'Non-queryable extensible bag. If specific fields need querying, promote to columns.';


-- =============================================================================
-- SECTION 11: ATTEMPT QUESTIONS (ALLOCATED & SNAPSHOTTED)
-- =============================================================================

CREATE TABLE IF NOT EXISTS attempt_questions (
    id                          UUID            NOT NULL DEFAULT gen_random_uuid(),
    attempt_id                  UUID            NOT NULL,
    section_id                  UUID            NOT NULL,
    question_id                 UUID            NOT NULL,   -- Live FK retained for admin reporting
    display_order               INTEGER         NOT NULL,   -- Position within the section
    question_snapshot           JSONB           NOT NULL,
    options_snapshot            JSONB           NOT NULL,
    allocated_marks             INTEGER         NOT NULL,
    allocated_negative_marks    NUMERIC(5,2)    NOT NULL DEFAULT 0.00,

    CONSTRAINT pk_attempt_questions     PRIMARY KEY (id),
    CONSTRAINT fk_aq_attempt            FOREIGN KEY (attempt_id)
                                        REFERENCES  assessment_attempts(id)
                                        ON DELETE CASCADE,
    CONSTRAINT fk_aq_section            FOREIGN KEY (section_id)
                                        REFERENCES  assessment_sections(id)
                                        ON DELETE RESTRICT,
    CONSTRAINT fk_aq_question           FOREIGN KEY (question_id)
                                        REFERENCES  questions(id)
                                        ON DELETE RESTRICT,
    -- Prevents duplicate question allocation within a single attempt.
    CONSTRAINT uq_aq_attempt_question   UNIQUE      (attempt_id, question_id),
    -- FIX-04: Prevents two questions sharing the same position within a section.
    CONSTRAINT uq_aq_section_order      UNIQUE      (attempt_id, section_id, display_order),
    CONSTRAINT ck_aq_marks              CHECK       (allocated_marks > 0),
    CONSTRAINT ck_aq_neg_marks          CHECK       (allocated_negative_marks >= 0)
);

COMMENT ON TABLE  attempt_questions IS 'Frozen question set for an attempt. Snapshots preserve content integrity after allocation.';

COMMENT ON COLUMN attempt_questions.question_snapshot IS
'REQUIRED FIELDS in snapshot JSON object:
  id              (UUID)    — question PK
  stem            (text)    — question text shown to candidate
  question_type   (text)    — mcq_single | mcq_multi | likert | sjt
  difficulty      (text)    — easy | medium | hard | expert
  default_marks   (int)     — base marks (overridden by allocated_marks)
  negative_marks  (numeric) — deduction per wrong answer
  category_id     (UUID)    — for admin reporting
  version         (int)     — snapshot version for audit
SECURITY: question_snapshot is safe to serve to candidates as-is (no scoring metadata).';

COMMENT ON COLUMN attempt_questions.options_snapshot IS
'REQUIRED FIELDS per option in snapshot JSON array:
  id            (UUID)   — option PK (used to record candidate selection)
  option_text   (text)   — text shown to candidate
  display_order (int)    — rendering order
  likert_value  (int|null) — SECURITY: MUST be stripped before serving to candidates
  is_correct    (bool)   — SECURITY: MUST be stripped before serving to candidates
Scoring service reads from this snapshot; candidate API serves a filtered copy.';

COMMENT ON COLUMN attempt_questions.allocated_marks          IS 'Resolved mark value: blueprint → section override → question default. Frozen at allocation.';
COMMENT ON COLUMN attempt_questions.allocated_negative_marks IS 'Resolved negative mark deduction. Frozen at allocation. Applied per D-06 (all-or-nothing).';


-- =============================================================================
-- SECTION 12: CANDIDATE RESPONSES
-- =============================================================================

CREATE TABLE IF NOT EXISTS candidate_responses (
    id                      UUID            NOT NULL DEFAULT gen_random_uuid(),
    attempt_id              UUID            NOT NULL,   -- Denormalised for fast bulk-fetch on submission
    attempt_question_id     UUID            NOT NULL,
    selected_option_ids     JSONB           NULL,       -- JSON array of option UUIDs; NULL = not answered
    likert_value            INTEGER         NULL,       -- 1–5 for Likert questions; NULL for MCQ/SJT
    is_flagged              BOOLEAN         NOT NULL DEFAULT FALSE,
    responded_at            TIMESTAMPTZ     NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_candidate_responses   PRIMARY KEY (id),
    CONSTRAINT fk_cr_attempt            FOREIGN KEY (attempt_id)
                                        REFERENCES  assessment_attempts(id)
                                        ON DELETE CASCADE,
    CONSTRAINT fk_cr_attempt_question   FOREIGN KEY (attempt_question_id)
                                        REFERENCES  attempt_questions(id)
                                        ON DELETE CASCADE,
    -- One response row per allocated question. Use UPSERT (INSERT ... ON CONFLICT ... DO UPDATE)
    -- to save/update a candidate's answer mid-attempt.
    CONSTRAINT uq_cr_attempt_question   UNIQUE      (attempt_question_id),
    CONSTRAINT ck_cr_likert_value       CHECK       (likert_value IS NULL OR (likert_value BETWEEN 1 AND 5))
);

COMMENT ON TABLE  candidate_responses IS 'One response row per allocated question. Use INSERT ... ON CONFLICT ... DO UPDATE SET to save mid-attempt answers idempotently.';
COMMENT ON COLUMN candidate_responses.selected_option_ids IS 'JSON array of option UUID strings. Single element for mcq_single; multiple for mcq_multi. NULL = question skipped.';
COMMENT ON COLUMN candidate_responses.likert_value        IS 'Candidate''s Likert scale response (1–5). NULL for MCQ and SJT questions.';
COMMENT ON COLUMN candidate_responses.is_flagged          IS 'Candidate-side review/bookmark flag. Not an admin moderation flag.';
COMMENT ON COLUMN candidate_responses.updated_at          IS 'Application layer must SET updated_at = NOW() on every UPSERT update.';


-- =============================================================================
-- SECTION 13: ASSESSMENT RESULTS
-- =============================================================================

CREATE TABLE IF NOT EXISTS assessment_results (
    id                      UUID            NOT NULL DEFAULT gen_random_uuid(),
    attempt_id              UUID            NOT NULL,
    section_scores          JSONB           NOT NULL DEFAULT '{}',
    dimension_scores        JSONB           NOT NULL DEFAULT '{}',
    -- FIX-02: Changed INTEGER → NUMERIC(8,2) to support fractional net scores from negative marking.
    -- Example: 4 marks earned − 0.75 negative = 3.25 net score.
    total_raw_score         NUMERIC(8,2)    NOT NULL DEFAULT 0.00,
    total_possible_score    INTEGER         NOT NULL DEFAULT 0,
    percentage              NUMERIC(5,2)    NOT NULL DEFAULT 0.00,
    grade                   VARCHAR(30)     NULL,
    computed_at             TIMESTAMPTZ     NOT NULL DEFAULT NOW(),

    CONSTRAINT pk_assessment_results    PRIMARY KEY (id),
    CONSTRAINT fk_ar_attempt            FOREIGN KEY (attempt_id)
                                        REFERENCES  assessment_attempts(id)
                                        ON DELETE RESTRICT,
    CONSTRAINT uq_ar_attempt            UNIQUE      (attempt_id),
    CONSTRAINT ck_ar_percentage         CHECK       (percentage BETWEEN 0 AND 100),
    -- FIX-05: total_possible_score must be positive (a zero would indicate a corrupt blueprint).
    CONSTRAINT ck_ar_possible_score     CHECK       (total_possible_score > 0)
);

COMMENT ON TABLE  assessment_results IS 'Pre-computed scoring result per attempt. UNIQUE(attempt_id) = one result per attempt. Computed by app-layer scoring service (D-04).';
COMMENT ON COLUMN assessment_results.section_scores   IS 'JSON: { "<section_id>": { "raw": N.NN, "possible": N, "pct": N.NN } }';
COMMENT ON COLUMN assessment_results.dimension_scores IS 'JSON: { "<dimension_id>": { "raw": N.NN, "weighted": N.NN, "band": "High|Medium|Low" } }';
COMMENT ON COLUMN assessment_results.total_raw_score  IS 'Net score after negative marking. NUMERIC(8,2) supports fractional values (e.g. 3.25).';


-- =============================================================================
-- INDEXES
-- =============================================================================

-- questions: blueprint allocation filters by category, difficulty, and archived status
CREATE INDEX IF NOT EXISTS idx_questions_category   ON questions (category_id);
CREATE INDEX IF NOT EXISTS idx_questions_difficulty  ON questions (difficulty);
CREATE INDEX IF NOT EXISTS idx_questions_archived    ON questions (is_archived)
    WHERE is_archived = FALSE;   -- Partial index: only non-archived (the allocation query hot path)

-- question_options: load all options for a given question
CREATE INDEX IF NOT EXISTS idx_qopts_question        ON question_options (question_id);

-- question_dimension_mappings: scoring lookup
CREATE INDEX IF NOT EXISTS idx_qdm_question          ON question_dimension_mappings (question_id);
CREATE INDEX IF NOT EXISTS idx_qdm_dimension         ON question_dimension_mappings (dimension_id);

-- assessment_sections: load sections when rendering assessment config
CREATE INDEX IF NOT EXISTS idx_asec_assessment       ON assessment_sections (assessment_id);

-- assessment_blueprints: load quotas for allocation
CREATE INDEX IF NOT EXISTS idx_bp_assessment         ON assessment_blueprints (assessment_id);
CREATE INDEX IF NOT EXISTS idx_bp_category_diff      ON assessment_blueprints (category_id, difficulty);

-- assessment_attempts: candidate dashboard and admin reporting
CREATE INDEX IF NOT EXISTS idx_att_candidate         ON assessment_attempts (candidate_id);
CREATE INDEX IF NOT EXISTS idx_att_assessment        ON assessment_attempts (assessment_id);
CREATE INDEX IF NOT EXISTS idx_att_status            ON assessment_attempts (status)
    WHERE status IN ('created', 'in_progress');   -- Partial: only active attempts need fast lookup

-- attempt_questions: hot read path — load all questions for an attempt
CREATE INDEX IF NOT EXISTS idx_aq_attempt            ON attempt_questions (attempt_id);
CREATE INDEX IF NOT EXISTS idx_aq_section            ON attempt_questions (attempt_id, section_id);
CREATE INDEX IF NOT EXISTS idx_aq_question           ON attempt_questions (question_id);

-- candidate_responses: bulk-fetch all responses on submission
CREATE INDEX IF NOT EXISTS idx_cr_attempt            ON candidate_responses (attempt_id);
CREATE INDEX IF NOT EXISTS idx_cr_aq                 ON candidate_responses (attempt_question_id);


-- =============================================================================
-- UPDATED_AT TRIGGER TEMPLATE
-- (FIX-09: Application must set updated_at. Install this trigger for auto-maintenance.)
-- Uncomment and run if you want DB-level updated_at management:
-- =============================================================================

/*
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_questions_updated_at
    BEFORE UPDATE ON questions
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_assessments_updated_at
    BEFORE UPDATE ON assessments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_candidate_responses_updated_at
    BEFORE UPDATE ON candidate_responses
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
*/


-- =============================================================================
-- END OF SCHEMA  v0.2-validated
-- =============================================================================
