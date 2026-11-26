import { DbAdapter } from '../config/database';
import { AssessmentRepo } from '../repositories/assessmentRepo';
import { AttemptQuestionRow, AttemptRepo, AttemptRow, CandidateResponseRow } from '../repositories/attemptRepo';
import { QuestionRepo } from '../repositories/questionRepo';
import { generateUuid } from '../utils/crypto';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';

export interface CandidateSafeOption {
  id: string;
  option_text: string;
  display_order: number;
}

export interface CandidateSafeQuestion {
  attempt_question_id: string;
  section_id: string;
  section_title: string;
  display_order: number;
  stem: string;
  question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt';
  difficulty: string;
  allocated_marks: number;
  options: CandidateSafeOption[];
  response: {
    selected_option_ids: string[] | null;
    likert_value: number | null;
    is_flagged: boolean;
  } | null;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export class AllocationService {
  private assessmentRepo: AssessmentRepo;
  private attemptRepo: AttemptRepo;
  private questionRepo: QuestionRepo;

  constructor(private db: DbAdapter) {
    this.assessmentRepo = new AssessmentRepo(db);
    this.attemptRepo = new AttemptRepo(db);
    this.questionRepo = new QuestionRepo(db);
  }

  /**
   * Starts or resumes an attempt idempotently.
   * - Repeated start calls return the exact same attempt and allocated questions.
   * - Refresh/reconnect never regenerates the question set.
   * - Archived questions after start do NOT affect stored snapshots.
   */
  async startOrResumeAttempt(assessmentId: string, candidateId: string, meta?: Record<string, unknown>) {
    const assessment = await this.assessmentRepo.findById(assessmentId);
    if (!assessment) {
      throw new NotFoundError('Assessment not found');
    }
    if (Boolean(assessment.is_archived)) {
      throw new BadRequestError('This assessment has been archived and can no longer be started');
    }
    if (!Boolean(assessment.is_published)) {
      throw new BadRequestError('This assessment is not published yet');
    }

    const existing = await this.attemptRepo.findByAssessmentAndCandidate(assessmentId, candidateId);
    if (existing) {
      if (existing.status === 'created') {
        const startedAt = existing.started_at ?? new Date().toISOString();
        const expiresAt = existing.expires_at ?? (
          assessment.total_time_minutes
            ? new Date(new Date(startedAt).getTime() + assessment.total_time_minutes * 60_000).toISOString()
            : null
        );
        await this.db.transaction(async (tx) => {
          const transitioned = await tx.execute(
            `UPDATE assessment_attempts
             SET status = 'in_progress', started_at = $1, expires_at = $2
             WHERE id = $3 AND status = 'created'`,
            [startedAt, expiresAt, existing.id]
          );
          if (transitioned.changes > 0) {
            await this.allocateMissingQuestions(tx, assessmentId, existing.id);
          }
        });
      }
      const refreshed = (await this.attemptRepo.findById(existing.id))!;
      return this.getAttemptPayloadForCandidate(refreshed.id, candidateId);
    }

    // Create attempt + allocate questions atomically inside a transaction
    const attemptId = generateUuid();
    const now = new Date();
    const startedAt = now.toISOString();
    const expiresAt = assessment.total_time_minutes
      ? new Date(now.getTime() + assessment.total_time_minutes * 60_000).toISOString()
      : null;

    await this.db.transaction(async (tx) => {
      const txAttemptRepo = new AttemptRepo(tx);
      const { attempt, created } = await txAttemptRepo.createIdempotent({
        id: attemptId,
        assessment_id: assessmentId,
        candidate_id: candidateId,
        status: 'in_progress',
        started_at: startedAt,
        expires_at: expiresAt,
        meta: meta ? JSON.stringify(meta) : null,
      });

      // If another concurrent request created it first, do NOT allocate duplicate questions
      if (!created) {
        return;
      }
      await this.allocateMissingQuestions(tx, assessmentId, attempt.id);
    });

    const createdAttempt = (await this.attemptRepo.findByAssessmentAndCandidate(assessmentId, candidateId))!;
    return this.getAttemptPayloadForCandidate(createdAttempt.id, candidateId);
  }

  private async allocateMissingQuestions(tx: DbAdapter, assessmentId: string, attemptId: string): Promise<void> {
    const txAttemptRepo = new AttemptRepo(tx);
    const txQuestionRepo = new QuestionRepo(tx);
    const assessment = await new AssessmentRepo(tx).findById(assessmentId);
    if (!assessment) throw new NotFoundError('Assessment not found');
    const { sections, blueprints } = assessment;
    if (sections.length === 0 || blueprints.length === 0) {
      throw new BadRequestError('Assessment configuration is incomplete (missing sections or blueprints)');
    }

    const sectionMap = new Map(sections.map((section) => [section.id, section]));
    const rules = await Promise.all(blueprints.map(async (blueprint) => ({
      blueprint,
      eligibleQuestions: await txQuestionRepo.findEligible(blueprint.category_id, blueprint.difficulty),
    })));
    rules.sort((left, right) => left.eligibleQuestions.length - right.eligibleQuestions.length);

    const existingQuestions = await txAttemptRepo.getAttemptQuestions(attemptId);
    const usedQuestionIds = new Set(existingQuestions.map((question) => question.question_id));
    const existingCountByRule = new Map<string, number>();
    const sectionOrderCounters = new Map<string, number>();

    for (const existingQuestion of existingQuestions) {
      sectionOrderCounters.set(
        existingQuestion.section_id,
        Math.max(sectionOrderCounters.get(existingQuestion.section_id) ?? 0, existingQuestion.display_order)
      );
      const snapshot = JSON.parse(existingQuestion.question_snapshot) as { category_id: string; difficulty: string };
      const matchingRule = rules.find(({ blueprint }) => {
        const targetSectionId = blueprint.section_id ?? sections[0].id;
        return targetSectionId === existingQuestion.section_id &&
          blueprint.category_id === snapshot.category_id &&
          (blueprint.difficulty === null || blueprint.difficulty === snapshot.difficulty) &&
          (existingCountByRule.get(blueprint.id) ?? 0) < blueprint.question_count;
      });
      if (matchingRule) {
        const ruleId = matchingRule.blueprint.id;
        existingCountByRule.set(ruleId, (existingCountByRule.get(ruleId) ?? 0) + 1);
      }
    }

    for (const { blueprint, eligibleQuestions } of rules) {
      if (blueprint.section_id && !sectionMap.has(blueprint.section_id)) {
        throw new BadRequestError('Assessment blueprint references a section outside the assessment');
      }
      const sectionId = blueprint.section_id ?? sections[0].id;
      const section = sectionMap.get(sectionId) ?? sections[0];
      const required = Math.max(0, blueprint.question_count - (existingCountByRule.get(blueprint.id) ?? 0));
      const available = eligibleQuestions.filter((question) => !usedQuestionIds.has(question.id));
      if (available.length < required) {
        throw new BadRequestError(
          `Insufficient eligible questions for blueprint rule: required ${required}, found ${available.length}`
        );
      }

      for (const question of shuffleArray(available).slice(0, required)) {
        usedQuestionIds.add(question.id);
        const displayOrder = (sectionOrderCounters.get(sectionId) ?? 0) + 1;
        sectionOrderCounters.set(sectionId, displayOrder);

        const rawOptions = await txQuestionRepo.getOptions(question.id);
        const orderedOptions = question.question_type === 'likert'
          ? [...rawOptions].sort((left, right) => left.display_order - right.display_order)
          : shuffleArray(rawOptions).map((option, index) => ({ ...option, display_order: index + 1 }));
        const allocatedMarks = blueprint.marks_per_question ?? section.marks_per_question ?? question.default_marks;
        const allocatedNegativeMarks = blueprint.negative_marks !== null && blueprint.negative_marks !== undefined
          ? Number(blueprint.negative_marks)
          : Number(section.negative_marks ?? question.negative_marks ?? 0);

        await txAttemptRepo.insertAttemptQuestion({
          id: generateUuid(),
          attempt_id: attemptId,
          section_id: sectionId,
          question_id: question.id,
          display_order: displayOrder,
          question_snapshot: JSON.stringify({
            id: question.id,
            stem: question.stem,
            question_type: question.question_type,
            difficulty: question.difficulty,
            default_marks: question.default_marks,
            negative_marks: question.negative_marks,
            category_id: question.category_id,
            version: question.version,
          }),
          options_snapshot: JSON.stringify(orderedOptions.map((option) => ({
            id: option.id,
            option_text: option.option_text,
            display_order: option.display_order,
            is_correct: Boolean(option.is_correct),
            likert_value: option.likert_value,
          }))),
          allocated_marks: allocatedMarks,
          allocated_negative_marks: allocatedNegativeMarks,
        });
      }
    }
  }

  /**
   * Returns attempt details + sanitized questions (NO is_correct, NO likert_value, NO negative_marks).
   */
  async getAttemptPayloadForCandidate(attemptId: string, candidateId: string) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) {
      throw new NotFoundError('Attempt not found');
    }
    if (attempt.candidate_id !== candidateId) {
      throw new ForbiddenError('You do not have access to this attempt');
    }

    const assessment = (await this.assessmentRepo.findById(attempt.assessment_id))!;
    const sectionTitleMap = new Map(assessment.sections.map((s) => [s.id, s.title]));
    const aqRows = await this.attemptRepo.getAttemptQuestions(attempt.id);
    const respRows = await this.attemptRepo.getResponses(attempt.id);

    const respByAqId = new Map<string, CandidateResponseRow>();
    for (const r of respRows) {
      respByAqId.set(r.attempt_question_id, r);
    }

    const questions: CandidateSafeQuestion[] = aqRows.map((aq: AttemptQuestionRow) => {
      const qSnap = JSON.parse(aq.question_snapshot) as {
        stem: string;
        question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt';
        difficulty: string;
      };
      const oSnap = JSON.parse(aq.options_snapshot) as Array<{
        id: string;
        option_text: string;
        display_order: number;
      }>;

      const resp = respByAqId.get(aq.id);
      return {
        attempt_question_id: aq.id,
        section_id: aq.section_id,
        section_title: sectionTitleMap.get(aq.section_id) ?? 'Section',
        display_order: aq.display_order,
        stem: qSnap.stem,
        question_type: qSnap.question_type,
        difficulty: qSnap.difficulty,
        allocated_marks: aq.allocated_marks,
        // SECURITY: Only id, option_text, display_order are returned to candidates
        options: oSnap.map((o) => ({
          id: o.id,
          option_text: o.option_text,
          display_order: o.display_order,
        })),
        response: resp
          ? {
              selected_option_ids: resp.selected_option_ids ? JSON.parse(resp.selected_option_ids) : null,
              likert_value: resp.likert_value,
              is_flagged: Boolean(resp.is_flagged),
            }
          : null,
      };
    });

    return {
      attempt: {
        id: attempt.id,
        assessment_id: attempt.assessment_id,
        assessment_title: assessment.title,
        assessment_type: assessment.assessment_type,
        status: attempt.status,
        started_at: attempt.started_at,
        submitted_at: attempt.submitted_at,
        expires_at: attempt.expires_at,
        allow_back_navigation: Boolean(assessment.allow_back_navigation),
        total_time_minutes: assessment.total_time_minutes,
      },
      sections: assessment.sections.map((s) => ({
        id: s.id,
        title: s.title,
        display_order: s.display_order,
        time_limit_minutes: s.time_limit_minutes,
      })),
      questions,
    };
  }

  async saveResponse(
    attemptId: string,
    candidateId: string,
    input: {
      attempt_question_id: string;
      selected_option_ids?: string[] | null;
      likert_value?: number | null;
      is_flagged?: boolean;
    }
  ) {
    const attempt = await this.attemptRepo.findById(attemptId);
    if (!attempt) throw new NotFoundError('Attempt not found');
    if (attempt.candidate_id !== candidateId) throw new ForbiddenError('Access denied');
    if (attempt.status === 'submitted' || attempt.status === 'expired') {
      throw new BadRequestError(`Cannot save response: attempt is already ${attempt.status}`);
    }
    if (attempt.expires_at && new Date(attempt.expires_at).getTime() <= Date.now()) {
      await this.db.execute(
        `UPDATE assessment_attempts SET status = 'expired' WHERE id = $1 AND status = 'in_progress'`,
        [attemptId]
      );
      throw new BadRequestError('Cannot save response: the attempt has expired');
    }

    const aqRows = await this.attemptRepo.getAttemptQuestions(attemptId);
    const targetAq = aqRows.find((q) => q.id === input.attempt_question_id);
    if (!targetAq) {
      throw new NotFoundError('Allocated question not found in this attempt');
    }

    const qSnap = JSON.parse(targetAq.question_snapshot) as { question_type: string };
    const oSnap = JSON.parse(targetAq.options_snapshot) as Array<{ id: string; likert_value: number | null }>;
    const previous = (await this.attemptRepo.getResponses(attemptId)).find((response) => response.attempt_question_id === input.attempt_question_id);
    let likertVal = input.likert_value !== undefined
      ? input.likert_value
      : previous?.likert_value ?? null;
    let selectedIds = input.selected_option_ids !== undefined
      ? input.selected_option_ids
      : previous?.selected_option_ids
        ? JSON.parse(previous.selected_option_ids) as string[]
        : null;

    if (selectedIds) {
      if (new Set(selectedIds).size !== selectedIds.length || selectedIds.some((id) => !oSnap.some((option) => option.id === id))) {
        throw new BadRequestError('Response contains an invalid or duplicate option');
      }
      if ((qSnap.question_type === 'mcq_single' || qSnap.question_type === 'sjt' || qSnap.question_type === 'likert') && selectedIds.length > 1) {
        throw new BadRequestError('This question accepts only one selected option');
      }
    }
    if (qSnap.question_type === 'likert' && likertVal !== null && !oSnap.some((option) => option.likert_value === likertVal)) {
      throw new BadRequestError('Likert response must match an available scale value');
    }
    if (qSnap.question_type !== 'likert' && likertVal !== null) {
      throw new BadRequestError('Likert values are only accepted for Likert questions');
    }

    // If candidate selected an option on a Likert question, derive likert_value from snapshot
    if (qSnap.question_type === 'likert' && selectedIds && selectedIds.length > 0 && likertVal === null) {
      const matched = oSnap.find((o) => o.id === selectedIds![0]);
      if (matched && matched.likert_value !== null) {
        likertVal = matched.likert_value;
      }
    }

    const saved = await this.attemptRepo.upsertResponse({
      id: generateUuid(),
      attempt_id: attemptId,
      attempt_question_id: input.attempt_question_id,
      selected_option_ids: selectedIds,
      likert_value: likertVal,
      is_flagged: input.is_flagged !== undefined ? input.is_flagged : Boolean(previous?.is_flagged),
    });

    return {
      attempt_question_id: saved.attempt_question_id,
      selected_option_ids: saved.selected_option_ids ? JSON.parse(saved.selected_option_ids) : null,
      likert_value: saved.likert_value,
      is_flagged: Boolean(saved.is_flagged),
      updated_at: saved.updated_at,
    };
  }
}
