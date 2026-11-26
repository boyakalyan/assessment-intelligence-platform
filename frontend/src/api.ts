export type Role = 'admin' | 'reviewer' | 'candidate'

export interface User {
  id: string
  email: string
  name: string
  role: Role
}

export interface Session {
  token: string
  user: User
}

export interface Category {
  id: string
  parent_id: string | null
  name: string
  type: 'domain' | 'topic' | 'skill' | 'sub_skill'
  description: string | null
  is_active: boolean | number
}

export interface Assessment {
  id: string
  title: string
  description: string | null
  assessment_type: 'technical' | 'psychometric' | 'mixed'
  total_time_minutes: number | null
  allow_back_navigation: boolean | number
  shuffle_questions: boolean | number
  is_published: boolean | number
  is_archived: boolean | number
  sections?: AssessmentSection[]
  blueprints?: Blueprint[]
}

export interface AssessmentSection {
  id: string
  assessment_id: string
  title: string
  display_order: number
  time_limit_minutes: number | null
  marks_per_question: number | null
  negative_marks: number
}

export interface Blueprint {
  id: string
  assessment_id: string
  section_id: string | null
  category_id: string
  category_name?: string
  difficulty: 'easy' | 'medium' | 'hard' | 'expert' | null
  question_count: number
  marks_per_question: number | null
  negative_marks: number | null
}

export interface Question {
  id: string
  category_id: string
  category_name?: string
  stem: string
  question_type: 'mcq_single' | 'mcq_multi' | 'likert' | 'sjt'
  difficulty: 'easy' | 'medium' | 'hard' | 'expert'
  default_marks: number
  negative_marks: number
  is_archived: boolean | number
  options: QuestionOption[]
}

export interface QuestionOption {
  id?: string
  option_text: string
  display_order: number
  is_correct: boolean
  likert_value?: number | null
}

export interface CandidateAttempt {
  id: string
  assessment_id: string
  assessment_title?: string
  assessment_type?: string
  status: 'created' | 'in_progress' | 'submitted' | 'expired' | 'abandoned'
  started_at: string | null
  submitted_at: string | null
  expires_at: string | null
}

export interface AttemptQuestion {
  attempt_question_id: string
  section_id: string
  section_title: string
  display_order: number
  stem: string
  question_type: Question['question_type']
  difficulty: string
  allocated_marks: number
  options: Array<{ id: string; option_text: string; display_order: number }>
  response: {
    selected_option_ids: string[] | null
    likert_value: number | null
    is_flagged: boolean
  } | null
}

export interface AttemptPayload {
  attempt: {
    id: string
    assessment_id: string
    assessment_title: string
    assessment_type: string
    status: CandidateAttempt['status']
    started_at: string | null
    submitted_at: string | null
    expires_at: string | null
    allow_back_navigation: boolean
    total_time_minutes: number | null
  }
  sections: AssessmentSection[]
  questions: AttemptQuestion[]
}

export interface AssessmentResult {
  id: string
  attempt_id: string
  total_raw_score: number
  total_possible_score: number
  percentage: number
  grade: string | null
  performance_summary: string
  psychometric_disclaimer: string | null
  section_scores: Record<string, { title: string; raw: number; possible: number; pct: number }>
  computed_at: string
}

const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api').replace(/\/$/, '')

export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('assessment.token')
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json')
  if (token) headers.set('authorization', `Bearer ${token}`)

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Network request failed'
    throw new ApiError(`Could not reach the API at ${API_BASE}: ${detail}`, 0)
  }

  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new ApiError(body?.error?.message || `Request failed (${response.status})`, response.status)
  }

  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export async function signIn(email: string, password: string, role: 'admin' | 'candidate'): Promise<Session> {
  const session = await request<Session>(`/auth/${role}/login`, {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  })
  localStorage.setItem('assessment.token', session.token)
  localStorage.setItem('assessment.user', JSON.stringify(session.user))
  return session
}

export function signOut(): void {
  localStorage.removeItem('assessment.token')
  localStorage.removeItem('assessment.user')
}

export const jsonBody = (body: unknown): Pick<RequestInit, 'method' | 'body'> => ({
  method: 'POST',
  body: JSON.stringify(body),
})

