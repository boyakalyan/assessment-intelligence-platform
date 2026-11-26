import { DbAdapter } from '../config/database';
import { AssessmentRepo } from '../repositories/assessmentRepo';
import { CategoryRepo } from '../repositories/categoryRepo';
import { QuestionRepo } from '../repositories/questionRepo';
import { NotFoundError } from '../utils/errors';

export interface QuotaValidationItem {
  blueprint_id: string;
  section_id: string | null;
  section_title: string | null;
  category_id: string;
  category_name: string;
  difficulty: string | null;
  required_count: number;
  available_count: number;
  shortage: number;
  status: 'ok' | 'insufficient';
  message: string;
}

export interface BlueprintValidationReport {
  assessment_id: string;
  is_valid: boolean;
  total_required: number;
  total_available_for_quotas: number;
  items: QuotaValidationItem[];
  summary: string;
}

export class BlueprintService {
  private assessmentRepo: AssessmentRepo;
  private questionRepo: QuestionRepo;
  private categoryRepo: CategoryRepo;

  constructor(db: DbAdapter) {
    this.assessmentRepo = new AssessmentRepo(db);
    this.questionRepo = new QuestionRepo(db);
    this.categoryRepo = new CategoryRepo(db);
  }

  async validateAssessment(assessmentId: string): Promise<BlueprintValidationReport> {
    const asmt = await this.assessmentRepo.findById(assessmentId);
    if (!asmt) {
      throw new NotFoundError('Assessment not found');
    }

    if (asmt.blueprints.length === 0) {
      return {
        assessment_id: assessmentId,
        is_valid: false,
        total_required: 0,
        total_available_for_quotas: 0,
        items: [],
        summary: 'Assessment has no blueprint quotas configured. Add at least one blueprint rule before publishing.',
      };
    }

    const sectionMap = new Map(asmt.sections.map((s) => [s.id, s.title]));
    const eligibleByRule = await Promise.all(asmt.blueprints.map(async (blueprint) => ({
      blueprint,
      questionIds: (await this.questionRepo.findEligible(blueprint.category_id, blueprint.difficulty)).map((question) => question.id),
    })));
    const allocationOrder = [...eligibleByRule].sort((a, b) => a.questionIds.length - b.questionIds.length);
    const assignedQuestions = new Set<string>();
    const availableQuestions = new Set<string>();
    const allocatedCount = new Map<string, number>();

    for (const rule of allocationOrder) {
      for (const id of rule.questionIds) availableQuestions.add(id);
      const remaining = rule.questionIds.filter((id) => !assignedQuestions.has(id));
      const allocated = Math.min(rule.blueprint.question_count, remaining.length);
      remaining.slice(0, allocated).forEach((id) => assignedQuestions.add(id));
      allocatedCount.set(rule.blueprint.id, allocated);
    }

    const items: QuotaValidationItem[] = [];
    for (const rule of eligibleByRule) {
      const bp = rule.blueprint;
      const cat = await this.categoryRepo.findById(bp.category_id);
      const catName = bp.category_name ?? cat?.name ?? bp.category_id;
      const available = rule.questionIds.length;
      const allocated = allocatedCount.get(bp.id) ?? 0;
      const shortage = bp.question_count - allocated;
      const status = shortage === 0 ? 'ok' : 'insufficient';
      const diffLabel = bp.difficulty ?? 'any difficulty';
      const secTitle = bp.section_id ? sectionMap.get(bp.section_id) ?? 'Unknown Section' : 'Whole Assessment';
      const message = status === 'ok'
        ? `OK: ${bp.question_count} required, ${allocated} available in "${catName}" (${diffLabel}).`
        : `Shortage of ${shortage} question(s) in "${catName}" (${diffLabel}) for section "${secTitle}": requires ${bp.question_count}, only ${allocated} eligible non-archived question(s) available.`;

      items.push({
        blueprint_id: bp.id,
        section_id: bp.section_id,
        section_title: bp.section_id ? secTitle : null,
        category_id: bp.category_id,
        category_name: catName,
        difficulty: bp.difficulty,
        required_count: bp.question_count,
        available_count: available,
        shortage,
        status,
        message,
      });
    }

    const failing = items.filter((i) => i.status === 'insufficient');
    const totalRequired = items.reduce((acc, i) => acc + i.required_count, 0);
    const totalAvailable = availableQuestions.size;

    return {
      assessment_id: assessmentId,
      is_valid: failing.length === 0,
      total_required: totalRequired,
      total_available_for_quotas: totalAvailable,
      items,
      summary:
        failing.length === 0
          ? `All ${items.length} blueprint rule(s) satisfied (${totalRequired} total questions). Ready to publish.`
          : failing.map((f) => f.message).join(' '),
    };
  }
}
