import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { ArrowLeft, ArrowRight, Check, Clock3, Flag, LogOut, Save, Send, ShieldCheck } from 'lucide-react'
import { type Assessment, type AssessmentResult, type AttemptPayload, type CandidateAttempt, type User, request } from './api'

function formatTime(seconds: number) {
  const safe = Math.max(0, seconds)
  return `${String(Math.floor(safe / 3600)).padStart(2, '0')}:${String(Math.floor((safe % 3600) / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`
}

export default function CandidateWorkspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [attempts, setAttempts] = useState<CandidateAttempt[]>([])
  const [payload, setPayload] = useState<AttemptPayload | null>(null)
  const [result, setResult] = useState<AssessmentResult | null>(null)
  const [page, setPage] = useState<'home' | 'test' | 'result'>('home')
  const [current, setCurrent] = useState(0)
  const [now, setNow] = useState(Date.now())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [failedSaveCount, setFailedSaveCount] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const failedSaveIds = useRef(new Set<string>())
  const pendingSaves = useRef(0)
  const submitLock = useRef(false)

  const deadline = useMemo(() => {
    if (!payload) return null
    if (payload.attempt.expires_at) return Date.parse(payload.attempt.expires_at)
    if (payload.attempt.started_at && payload.attempt.total_time_minutes) return Date.parse(payload.attempt.started_at) + payload.attempt.total_time_minutes * 60_000
    return null
  }, [payload])
  const secondsRemaining = deadline === null ? null : Math.max(0, Math.ceil((deadline - now) / 1000))

  const loadHome = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [available, history] = await Promise.all([
        request<Assessment[]>('/assessments'),
        request<CandidateAttempt[]>('/attempts'),
      ])
      setAssessments(available)
      setAttempts(history)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load assessments')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadHome() }, [loadHome])
  useEffect(() => {
    if (page !== 'test') return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [page])

  const finishAttempt = useCallback(async (confirmSubmit: boolean) => {
    if (!payload || submitLock.current) return
    const confirmation = failedSaveIds.current.size > 0 ? 'Some answers failed to save. Submit the saved answers anyway?' : 'Submit this assessment now? Your answers will be scored by the platform.'
    if (confirmSubmit && !window.confirm(confirmation)) return
    submitLock.current = true
    setSubmitting(true)
    setError('')
    try {
      await saveQueue.current
      const scored = await request<AssessmentResult>(`/attempts/${payload.attempt.id}/submit`, { method: 'POST' })
      setResult(scored)
      setPage('result')
      setAttempts((previous) => previous.map((attempt) => attempt.id === payload.attempt.id ? { ...attempt, status: 'submitted', submitted_at: new Date().toISOString() } : attempt))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Submission failed. Your saved answers remain available.')
      submitLock.current = false
    } finally {
      setSubmitting(false)
    }
  }, [payload])

  useEffect(() => {
    if (page === 'test' && secondsRemaining === 0 && !submitting) void finishAttempt(false)
  }, [page, secondsRemaining, submitting, finishAttempt])

  function resetAttemptState() {
    submitLock.current = false
    failedSaveIds.current.clear()
    setFailedSaveCount(0)
  }

  async function begin(assessmentId: string) {
    setError('')
    setLoading(true)
    try {
      const next = await request<AttemptPayload>(`/assessments/${assessmentId}/attempts`, { method: 'POST' })
      resetAttemptState()
      setPayload(next)
      setCurrent(0)
      setNow(Date.now())
      setPage('test')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start this assessment')
    } finally {
      setLoading(false)
    }
  }

  async function resume(attemptId: string) {
    setError('')
    setLoading(true)
    try {
      const next = await request<AttemptPayload>(`/attempts/${attemptId}`)
      resetAttemptState()
      setPayload(next)
      setCurrent(0)
      setNow(Date.now())
      setPage('test')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not resume this assessment')
    } finally {
      setLoading(false)
    }
  }

  async function showResult(attemptId: string) {
    setError('')
    setLoading(true)
    try {
      const next = await request<AssessmentResult>(`/attempts/${attemptId}/result`)
      setResult(next)
      setPage('result')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Result is not available yet')
    } finally {
      setLoading(false)
    }
  }

  function updateResponse(questionIndex: number, selectedOptionIds: string[], flagged: boolean) {
    if (!payload) return
    const question = payload.questions[questionIndex]
    const response = { selected_option_ids: selectedOptionIds, likert_value: null, is_flagged: flagged }
    setPayload((previous) => previous ? ({ ...previous, questions: previous.questions.map((item, index) => index === questionIndex ? { ...item, response } : item) }) : previous)
    pendingSaves.current += 1
    setSaving(true)
    saveQueue.current = saveQueue.current.then(async () => {
      const saved = await request<{ selected_option_ids: string[] | null; likert_value: number | null; is_flagged: boolean }>(`/attempts/${payload.attempt.id}/responses`, {
        method: 'PATCH',
        body: JSON.stringify({ attempt_question_id: question.attempt_question_id, selected_option_ids: selectedOptionIds, is_flagged: flagged }),
      })
      setPayload((previous) => previous ? ({ ...previous, questions: previous.questions.map((item) => item.attempt_question_id === question.attempt_question_id ? { ...item, response: saved } : item) }) : previous)
      failedSaveIds.current.delete(question.attempt_question_id)
      setFailedSaveCount(failedSaveIds.current.size)
      if (failedSaveIds.current.size === 0) setError((currentError) => currentError.startsWith('Answer save failed') ? '' : currentError)
    }).catch((reason: unknown) => {
      failedSaveIds.current.add(question.attempt_question_id)
      setFailedSaveCount(failedSaveIds.current.size)
      setError(reason instanceof Error ? `Answer save failed: ${reason.message}` : 'Answer save failed')
    }).finally(() => {
      pendingSaves.current -= 1
      setSaving(pendingSaves.current > 0)
    })
  }

  function chooseOption(questionIndex: number, optionId: string) {
    const question = payload?.questions[questionIndex]
    if (!question) return
    const old = question.response?.selected_option_ids ?? []
    const selected = question.question_type === 'mcq_multi'
      ? old.includes(optionId) ? old.filter((id) => id !== optionId) : [...old, optionId]
      : [optionId]
    updateResponse(questionIndex, selected, Boolean(question.response?.is_flagged))
  }

  function toggleFlag(questionIndex: number) {
    const question = payload?.questions[questionIndex]
    if (!question) return
    updateResponse(questionIndex, question.response?.selected_option_ids ?? [], !question.response?.is_flagged)
  }

  async function returnHome() {
    setPage('home')
    setPayload(null)
    setResult(null)
    await loadHome()
  }

  if (loading) return <div className="standalone-loading"><span className="brand-mark">A</span><p>Loading your workspace…</p></div>
  if (page === 'test' && payload) {
    const question = payload.questions[current]
    const selected = question?.response?.selected_option_ids ?? []
    const answeredCount = payload.questions.filter((item) => (item.response?.selected_option_ids?.length ?? 0) > 0).length
    const pct = payload.questions.length ? Math.round((answeredCount / payload.questions.length) * 100) : 0
    const canNavigateBackward = payload.attempt.allow_back_navigation
    return <main className="test-shell">
      <header className="test-topbar"><button className="test-brand" onClick={() => void returnHome()}><span className="brand-mark">A</span><span>Anshumat<span className="brand-sub">ASSESSMENT PLATFORM</span></span></button><div className="test-title"><strong>{payload.attempt.assessment_title}</strong><small>{question?.section_title ?? 'Assessment'}</small></div><div className={secondsRemaining !== null && secondsRemaining < 300 ? 'timer timer-warning' : 'timer'}><Clock3 size={18} /><div><small>TIME LEFT</small><strong>{secondsRemaining === null ? 'No limit' : formatTime(secondsRemaining)}</strong></div></div></header>
      {error && <div role="alert" className="alert alert-error test-alert">{error}</div>}
      <div className="test-progress">
  <span style={{ width: `${pct}%` }} />
</div>
      <div className="test-layout"><section className="test-question-area"><div className="test-meta"><span>QUESTION {current + 1} <span className="muted">/ {payload.questions.length}</span></span><span>{question?.allocated_marks} marks</span></div><h1>{question?.stem}</h1><p className="answer-hint">{question?.question_type === 'mcq_multi' ? 'Select all correct answers.' : question?.question_type === 'likert' ? 'Choose the response that best reflects your view.' : 'Choose one answer.'}</p><div className="answer-list">{question?.options.map((option, index) => {
          const isSelected = selected.includes(option.id)
          const multi = question.question_type === 'mcq_multi'
          return <button key={option.id} className={isSelected ? 'answer-option selected' : 'answer-option'} onClick={() => chooseOption(current, option.id)}><span className={multi ? 'answer-marker checkbox-marker' : 'answer-marker'}>{isSelected ? <Check size={16} /> : String.fromCharCode(65 + index)}</span><span>{option.option_text}</span></button>
        })}</div><div className="test-controls"><button className="button button-secondary" disabled={current === 0 || !canNavigateBackward} onClick={() => setCurrent((index) => Math.max(0, index - 1))}><ArrowLeft size={17} />Previous</button><button className={question?.response?.is_flagged ? 'button button-flagged' : 'button button-secondary'} onClick={() => toggleFlag(current)}><Flag size={16} />{question?.response?.is_flagged ? 'Flagged for review' : 'Mark for review'}</button>{current < payload.questions.length - 1 ? <button className="button button-primary" onClick={() => setCurrent((index) => Math.min(payload.questions.length - 1, index + 1))}>Next<ArrowRight size={17} /></button> : <button className="button button-primary" disabled={submitting} onClick={() => void finishAttempt(true)}><Send size={16} />{submitting ? 'Submitting…' : 'Submit assessment'}</button>}</div><div className="save-indicator"><span className={saving ? 'save-dot saving' : failedSaveCount > 0 ? 'save-dot save-error' : 'save-dot'} />{saving ? 'Saving response…' : failedSaveCount > 0 ? `${failedSaveCount} response(s) failed to save. Retry before leaving.` : 'Responses saved to your attempt'}</div></section>
        <aside className="question-nav"><div className="panel-heading"><div><h3>Question navigator</h3><p>{answeredCount} of {payload.questions.length} answered</p></div></div><div className="question-grid">{payload.questions.map((item, index) => <button key={item.attempt_question_id} aria-label={`Question ${index + 1}${item.response?.is_flagged ? ', flagged' : ''}`} className={`question-number ${index === current ? 'current' : ''} ${(item.response?.selected_option_ids?.length ?? 0) > 0 ? 'answered' : ''} ${item.response?.is_flagged ? 'flagged' : ''}`} onClick={() => { if (canNavigateBackward || index >= current) setCurrent(index) }} disabled={!canNavigateBackward && index < current}>{index + 1}</button>)}</div><div className="legend"><span><i className="legend-answered" />Answered</span><span><i className="legend-flag" />Review</span></div><button className="button button-secondary full-button" disabled={submitting} onClick={() => void finishAttempt(true)}><Send size={16} />Submit assessment</button></aside></div>
    </main>
  }
  if (page === 'result' && result) return <ResultView result={result} onHome={() => void returnHome()} />

  return <div className="candidate-shell"><header className="candidate-topbar"><button className="test-brand" onClick={() => setPage('home')}><span className="brand-mark">A</span><span>Anshumat<span className="brand-sub">ASSESSMENT PLATFORM</span></span></button><div className="candidate-account"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>Candidate</small></div><button className="icon-button" onClick={onSignOut} aria-label="Sign out"><LogOut size={18} /></button></div></header><main className="candidate-main">{error && <div role="alert" className="alert alert-error">{error}</div>}<div className="candidate-welcome"><div><span className="eyebrow">CANDIDATE PORTAL</span><h1>Welcome back, {user.name.split(' ')[0]}</h1><p className="muted">Your assessments and progress, all in one place.</p></div><div className="secure-note"><ShieldCheck size={18} /><span>Secure assessment environment</span></div></div><section className="assessment-section"><div className="panel-heading"><div><h2>Available assessments</h2><p>Start a new assessment or resume where you left off.</p></div><button className="icon-button" aria-label="Refresh" onClick={() => void loadHome()}>↻</button></div><div className="candidate-assessment-grid">{assessments.map((assessment) => {
      const attempt = attempts.find((item) => item.assessment_id === assessment.id)
      const active = attempt?.status === 'in_progress' || attempt?.status === 'created'
      return <article className="assessment-card" key={assessment.id}><div className="assessment-card-top"><span className="assessment-type">{assessment.assessment_type}</span><span className="assessment-icon"><Check size={18} /></span></div><h3>{assessment.title}</h3><p>{assessment.description || 'Complete this assessment to share your skills and profile with the team.'}</p><div className="assessment-facts"><span><Clock3 size={15} />{assessment.total_time_minutes ? `${assessment.total_time_minutes} min` : 'Untimed'}</span><span>{attempt ? attempt.status === 'created' ? 'Ready to start' : attempt.status.replace('_', ' ') : 'Not started'}</span></div>{active ? <button className="button button-primary full-button" onClick={() => attempt.status === 'created' ? void begin(assessment.id) : void resume(attempt.id)}>{attempt.status === 'created' ? 'Start assessment' : 'Resume assessment'}<ArrowRight size={16} /></button> : attempt?.status === 'submitted' ? <button className="button button-secondary full-button" onClick={() => void showResult(attempt.id)}>View result<ArrowRight size={16} /></button> : attempt ? <button className="button button-secondary full-button" disabled>{attempt.status === 'expired' ? 'Attempt expired' : 'Assessment unavailable'}</button> : <button className="button button-primary full-button" onClick={() => { if (window.confirm('Before you begin: your answers save automatically, the timer cannot be paused, and submission is final. Start this assessment?')) void begin(assessment.id) }}>Review instructions & start<ArrowRight size={16} /></button>}</article>
    })}</div>{assessments.length === 0 && <div className="panel"><div className="empty-state"><span className="empty-mark">—</span><p>No published assessments are available right now.</p></div></div>}</section><section className="assessment-section history-section"><div className="panel-heading"><div><h2>Recent attempts</h2><p>Resume active tests or review submitted assessments.</p></div></div><div className="attempt-list">{attempts.map((attempt) => <div className="attempt-row" key={attempt.id}><div className="row-icon"><Save size={17} /></div><div className="row-main"><strong>{attempt.assessment_title ?? 'Assessment'}</strong><small>{attempt.started_at ? `Started ${new Date(attempt.started_at).toLocaleString()}` : 'Not started'}</small></div><span className={`pill ${attempt.status === 'submitted' ? 'pill-green' : attempt.status === 'in_progress' ? 'pill-blue' : 'pill-neutral'}`}>{attempt.status === 'created' ? 'Ready to start' : attempt.status.replace('_', ' ')}</span>{attempt.status === 'submitted' && <button className="text-button" onClick={() => void showResult(attempt.id)}>Result →</button>}</div>)}{attempts.length === 0 && <p className="muted">Your attempts will appear here.</p>}</div></section></main></div>
}

function ResultView({ result, onHome }: { result: AssessmentResult; onHome: () => void }) {
  const percentage = Math.max(0, Math.min(100, Number(result.percentage)))
  return <main className="result-shell"><button className="text-button back-link" onClick={onHome}><ArrowLeft size={16} />Back to dashboard</button><section className="result-card"><div className="result-check"><Check size={30} /></div><span className="eyebrow">ASSESSMENT COMPLETE</span><h1>Your result</h1><p>{result.performance_summary}</p><div className="score-ring" style={{ '--score': `${percentage}%` } as CSSProperties}><div><strong>{percentage.toFixed(0)}%</strong><span>overall score</span></div></div><div className="result-metrics"><div><small>Score</small><strong>{result.total_raw_score} / {result.total_possible_score}</strong></div><div><small>Grade</small><strong>{result.grade ?? '—'}</strong></div><div><small>Submitted</small><strong>{new Date(result.computed_at).toLocaleDateString()}</strong></div></div>{result.psychometric_disclaimer && <p className="disclaimer">{result.psychometric_disclaimer}</p>}<button className="button button-primary" onClick={onHome}>Return to dashboard<ArrowRight size={17} /></button></section></main>
}



