import { useEffect, useState, type FormEvent } from 'react'
import { Archive, BarChart3, BookOpen, Check, ChevronDown, CirclePlus, ClipboardList, LayoutDashboard, LogOut, Pencil, Search, Users } from 'lucide-react'
import { type Assessment, type Blueprint, type Category, type Question, type User, request } from './api'

type Page = 'overview' | 'assessments' | 'questions' | 'candidates' | 'results'
type Candidate = { id: string; email: string; name: string; is_active: boolean | number }
type ResultRow = { id: string; assessment_title: string; candidate_name: string; candidate_email: string; percentage: number; grade: string | null; total_raw_score: number; total_possible_score: number; computed_at: string }
type AttemptRow = { id: string; status: string }
type AssessmentConfig = Assessment & { sections: NonNullable<Assessment['sections']>; blueprints: Blueprint[] }

const nav: Array<{ id: Page; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assessments', label: 'Assessments', icon: ClipboardList },
  { id: 'questions', label: 'Question bank', icon: BookOpen },
  { id: 'candidates', label: 'Candidates', icon: Users },
  { id: 'results', label: 'Results', icon: BarChart3 },
]
const bool = (value: boolean | number | undefined) => Boolean(value)

export default function AdminWorkspace({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const [page, setPage] = useState<Page>('overview')
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [results, setResults] = useState<ResultRow[]>([])
  const [attempts, setAttempts] = useState<AttemptRow[]>([])
  const [selectedAssessment, setSelectedAssessment] = useState<AssessmentConfig | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [blueprintReport, setBlueprintReport] = useState<Record<string, unknown> | null>(null)

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const [asmt, qs, cats, people, scores, attemptRows] = await Promise.all([
        request<Assessment[]>('/admin/assessments'),
        request<Question[]>('/admin/questions'),
        request<Category[]>('/admin/categories'),
        request<Candidate[]>('/admin/candidates'),
        request<ResultRow[]>('/admin/results'),
        request<AttemptRow[]>('/admin/attempts'),
      ])
      setAssessments(asmt)
      setQuestions(qs)
      setCategories(cats)
      setCandidates(people)
      setResults(scores)
      setAttempts(attemptRows)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load administration data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadData() }, [])

  async function runAction(action: () => Promise<void>, successMessage: string) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      await action()
      setNotice(successMessage)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The requested action failed')
    } finally {
      setSaving(false)
    }
  }

  async function openAssessment(id: string) {
    setError('')
    setNotice('')
    try {
      const detail = await request<AssessmentConfig>(`/admin/assessments/${id}`)
      setSelectedAssessment(detail)
      setBlueprintReport(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load assessment details')
    }
  }

  const title = nav.find((item) => item.id === page)?.label ?? 'Overview'

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home" onClick={(event) => { event.preventDefault(); setPage('overview') }}>
          <span className="brand-mark">A</span><span>Anshumat<span className="brand-sub">ASSESSMENT PLATFORM</span></span>
        </a>
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Administration">
          {nav.map(({ id, label, icon: Icon }) => <button key={id} aria-label={label} title={label} className={page === id ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(id); setSelectedAssessment(null); setError(''); setNotice('') }}><Icon size={18} /><span>{label}</span>{id === 'results' && results.length > 0 && <span className="nav-count">{results.length}</span>}</button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="profile"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>Administrator</small></div></div>
          <button className="nav-item signout" onClick={onSignOut}><LogOut size={18} />Sign out</button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar"><div><span className="eyebrow">ANSHUMAT FOUNDATION / ADMIN</span><h1>{title}</h1></div><div className="topbar-right"><span className="live-dot">{loading ? 'Connecting API' : error ? 'API attention' : 'Live data'}</span><button className="icon-button" aria-label="Refresh data" onClick={() => void loadData()}><ChevronDown size={18} className="refresh-icon" /></button><button className="icon-button" aria-label="Sign out" onClick={onSignOut}><LogOut size={17} /></button></div></header>
        <section className="content-area">
          {error && <div role="alert" className="alert alert-error">{error}</div>}
          {notice && <div role="status" className="alert alert-success"><Check size={17} />{notice}</div>}
          {loading ? <div className="loading-card">Loading live platform data…</div> : <>
            {page === 'overview' && <Overview assessments={assessments} questions={questions} candidates={candidates} results={results} attempts={attempts} onNavigate={setPage} />}
            {page === 'assessments' && <AssessmentPage assessments={assessments} categories={categories} selected={selectedAssessment} report={blueprintReport} saving={saving} onOpen={openAssessment} onClose={() => setSelectedAssessment(null)} onCreated={async () => { await loadData() }} onReloadSelected={async (id) => { await openAssessment(id); await loadData() }} onReport={setBlueprintReport} onRun={runAction} />}
            {page === 'questions' && <QuestionPage questions={questions} categories={categories} search={search} onSearch={setSearch} saving={saving} onRun={runAction} onReload={loadData} />}
            {page === 'candidates' && <CandidatePage candidates={candidates} saving={saving} onRun={runAction} onReload={loadData} />}
            {page === 'results' && <ResultsPage results={results} />}
          </>}
        </section>
      </main>
    </div>
  )
}

function Overview({ assessments, questions, candidates, results, attempts, onNavigate }: { assessments: Assessment[]; questions: Question[]; candidates: Candidate[]; results: ResultRow[]; attempts: AttemptRow[]; onNavigate: (page: Page) => void }) {
  const published = assessments.filter((assessment) => bool(assessment.is_published) && !bool(assessment.is_archived)).length
  const average = results.length ? Math.round(results.reduce((sum, result) => sum + Number(result.percentage), 0) / results.length) : 0
  return <>
    <div className="welcome-row"><div><h2>Good to see you</h2><p className="muted">A live view of your assessment programme.</p></div><button className="button button-primary" onClick={() => onNavigate('assessments')}><CirclePlus size={17} />Create assessment</button></div>
    <div className="metric-grid">
      <Metric label="Total assessments" value={assessments.length} detail={`${published} currently published`} icon={<ClipboardList />} />
      <Metric label="Question bank" value={questions.length} detail="Active questions available" icon={<BookOpen />} />
      <Metric label="Candidates" value={candidates.length} detail={`${candidates.filter((candidate) => bool(candidate.is_active)).length} active accounts`} icon={<Users />} />
      <Metric label="Average score" value={`${average}%`} detail={`${results.length} scored submissions`} icon={<BarChart3 />} />
    </div>
    <div className="content-grid">
      <section className="panel"><div className="panel-heading"><div><h3>Recent assessments</h3><p>Manage your published and draft assessments</p></div><button className="text-button" onClick={() => onNavigate('assessments')}>View all <span aria-hidden="true">→</span></button></div>
        {assessments.slice(0, 5).map((assessment) => <div className="list-row" key={assessment.id}><div className="row-icon"><ClipboardList size={18} /></div><div className="row-main"><strong>{assessment.title}</strong><small>{assessment.assessment_type} · {assessment.total_time_minutes ?? 'Untimed'} min</small></div><span className={bool(assessment.is_published) ? 'pill pill-green' : 'pill pill-neutral'}>{bool(assessment.is_published) ? 'Published' : 'Draft'}</span></div>)}
        {!assessments.length && <Empty text="No assessments yet. Create one to begin." />}
      </section>
      <section className="panel"><div className="panel-heading"><div><h3>Activity snapshot</h3><p>Attempts across the platform</p></div></div><div className="activity-stat"><span>All attempts</span><strong>{attempts.length}</strong></div><div className="activity-stat"><span>Submitted</span><strong>{attempts.filter((attempt) => attempt.status === 'submitted').length}</strong></div><div className="activity-stat"><span>In progress</span><strong>{attempts.filter((attempt) => attempt.status === 'in_progress').length}</strong></div><button className="button button-secondary full-button" onClick={() => onNavigate('results')}>Review results <span aria-hidden="true">→</span></button></section>
    </div>
  </>
}

function Metric({ label, value, detail, icon }: { label: string; value: string | number; detail: string; icon: React.ReactNode }) {
  return <article className="metric-card"><div className="metric-top"><span>{label}</span><span className="metric-icon">{icon}</span></div><strong className="metric-value">{value}</strong><small>{detail}</small></article>
}

function AssessmentPage({ assessments, categories, selected, report, saving, onOpen, onClose, onCreated, onReloadSelected, onReport, onRun }: { assessments: Assessment[]; categories: Category[]; selected: AssessmentConfig | null; report: Record<string, unknown> | null; saving: boolean; onOpen: (id: string) => Promise<void>; onClose: () => void; onCreated: () => Promise<void>; onReloadSelected: (id: string) => Promise<void>; onReport: (report: Record<string, unknown> | null) => void; onRun: (action: () => Promise<void>, successMessage: string) => Promise<void> }) {
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [assessmentType, setAssessmentType] = useState<Assessment['assessment_type']>('technical')
  const [minutes, setMinutes] = useState('60')
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editMinutes, setEditMinutes] = useState('60')
  const [editType, setEditType] = useState<Assessment['assessment_type']>('technical')
  const [allowBack, setAllowBack] = useState(true)
  const [shuffle, setShuffle] = useState(true)
  const [sectionTitle, setSectionTitle] = useState('General section')
  const [blueprintCategory, setBlueprintCategory] = useState('')
  const [blueprintSection, setBlueprintSection] = useState('')
  const [blueprintDifficulty, setBlueprintDifficulty] = useState('')
  const [questionCount, setQuestionCount] = useState('1')
  const [marks, setMarks] = useState('1')
  const [negative, setNegative] = useState('0')

  useEffect(() => {
    if (!selected) return
    setEditTitle(selected.title)
    setEditDescription(selected.description ?? '')
    setEditMinutes(String(selected.total_time_minutes ?? 60))
    setEditType(selected.assessment_type)
    setAllowBack(bool(selected.allow_back_navigation))
    setShuffle(bool(selected.shuffle_questions))
  }, [selected?.id])

  async function createAssessment(event: FormEvent) {
    event.preventDefault()
    await onRun(async () => {
      await request<Assessment>('/admin/assessments', { method: 'POST', body: JSON.stringify({ title, description: description || null, assessment_type: assessmentType, total_time_minutes: Number(minutes), allow_back_navigation: true, shuffle_questions: true }) })
      setTitle(''); setDescription(''); setCreateOpen(false)
      await onCreated()
    }, 'Assessment created. Configure sections and blueprint before publishing.')
  }

  async function saveAssessment(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    await onRun(async () => {
      await request(`/admin/assessments/${selected.id}`, { method: 'PATCH', body: JSON.stringify({ title: editTitle, description: editDescription || null, assessment_type: editType, total_time_minutes: Number(editMinutes), allow_back_navigation: allowBack, shuffle_questions: shuffle }) })
      await onReloadSelected(selected.id)
    }, 'Assessment settings saved.')
  }

  async function addSection(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    await onRun(async () => {
      await request(`/admin/assessments/${selected.id}/sections`, { method: 'POST', body: JSON.stringify({ title: sectionTitle, display_order: selected.sections.length + 1, time_limit_minutes: null, marks_per_question: Number(marks), negative_marks: Number(negative), shuffle_questions: true }) })
      await onReloadSelected(selected.id)
    }, 'Section added to assessment.')
  }

  async function addBlueprint(event: FormEvent) {
    event.preventDefault()
    if (!selected) return
    await onRun(async () => {
      await request(`/admin/assessments/${selected.id}/blueprints`, { method: 'POST', body: JSON.stringify({ category_id: blueprintCategory, section_id: blueprintSection || null, difficulty: blueprintDifficulty || null, question_count: Number(questionCount), marks_per_question: Number(marks), negative_marks: Number(negative) }) })
      await onReloadSelected(selected.id)
    }, 'Blueprint requirement added.')
  }

  async function validate() {
    if (!selected) return
    await onRun(async () => { onReport(await request<Record<string, unknown>>(`/admin/assessments/${selected.id}/blueprint-validation`)) }, 'Blueprint validation complete.')
  }

  async function publish() {
    if (!selected) return
    await onRun(async () => {
      const response = await request<{ assessment: Assessment }>(`/admin/assessments/${selected.id}/publish`, { method: 'POST' })
      onReport(null)
      await onReloadSelected(selected.id)
      if (!bool(response.assessment.is_published)) throw new Error('The API did not publish the assessment')
    }, 'Assessment published and available to candidates.')
  }

  return <>
    <div className="section-toolbar"><div><h2>Assessment library</h2><p className="muted">Create assessments, configure their sections and validate question quotas before publishing.</p></div><button className="button button-primary" onClick={() => setCreateOpen((open) => !open)}><CirclePlus size={17} />New assessment</button></div>
    {createOpen && <form className="panel form-panel" onSubmit={(event) => void createAssessment(event)}><div className="panel-heading"><div><h3>New assessment</h3><p>Assessment configuration is persisted by the API.</p></div></div><div className="form-grid"><label>Title<input required minLength={3} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Backend Engineering Screening" /></label><label>Type<select value={assessmentType} onChange={(event) => setAssessmentType(event.target.value as Assessment['assessment_type'])}><option value="technical">Technical</option><option value="psychometric">Psychometric</option><option value="mixed">Mixed</option></select></label><label>Duration (minutes)<input required type="number" min="1" value={minutes} onChange={(event) => setMinutes(event.target.value)} /></label><label className="span-two">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={2} /></label></div><button className="button button-primary" disabled={saving}>Create draft</button></form>}

    {selected && <section className="panel configure-panel"><div className="panel-heading"><div><span className="eyebrow">ASSESSMENT CONFIGURATION</span><h3>{selected.title}</h3><p>{selected.sections.length} section(s) · {selected.blueprints.length} blueprint rule(s)</p></div><button className="icon-button" onClick={onClose} aria-label="Close configuration">×</button></div><form className="settings-form" onSubmit={(event) => void saveAssessment(event)}><label>Title<input required minLength={3} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /></label><label>Type<select value={editType} onChange={(event) => setEditType(event.target.value as Assessment['assessment_type'])}><option value="technical">Technical</option><option value="psychometric">Psychometric</option><option value="mixed">Mixed</option></select></label><label>Minutes<input type="number" min="1" required value={editMinutes} onChange={(event) => setEditMinutes(event.target.value)} /></label><label className="edit-description">Description<textarea rows={2} value={editDescription} onChange={(event) => setEditDescription(event.target.value)} /></label><label className="checkbox-setting"><input type="checkbox" checked={allowBack} onChange={(event) => setAllowBack(event.target.checked)} />Allow back navigation</label><label className="checkbox-setting"><input type="checkbox" checked={shuffle} onChange={(event) => setShuffle(event.target.checked)} />Shuffle questions</label><button className="button button-secondary" disabled={saving}>Save settings</button></form>
      <div className="config-columns"><div className="config-card"><h4>Sections</h4>{selected.sections.map((section) => <div className="compact-row" key={section.id}><strong>{section.display_order}. {section.title}</strong><span>{section.marks_per_question ?? 1} mark(s)</span></div>)}{selected.sections.length === 0 && <small className="muted">At least one section is required.</small>}<form className="inline-form wrap-form" onSubmit={(event) => void addSection(event)}><input aria-label="Section title" required minLength={2} value={sectionTitle} onChange={(event) => setSectionTitle(event.target.value)} placeholder="Section title" /><input aria-label="Marks per question" type="number" min="1" value={marks} onChange={(event) => setMarks(event.target.value)} /><input aria-label="Negative marks" type="number" min="0" step="0.25" value={negative} onChange={(event) => setNegative(event.target.value)} /><button className="button button-secondary" disabled={saving}>Add section</button></form></div>
      <div className="config-card"><h4>Blueprint quotas</h4>{selected.blueprints.map((blueprint) => <div className="compact-row" key={blueprint.id}><strong>{blueprint.category_name ?? categories.find((category) => category.id === blueprint.category_id)?.name ?? 'Category'} · {blueprint.difficulty ?? 'Any'}</strong><span>{blueprint.question_count} question(s)</span></div>)}{selected.blueprints.length === 0 && <small className="muted">Set the required category and question count.</small>}<form className="inline-form wrap-form" onSubmit={(event) => void addBlueprint(event)}><select aria-label="Section" value={blueprintSection} onChange={(event) => setBlueprintSection(event.target.value)}><option value="">First section</option>{selected.sections.map((section) => <option key={section.id} value={section.id}>{section.title}</option>)}</select><select aria-label="Question category" required value={blueprintCategory} onChange={(event) => setBlueprintCategory(event.target.value)}><option value="">Choose category</option>{categories.filter((category) => bool(category.is_active)).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select><select aria-label="Difficulty" value={blueprintDifficulty} onChange={(event) => setBlueprintDifficulty(event.target.value)}><option value="">Any difficulty</option>{['easy', 'medium', 'hard', 'expert'].map((level) => <option key={level}>{level}</option>)}</select><input aria-label="Question count" type="number" min="1" required value={questionCount} onChange={(event) => setQuestionCount(event.target.value)} /><button className="button button-secondary" disabled={saving}>Add quota</button></form></div></div>
      {report && <pre className="validation-report" role="status">{JSON.stringify(report, null, 2)}</pre>}
      <div className="config-actions"><button className="button button-secondary" onClick={() => void validate()} disabled={saving}>Validate blueprint</button><button className="button button-primary" onClick={() => void publish()} disabled={saving || bool(selected.is_published)}>{bool(selected.is_published) ? 'Published' : 'Publish assessment'}</button></div>
    </section>}

    <div className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Assessment</th><th>Type</th><th>Duration</th><th>Status</th><th>Action</th></tr></thead><tbody>{assessments.map((assessment) => <tr key={assessment.id}><td><strong>{assessment.title}</strong><small className="table-subtitle">{assessment.description || 'No description'}</small></td><td><span className="capitalize">{assessment.assessment_type}</span></td><td>{assessment.total_time_minutes ? `${assessment.total_time_minutes} min` : 'Untimed'}</td><td><span className={bool(assessment.is_published) ? 'pill pill-green' : 'pill pill-neutral'}>{bool(assessment.is_published) ? 'Published' : 'Draft'}</span></td><td><div className="row-actions"><button className="text-button" onClick={() => void onOpen(assessment.id)}>Configure →</button><button className="icon-button danger-hover" title="Archive assessment" aria-label={`Archive assessment ${assessment.title}`} onClick={() => { if (window.confirm(`Archive ${assessment.title}? Candidates will no longer be able to start it.`)) void onRun(async () => { await request(`/admin/assessments/${assessment.id}/archive`, { method: 'POST' }); await onCreated() }, 'Assessment archived.') }}><Archive size={16} /></button></div></td></tr>)}</tbody></table></div>{assessments.length === 0 && <Empty text="No assessments found." />}</div>
  </>
}

function QuestionPage({ questions, categories, search, onSearch, saving, onRun, onReload }: { questions: Question[]; categories: Category[]; search: string; onSearch: (value: string) => void; saving: boolean; onRun: (action: () => Promise<void>, successMessage: string) => Promise<void>; onReload: () => Promise<void> }) {
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryType, setCategoryType] = useState<Category['type']>('topic')
  const [category, setCategory] = useState('')
  const [stem, setStem] = useState('')
  const [kind, setKind] = useState<Question['question_type']>('mcq_single')
  const [difficulty, setDifficulty] = useState<Question['difficulty']>('medium')
  const [marks, setMarks] = useState('1')
  const [negative, setNegative] = useState('0')
  const [options, setOptions] = useState(['', '', '', ''])
  const [correctOptions, setCorrectOptions] = useState<number[]>([0])
  const visible = questions.filter((question) => question.stem.toLowerCase().includes(search.toLowerCase()))

  async function createCategory(event: FormEvent) {
    event.preventDefault()
    await onRun(async () => {
      await request<Category>('/admin/categories', { method: 'POST', body: JSON.stringify({ name: categoryName, type: categoryType, parent_id: null, description: null }) })
      setCategoryName(''); setCategoryOpen(false)
      await onReload()
    }, 'Category created.')
  }

  function editQuestion(question: Question) {
    setEditingId(question.id)
    setCategory(question.category_id)
    setStem(question.stem)
    setKind(question.question_type)
    setDifficulty(question.difficulty)
    setMarks(String(question.default_marks))
    setNegative(String(question.negative_marks))
    setOptions(question.options.map((option) => option.option_text))
    setCorrectOptions(question.options.flatMap((option, index) => option.is_correct ? [index] : []))
    setFormOpen(true)
  }

  async function saveQuestion(event: FormEvent) {
    event.preventDefault()
    const cleanOptions = options.map((option) => option.trim())
    const payload = {
      category_id: category,
      stem,
      question_type: kind,
      difficulty,
      default_marks: Number(marks),
      negative_marks: kind === 'sjt' || kind === 'likert' ? 0 : Number(negative),
      options: cleanOptions.map((option_text, index) => ({ option_text, display_order: index + 1, is_correct: kind === 'likert' ? false : correctOptions.includes(index), ...(kind === 'likert' ? { likert_value: index + 1 } : {}) })),
    }
    await onRun(async () => {
      const url = editingId ? `/admin/questions/${editingId}` : '/admin/questions'
      await request<Question>(url, { method: editingId ? 'PATCH' : 'POST', body: JSON.stringify(payload) })
      setEditingId(null); setStem(''); setOptions(['', '', '', '']); setCorrectOptions([0]); setFormOpen(false)
      await onReload()
    }, editingId ? 'Question updated.' : 'Question added to the bank.')
  }

  return <>
    <div className="section-toolbar"><div><h2>Question bank</h2><p className="muted">Manage active items used by assessment blueprints.</p></div><div className="toolbar-actions"><button className="button button-secondary" onClick={() => setCategoryOpen((open) => !open)}>New category</button><button className="button button-primary" onClick={() => { setEditingId(null); setFormOpen((open) => !open) }}><CirclePlus size={17} />Add question</button></div></div>
    {categoryOpen && <form className="panel form-panel" onSubmit={(event) => void createCategory(event)}><div className="form-grid"><label>Category name<input required minLength={2} value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="e.g. Data Structures" /></label><label>Category type<select value={categoryType} onChange={(event) => setCategoryType(event.target.value as Category['type'])}>{['domain', 'topic', 'skill', 'sub_skill'].map((type) => <option key={type}>{type}</option>)}</select></label></div><button className="button button-primary" disabled={saving}>Create category</button></form>}
    {formOpen && <form className="panel form-panel" onSubmit={(event) => void saveQuestion(event)}><div className="panel-heading"><div><h3>{editingId ? 'Edit question' : 'Create question'}</h3><p>Question details are validated and saved by the backend.</p></div></div><div className="form-grid"><label className="span-two">Question prompt<textarea required minLength={5} rows={3} value={stem} onChange={(event) => setStem(event.target.value)} placeholder="Enter a clear question prompt" /></label><label>Category<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Choose category</option>{categories.filter((item) => bool(item.is_active)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Question type<select value={kind} onChange={(event) => setKind(event.target.value as Question['question_type'])}>{[['mcq_single', 'Single answer'], ['mcq_multi', 'Multiple answer'], ['likert', 'Likert scale'], ['sjt', 'Situational judgement']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Difficulty<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Question['difficulty'])}>{['easy', 'medium', 'hard', 'expert'].map((item) => <option key={item}>{item}</option>)}</select></label><label>Marks<input type="number" min="1" required value={marks} onChange={(event) => setMarks(event.target.value)} /></label><label>Negative marks<input type="number" min="0" step="0.25" disabled={kind === 'sjt' || kind === 'likert'} value={kind === 'sjt' || kind === 'likert' ? '0' : negative} onChange={(event) => setNegative(event.target.value)} /></label></div><div className="option-editor"><h4>Answer options {kind === 'likert' && <small className="muted">(scale values 1 to 5)</small>}</h4><button type="button" className="text-button" disabled={options.length >= 5} onClick={() => setOptions((current) => [...current, ''])}>+ Add option</button>{options.map((option, index) => <div className="option-row" key={index}><input required aria-label={`Option ${index + 1}`} value={option} onChange={(event) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))} placeholder={`Option ${index + 1}`} /><label className="radio-label"><input type={kind === 'mcq_multi' ? 'checkbox' : 'radio'} name="correct-answer" checked={kind !== 'likert' && correctOptions.includes(index)} disabled={kind === 'likert'} onChange={() => setCorrectOptions((current) => kind === 'mcq_multi' ? current.includes(index) ? current.filter((value) => value !== index) : [...current, index] : [index])} />{kind === 'likert' ? `Value ${index + 1}` : 'Correct'}</label><button type="button" className="icon-button danger-hover" aria-label={`Remove option ${index + 1}`} disabled={options.length <= 2} onClick={() => { setOptions((current) => current.filter((_, itemIndex) => itemIndex !== index)); setCorrectOptions((current) => current.filter((value) => value !== index).map((value) => value > index ? value - 1 : value)) }}>×</button></div>)}</div><button className="button button-primary" disabled={saving}>{editingId ? 'Save changes' : 'Save question'}</button></form>}
    <div className="panel table-panel"><div className="table-toolbar"><div className="search-box"><Search size={17} /><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search question text" /></div><span className="muted">{visible.length} questions</span></div><div className="table-scroll"><table><thead><tr><th>Question</th><th>Category</th><th>Type</th><th>Level</th><th>Options</th><th /></tr></thead><tbody>{visible.map((question) => <tr key={question.id}><td className="question-cell">{question.stem}</td><td>{question.category_name ?? categories.find((item) => item.id === question.category_id)?.name ?? '—'}</td><td><span className="tag">{question.question_type.replace('_', ' ')}</span></td><td><span className="capitalize">{question.difficulty}</span></td><td>{question.options.length}</td><td><div className="row-actions"><button className="icon-button" title="Edit question" aria-label={`Edit question ${question.stem}`} onClick={() => editQuestion(question)}><Pencil size={15} /></button><button className="icon-button danger-hover" title="Archive question" aria-label={`Archive question ${question.stem}`} onClick={() => void onRun(async () => { await request(`/admin/questions/${question.id}/archive`, { method: 'PATCH', body: JSON.stringify({ is_archived: true }) }); await onReload() }, 'Question archived.')}><Archive size={16} /></button></div></td></tr>)}</tbody></table></div>{visible.length === 0 && <Empty text="No matching questions found." />}</div>
  </>
}
function CandidatePage({ candidates, saving, onRun, onReload }: { candidates: Candidate[]; saving: boolean; onRun: (action: () => Promise<void>, successMessage: string) => Promise<void>; onReload: () => Promise<void> }) {
  return <><div className="section-toolbar"><div><h2>Candidate accounts</h2><p className="muted">View candidates and control account access.</p></div><span className="pill pill-neutral">{candidates.length} total</span></div><div className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Account</th><th>Access</th></tr></thead><tbody>{candidates.map((candidate) => <tr key={candidate.id}><td><strong>{candidate.name}</strong></td><td>{candidate.email}</td><td><span className={bool(candidate.is_active) ? 'pill pill-green' : 'pill pill-red'}>{bool(candidate.is_active) ? 'Active' : 'Disabled'}</span></td><td><button className="text-button" disabled={saving} onClick={() => void onRun(async () => { await request(`/admin/candidates/${candidate.id}/status`, { method: 'PATCH', body: JSON.stringify({ is_active: !bool(candidate.is_active) }) }); await onReload() }, bool(candidate.is_active) ? 'Candidate access disabled.' : 'Candidate access restored.')}>{bool(candidate.is_active) ? 'Disable access' : 'Enable access'}</button></td></tr>)}</tbody></table></div>{candidates.length === 0 && <Empty text="No candidate accounts found." />}</div></>
}

function ResultsPage({ results }: { results: ResultRow[] }) {
  return <><div className="section-toolbar"><div><h2>Assessment results</h2><p className="muted">Server-scored submissions from completed attempts.</p></div><span className="pill pill-green">{results.length} results</span></div><div className="panel table-panel"><div className="table-scroll"><table><thead><tr><th>Candidate</th><th>Assessment</th><th>Score</th><th>Grade</th><th>Completed</th></tr></thead><tbody>{results.map((result) => <tr key={result.id}><td><strong>{result.candidate_name}</strong><small className="table-subtitle">{result.candidate_email}</small></td><td>{result.assessment_title}</td><td><strong>{Number(result.percentage).toFixed(1)}%</strong><small className="table-subtitle">{result.total_raw_score} / {result.total_possible_score}</small></td><td><span className="tag">{result.grade ?? '—'}</span></td><td>{new Date(result.computed_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>{results.length === 0 && <Empty text="Results appear here after candidates submit assessments." />}</div></>
}

function Empty({ text }: { text: string }) { return <div className="empty-state"><span className="empty-mark">—</span><p>{text}</p></div> }






