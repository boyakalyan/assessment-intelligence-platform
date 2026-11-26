import { z } from 'zod';

export const categoryCreateSchema = z.object({
  parent_id: z.string().uuid().nullable().optional(),
  name: z.string().min(2).max(100),
  type: z.enum(['domain', 'topic', 'skill', 'sub_skill']).default('topic'),
  description: z.string().max(1000).nullable().optional(),
});

export const categoryUpdateSchema = categoryCreateSchema.partial().extend({
  is_active: z.boolean().optional(),
});

export const dimensionCreateSchema = z.object({
  name: z.string().min(2).max(100),
  description: z.string().max(1000).nullable().optional(),
  dimension_type: z.enum(['psychometric', 'technical', 'competency']).default('technical'),
});

export const questionOptionInputSchema = z.object({
  id: z.string().uuid().optional(),
  option_text: z.string().min(1),
  display_order: z.number().int().min(1),
  is_correct: z.boolean().default(false),
  likert_value: z.number().int().min(1).max(5).nullable().optional(),
});

export const questionDimensionInputSchema = z.object({
  dimension_id: z.string().uuid(),
  weight: z.number().positive().default(1),
  reverse_scored: z.boolean().default(false),
});

const questionBaseSchema = z.object({
  category_id: z.string().uuid(),
  stem: z.string().min(5),
  question_type: z.enum(['mcq_single', 'mcq_multi', 'likert', 'sjt']),
  difficulty: z.enum(['easy', 'medium', 'hard', 'expert']).default('medium'),
  default_marks: z.number().int().positive().default(1),
  negative_marks: z.number().min(0).default(0),
  options: z.array(questionOptionInputSchema).min(2),
  dimension_mappings: z.array(questionDimensionInputSchema).optional().default([]),
});

export const questionCreateSchema = questionBaseSchema.superRefine((question, ctx) => {
  const correctCount = question.options.filter((option) => option.is_correct).length;
  const optionOrders = question.options.map((option) => option.display_order);
  if (new Set(optionOrders).size !== optionOrders.length) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Option display orders must be unique' });
  }
  if ((question.question_type === 'mcq_single' || question.question_type === 'sjt') && correctCount !== 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Single-answer and SJT questions require exactly one correct option' });
  }
  if (question.question_type === 'mcq_multi' && correctCount < 1) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Multiple-answer questions require at least one correct option' });
  }
  if (question.question_type === 'likert') {
    const values = question.options.map((option) => option.likert_value);
    if (correctCount > 0 || values.some((value) => value === undefined || value === null)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Likert options require scale values and must not be marked correct' });
    } else if (new Set(values).size !== values.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['options'], message: 'Likert scale values must be unique' });
    }
  }
  if (question.question_type === 'sjt' && question.negative_marks !== 0) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['negative_marks'], message: 'SJT questions do not support negative marking' });
  }
});

export const questionUpdateSchema = questionBaseSchema.partial();
