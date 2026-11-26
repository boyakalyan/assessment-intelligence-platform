import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import AdminWorkspace from './AdminWorkspace'
import CandidateWorkspace from './CandidateWorkspace'
import { type Role, type User, request, signIn, signOut } from './api'
import './App.css'

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [checking, setChecking] = useState(true)
  const [sessionError, setSessionError] = useState('')

  useEffect(() => {
    if (!localStorage.getItem('assessment.token')) {
      setChecking(false)
      return
    }
    request<User>('/auth/me').then((currentUser) => {
      setUser(currentUser)
    }).catch((reason: unknown) => {
      setSessionError(reason instanceof Error ? reason.message : 'Session verification failed')
      signOut()
    }).finally(() => setChecking(false))
  }, [])

  function handleSignOut() {
    signOut()
    setUser(null)
    setSessionError('')
  }

  if (checking) return <div className="standalone-loading"><span className="brand-mark">A</span><p>Connecting to Anshumat…</p></div>
  if (!user) return <LoginScreen onSignedIn={setUser} initialError={sessionError} />
  if (user.role === 'admin') return <AdminWorkspace user={user} onSignOut={handleSignOut} />
  if (user.role === 'candidate') return <CandidateWorkspace user={user} onSignOut={handleSignOut} />
  return <div className="standalone-loading"><p>This account does not have a supported workspace.</p><button className="button button-primary" onClick={handleSignOut}>Sign out</button></div>
}

function LoginScreen({ onSignedIn, initialError }: { onSignedIn: (user: User) => void; initialError: string }) {
  const [role, setRole] = useState<Exclude<Role, 'reviewer'>>('admin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(initialError)
  const [submitting, setSubmitting] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    try {
      const session = await signIn(email, password, role)
      onSignedIn(session.user)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign in failed')
    } finally {
      setSubmitting(false)
    }
  }

  return <main className="login-page"><div className="login-art"><div className="login-orbit orbit-one" /><div className="login-orbit orbit-two" /><div className="login-art-content"><div className="brand-lockup"><span className="brand-mark">A</span><div>Anshumat<span className="brand-sub">FOUNDATION</span></div></div><div className="login-message"><span className="eyebrow">ASSESSMENT & INTELLIGENCE</span><h1>Make every opportunity count.</h1><p>A thoughtful platform for measuring potential, building confidence, and making better placement decisions.</p></div><div className="login-art-foot"><ShieldCheck size={18} /><span>Secure · Reliable · Candidate-first</span></div></div></div><section className="login-panel"><div className="login-form-wrap"><span className="eyebrow">WELCOME BACK</span><h2>Sign in to your workspace</h2><p className="muted">Choose your account type and continue.</p><div className="role-switch" role="tablist" aria-label="Account type"><button role="tab" aria-selected={role === 'admin'} className={role === 'admin' ? 'role-tab active' : 'role-tab'} onClick={() => setRole('admin')}>Administrator</button><button role="tab" aria-selected={role === 'candidate'} className={role === 'candidate' ? 'role-tab active' : 'role-tab'} onClick={() => setRole('candidate')}>Candidate</button></div>{error && <div role="alert" className="alert alert-error">{error}</div>}<form onSubmit={(event) => void submit(event)}><label>Email address<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder={role === 'admin' ? 'admin@anshumat.org' : 'name@example.com'} /></label><label>Password<input type="password" autoComplete="current-password" required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></label><button className="button button-primary login-submit" disabled={submitting}>{submitting ? 'Signing in…' : 'Continue'}<ArrowRight size={17} /></button></form><div className="demo-note"><strong>Seeded demo access</strong><span>Admin: admin@anshumat.org</span><span>Candidate: rahul.gupta@test.com</span><span>Password: Password1!</span></div><p className="login-foot">By continuing, you agree to use this platform responsibly.</p></div></section></main>
}

export default App
