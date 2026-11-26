import { z } from 'zod';

export const saveResponseSchema = z.object({
  attempt_question_id: z.string().uuid(),
  selected_option_ids: z.array(z.string().uuid()).nullable().optional(),
  likert_value: z.number().int().min(1).max(5).nullable().optional(),
  is_flagged: z.boolean().optional(),
});
