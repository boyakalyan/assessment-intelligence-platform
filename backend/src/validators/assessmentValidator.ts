import { z } from 'zod';

export const assessmentCreateSchema = z.object({
  title: z.string().min(3).max(255),
  description: z.string().max(2000).nullable().optional(),
  assessment_type: z.enum(['technical', 'psychometric', 'mixed']).default('technical'),
  total_time_minutes: z.number().int().positive().nullable().optional(),
  allow_back_navigation: z.boolean().default(true),
  shuffle_questions: z.boolean().default(false),
});

export const assessmentUpdateSchema = assessmentCreateSchema.partial();

export const sectionCreateSchema = z.object({
  title: z.string().min(2).max(100),
  display_order: z.number().int().min(1),
  time_limit_minutes: z.number().int().positive().nullable().optional(),
  marks_per_question: z.number().int().positive().nullable().optional(),
  negative_marks: z.number().min(0).default(0),
  shuffle_questions: z.boolean().default(false),
});

export const sectionUpdateSchema = sectionCreateSchema.partial();

export const blueprintCreateSchema = z.object({
  section_id: z.string().uuid().nullable().optional(),
  category_id: z.string().uuid(),
  difficulty: z.enum(['easy', 'medium', 'hard', 'expert']).nullable().optional(),
  question_count: z.number().int().positive(),
  marks_per_question: z.number().int().positive().nullable().optional(),
  negative_marks: z.number().min(0).nullable().optional(),
});

export const blueprintUpdateSchema = blueprintCreateSchema.partial();
