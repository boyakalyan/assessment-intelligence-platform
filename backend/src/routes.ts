import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { getDb } from './config/database';
import { requireAuth, requireRole, AuthenticatedRequest } from './middleware/auth';
import { validateBody } from './middleware/validate';
import { AssessmentRepo } from './repositories/assessmentRepo';
import { AttemptRepo } from './repositories/attemptRepo';
import { CategoryRepo } from './repositories/categoryRepo';
import { DimensionRepo } from './repositories/dimensionRepo';
import { QuestionRepo } from './repositories/questionRepo';
import { ResultRepo } from './repositories/resultRepo';
import { UserRepo } from './repositories/userRepo';
import { AllocationService } from './services/allocationService';
import { AuthService } from './services/authService';
import { BlueprintService } from './services/blueprintService';
import { ScoringService } from './services/scoringService';
import {
  assessmentCreateSchema,
  assessmentUpdateSchema,
  blueprintCreateSchema,
  blueprintUpdateSchema,
  sectionCreateSchema,
  sectionUpdateSchema,
} from './validators/assessmentValidator';
import { saveResponseSchema } from './validators/attemptValidator';
import { loginSchema, registerCandidateSchema } from './validators/authValidator';
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  dimensionCreateSchema,
  questionCreateSchema,
  questionUpdateSchema,
} from './validators/questionValidator';
import { BadRequestError, ForbiddenError, NotFoundError } from './utils/errors';
import { generateUuid } from './utils/crypto';

type AsyncHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

function asyncHandler(handler: AsyncHandler) {
  return (req: Request, res: Response, next: NextFunction): void => {
    void handler(req, res, next).catch(next);
  };
}

function idParam(req: Request, key = 'id'): string {
  const value = req.params[key];
  if (typeof value !== 'string' || value.length === 0) throw new BadRequestError(`Missing ${key}`);
  return value;
}

function parseBoolean(value: unknown): boolean {
  return value === 'true' || value === true;
}

function getUserId(req: AuthenticatedRequest): string {
  if (!req.user) throw new BadRequestError('Authenticated user is required');
  return req.user.sub;
}

function prepareQuestionInput(
  body: z.infer<typeof questionCreateSchema>
) {
  return {
    ...body,
    id: generateUuid(),
    options: body.options.map((option: z.infer<typeof import('./validators/questionValidator').questionOptionInputSchema>) => ({
      ...option,
      id: option.id ?? generateUuid(),
      likert_value: option.likert_value ?? null,
    })),
    dimension_mappings: body.dimension_mappings.map((mapping: z.infer<typeof import('./validators/questionValidator').questionDimensionInputSchema>) => ({
      ...mapping,
      id: generateUuid(),
    })),
  };
}

function prepareQuestionPatch(body: z.infer<typeof questionUpdateSchema>) {
  return {
    ...body,
    options: body.options?.map((option: z.infer<typeof import('./validators/questionValidator').questionOptionInputSchema>) => ({
      ...option,
      id: option.id ?? generateUuid(),
      likert_value: option.likert_value ?? null,
    })),
    dimension_mappings: body.dimension_mappings?.map((mapping: z.infer<typeof import('./validators/questionValidator').questionDimensionInputSchema>) => ({
      ...mapping,
      id: generateUuid(),
    })),
  };
}

export function createApiRouter(): Router {
  const router = Router();
  const db = getDb();
  const authService = new AuthService(db);
  const categoryRepo = new CategoryRepo(db);
  const dimensionRepo = new DimensionRepo(db);
  const questionRepo = new QuestionRepo(db);
  const assessmentRepo = new AssessmentRepo(db);
  const attemptRepo = new AttemptRepo(db);
  const resultRepo = new ResultRepo(db);
  const userRepo = new UserRepo(db);
  const blueprintService = new BlueprintService(db);
  const allocationService = new AllocationService(db);
  const scoringService = new ScoringService(db);

  router.post('/auth/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
    res.json(await authService.login(req.body.email, req.body.password));
  }));
  router.post('/auth/register', validateBody(registerCandidateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await authService.registerCandidate(req.body));
  }));
  router.post('/auth/admin/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
    const result = await authService.login(req.body.email, req.body.password);
    if (result.user.role !== 'admin') throw new ForbiddenError('Admin credentials are required');
    res.json(result);
  }));
  router.post('/auth/candidate/login', validateBody(loginSchema), asyncHandler(async (req, res) => {
    const result = await authService.login(req.body.email, req.body.password);
    if (result.user.role !== 'candidate') throw new ForbiddenError('Candidate credentials are required');
    res.json(result);
  }));
  router.get('/auth/me', requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
    const user = await userRepo.findById(getUserId(req));
    if (!user || !user.is_active) throw new NotFoundError('Active user not found');
    res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
  }));

  const admin = [requireAuth, requireRole('admin')];
  const staff = [requireAuth, requireRole('admin', 'reviewer')];

  router.get('/admin/categories', ...admin, asyncHandler(async (req, res) => {
    res.json(await categoryRepo.list(parseBoolean(req.query.include_inactive)));
  }));
  router.post('/admin/categories', ...admin, validateBody(categoryCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await categoryRepo.create({
      id: generateUuid(),
      parent_id: req.body.parent_id ?? null,
      name: req.body.name,
      type: req.body.type,
      description: req.body.description ?? null,
    }));
  }));
  router.patch('/admin/categories/:id', ...admin, validateBody(categoryUpdateSchema), asyncHandler(async (req, res) => {
    const result = await categoryRepo.update(idParam(req), req.body);
    if (!result) throw new NotFoundError('Category not found');
    res.json(result);
  }));
  router.get('/admin/dimensions', ...admin, asyncHandler(async (_req, res) => {
    res.json(await dimensionRepo.list());
  }));
  router.post('/admin/dimensions', ...admin, validateBody(dimensionCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await dimensionRepo.create({
      id: generateUuid(),
      name: req.body.name,
      description: req.body.description ?? null,
      dimension_type: req.body.dimension_type,
    }));
  }));

  router.get('/admin/questions', ...admin, asyncHandler(async (req, res) => {
    res.json(await questionRepo.list({
      category_id: typeof req.query.category_id === 'string' ? req.query.category_id : undefined,
      difficulty: typeof req.query.difficulty === 'string' ? req.query.difficulty : undefined,
      question_type: typeof req.query.question_type === 'string' ? req.query.question_type : undefined,
      search: typeof req.query.search === 'string' ? req.query.search : undefined,
      include_archived: parseBoolean(req.query.include_archived),
    }));
  }));
  router.post('/admin/questions', ...admin, validateBody(questionCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await questionRepo.createWithDetails(prepareQuestionInput(req.body)));
  }));
  router.get('/admin/questions/:id', ...admin, asyncHandler(async (req, res) => {
    const question = await questionRepo.findById(idParam(req));
    if (!question) throw new NotFoundError('Question not found');
    res.json(question);
  }));
  router.patch('/admin/questions/:id', ...admin, validateBody(questionUpdateSchema), asyncHandler(async (req, res) => {
    const id = idParam(req);
    const existing = await questionRepo.findById(id);
    if (!existing) throw new NotFoundError('Question not found');
    questionCreateSchema.parse({
      ...existing,
      ...req.body,
      options: req.body.options ?? existing.options,
      dimension_mappings: req.body.dimension_mappings ?? existing.dimension_mappings,
    });
    const question = await questionRepo.updateWithDetails(id, prepareQuestionPatch(req.body));
    if (!question) throw new NotFoundError('Question not found');
    res.json(question);
  }));
  router.patch('/admin/questions/:id/archive', ...admin, asyncHandler(async (req, res) => {
    const archived = await questionRepo.setArchived(idParam(req), req.body?.is_archived !== false);
    if (!archived) throw new NotFoundError('Question not found');
    res.json(archived);
  }));

  router.get('/admin/assessments', ...admin, asyncHandler(async (req, res) => {
    const assessments = await assessmentRepo.list({
      includeArchived: parseBoolean(req.query.include_archived),
    });
    res.json(assessments);
  }));
  router.post('/admin/assessments', ...admin, validateBody(assessmentCreateSchema), asyncHandler(async (req, res) => {
    res.status(201).json(await assessmentRepo.create({
      id: generateUuid(),
      title: req.body.title,
      description: req.body.description ?? null,
      assessment_type: req.body.assessment_type,
      total_time_minutes: req.body.total_time_minutes ?? null,
      allow_back_navigation: req.body.allow_back_navigation,
      shuffle_questions: req.body.shuffle_questions,
    }));
  }));
  router.get('/admin/assessments/:id', ...admin, asyncHandler(async (req, res) => {
    const assessment = await assessmentRepo.findById(idParam(req));
    if (!assessment) throw new NotFoundError('Assessment not found');
    res.json(assessment);
  }));
  router.patch('/admin/assessments/:id', ...admin, validateBody(assessmentUpdateSchema), asyncHandler(async (req, res) => {
    const assessment = await assessmentRepo.update(idParam(req), req.body);
    if (!assessment) throw new NotFoundError('Assessment not found');
    res.json(assessment);
  }));
  router.post('/admin/assessments/:id/archive', ...admin, asyncHandler(async (req, res) => {
    const assessment = await assessmentRepo.update(idParam(req), { is_archived: true, is_published: false });
    if (!assessment) throw new NotFoundError('Assessment not found');
    res.json(assessment);
  }));
  router.post('/admin/assessments/:id/sections', ...admin, validateBody(sectionCreateSchema), asyncHandler(async (req, res) => {
    const assessmentId = idParam(req);
    if (!(await assessmentRepo.findById(assessmentId))) throw new NotFoundError('Assessment not found');
    res.status(201).json(await assessmentRepo.addSection({
      id: generateUuid(),
      assessment_id: assessmentId,
      title: req.body.title,
      display_order: req.body.display_order,
      time_limit_minutes: req.body.time_limit_minutes ?? null,
      marks_per_question: req.body.marks_per_question ?? null,
      negative_marks: req.body.negative_marks,
      shuffle_questions: req.body.shuffle_questions,
    }));
  }));
  router.patch('/admin/sections/:id', ...admin, validateBody(sectionUpdateSchema), asyncHandler(async (req, res) => {
    const section = await db.queryOne<{ id: string }>('SELECT id FROM assessment_sections WHERE id = $1', [idParam(req)]);
    if (!section) throw new NotFoundError('Section not found');
    const patch = req.body;
    const fields = ['title', 'display_order', 'time_limit_minutes', 'marks_per_question', 'negative_marks', 'shuffle_questions'];
    const assignments: string[] = [];
    const params: unknown[] = [];
    for (const field of fields) {
      if (patch[field] !== undefined) {
        params.push(patch[field]);
        assignments.push(`${field} = $${params.length}`);
      }
    }
    if (assignments.length) {
      params.push(idParam(req));
      await db.execute(`UPDATE assessment_sections SET ${assignments.join(', ')} WHERE id = $${params.length}`, params);
    }
    res.json(await db.queryOne('SELECT * FROM assessment_sections WHERE id = $1', [idParam(req)]));
  }));
  router.post('/admin/assessments/:id/blueprints', ...admin, validateBody(blueprintCreateSchema), asyncHandler(async (req, res) => {
    const assessmentId = idParam(req);
    const assessment = await assessmentRepo.findById(assessmentId);
    if (!assessment) throw new NotFoundError('Assessment not found');
    if (req.body.section_id && !assessment.sections.some((section) => section.id === req.body.section_id)) {
      throw new BadRequestError('Blueprint section must belong to this assessment');
    }
    res.status(201).json(await assessmentRepo.addBlueprint({
      id: generateUuid(),
      assessment_id: assessmentId,
      section_id: req.body.section_id ?? null,
      category_id: req.body.category_id,
      difficulty: req.body.difficulty ?? null,
      question_count: req.body.question_count,
      marks_per_question: req.body.marks_per_question ?? null,
      negative_marks: req.body.negative_marks ?? null,
    }));
  }));
  router.patch('/admin/blueprints/:id', ...admin, validateBody(blueprintUpdateSchema), asyncHandler(async (req, res) => {
    const id = idParam(req);
    const blueprint = await db.queryOne<{ id: string; assessment_id: string; section_id: string | null }>(
      'SELECT id, assessment_id, section_id FROM assessment_blueprints WHERE id = $1',
      [id]
    );
    if (!blueprint) throw new NotFoundError('Blueprint not found');
    if (req.body.section_id) {
      const section = await db.queryOne<{ id: string }>(
        'SELECT id FROM assessment_sections WHERE id = $1 AND assessment_id = $2',
        [req.body.section_id, blueprint.assessment_id]
      );
      if (!section) throw new BadRequestError('Blueprint section must belong to its assessment');
    }
    const patch = req.body;
    const fields = ['section_id', 'category_id', 'difficulty', 'question_count', 'marks_per_question', 'negative_marks'];
    const assignments: string[] = [];
    const params: unknown[] = [];
    for (const field of fields) {
      if (patch[field] !== undefined) {
        params.push(patch[field]);
        assignments.push(`${field} = $${params.length}`);
      }
    }
    if (assignments.length) {
      params.push(id);
      await db.execute(`UPDATE assessment_blueprints SET ${assignments.join(', ')} WHERE id = $${params.length}`, params);
    }
    res.json(await db.queryOne('SELECT * FROM assessment_blueprints WHERE id = $1', [id]));
  }));
  router.get('/admin/assessments/:id/blueprint-validation', ...admin, asyncHandler(async (req, res) => {
    res.json(await blueprintService.validateAssessment(idParam(req)));
  }));
  router.post('/admin/assessments/:id/publish', ...admin, asyncHandler(async (req, res) => {
    const report = await blueprintService.validateAssessment(idParam(req));
    if (!report.is_valid) throw new BadRequestError('Assessment cannot be published until blueprint shortages are resolved', report);
    const assessment = await assessmentRepo.update(idParam(req), { is_published: true });
    if (!assessment) throw new NotFoundError('Assessment not found');
    res.json({ assessment, blueprint_validation: report });
  }));

  router.get('/admin/candidates', ...admin, asyncHandler(async (_req, res) => {
    res.json(await userRepo.listCandidates());
  }));
  router.patch('/admin/candidates/:id/status', ...admin, asyncHandler(async (req, res) => {
    if (typeof req.body?.is_active !== 'boolean') throw new BadRequestError('is_active must be a boolean');
    const user = await userRepo.findById(idParam(req));
    if (!user || user.role !== 'candidate') throw new NotFoundError('Candidate not found');
    await userRepo.setActive(user.id, req.body.is_active);
    res.json({ id: user.id, is_active: req.body.is_active });
  }));
  router.get('/admin/attempts', ...staff, asyncHandler(async (req, res) => {
    res.json(await attemptRepo.listAll({
      assessment_id: typeof req.query.assessment_id === 'string' ? req.query.assessment_id : undefined,
      status: typeof req.query.status === 'string' ? req.query.status : undefined,
    }));
  }));
  router.get('/admin/results', ...staff, asyncHandler(async (_req, res) => {
    res.json(await resultRepo.listAllWithDetails());
  }));

  router.get('/assessments', requireAuth, requireRole('candidate'), asyncHandler(async (_req, res) => {
    res.json(await assessmentRepo.list({ publishedOnly: true }));
  }));
  router.get('/attempts', requireAuth, requireRole('candidate'), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await attemptRepo.listByCandidate(getUserId(req)));
  }));
  router.post('/assessments/:id/attempts', requireAuth, requireRole('candidate'), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.status(201).json(await allocationService.startOrResumeAttempt(idParam(req), getUserId(req)));
  }));
  router.get('/attempts/:id', requireAuth, requireRole('candidate'), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await allocationService.getAttemptPayloadForCandidate(idParam(req), getUserId(req)));
  }));
  router.patch('/attempts/:id/responses', requireAuth, requireRole('candidate'), validateBody(saveResponseSchema), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await allocationService.saveResponse(idParam(req), getUserId(req), req.body));
  }));
  router.post('/attempts/:id/submit', requireAuth, requireRole('candidate'), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await scoringService.submitAndScore(idParam(req), getUserId(req)));
  }));
  router.get('/attempts/:id/result', requireAuth, requireRole('candidate'), asyncHandler(async (req: AuthenticatedRequest, res) => {
    res.json(await scoringService.getResultForCandidate(idParam(req), getUserId(req)));
  }));

  return router;
}
