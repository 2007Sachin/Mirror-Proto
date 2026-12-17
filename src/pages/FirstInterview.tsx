import { useState } from 'react'
import { api, type Profile } from '../lib/api'
import './firstInterview.css'

const ROLES = ['Data Analyst', 'Business Analyst', 'Product Analyst', 'Analytics Engineer']
const DRAFT_KEY = 'mirror.practice-setup-draft'
type SetupDraft = { role: string; customRole: string; focus: 'Interview answers' | 'SQL' }
const blank: SetupDraft = { role: '', customRole: '', focus: 'Interview answers' }

function readDraft(): SetupDraft {
  try { return { ...blank, ...JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? '{}') } } catch { return blank }
}

const ROLE_QUESTIONS: ReadonlyMap<string, string> = new Map([
  ['Data Analyst', 'Tell me about a time you spotted a problem in a dataset. How did you check what was wrong?'],
  ['Business Analyst', 'Tell me about a time you turned an unclear request into a clear set of requirements. What did you do?'],
  ['Product Analyst', 'Tell me about a product metric you investigated. How did you decide what to look at first?'],
  ['Analytics Engineer', 'Tell me about a data model you built or improved. How did you check that others could rely on it?'],
])

function questionFor(role: string, focus: SetupDraft['focus']) {
  if (focus === 'SQL') return 'What would you check first in a SQL query that returned unexpected totals?'
  return ROLE_QUESTIONS.get(role) ?? 'Tell me about a project you worked on. What did you do, and what was the result?'
}

export default function FirstInterview({
  onDone,
  onBack,
  initialProfile = null,
  isFirstRep = !initialProfile,
}: {
  onDone: (profile: Profile, saved: boolean) => void
  onBack: () => void
  initialProfile?: Profile | null
  isFirstRep?: boolean
}) {
  const [draft, setDraft] = useState<SetupDraft>(() => {
    if (initialProfile) {
      const isKnown = ROLES.includes(initialProfile.role)
      return { role: isKnown ? initialProfile.role : ['Just exploring', 'Interview practice'].includes(initialProfile.role) ? 'Just exploring' : 'Other', customRole: isKnown ? '' : ['Just exploring', 'Interview practice'].includes(initialProfile.role) ? '' : initialProfile.role, focus: initialProfile.focus === 'SQL' ? 'SQL' : 'Interview answers' }
    }
    return readDraft()
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const update = (next: Partial<SetupDraft>) => {
    setDraft(current => {
      const value = { ...current, ...next }
      try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(value)) } catch { /* draft remains in this screen */ }
      return value
    })
  }

  const save = async (skip = false) => {
    if (busy) return
    const selectedRole = skip || draft.role === 'Just exploring' ? 'Interview practice' : draft.role === 'Other' ? draft.customRole.trim() : draft.role
    if (!selectedRole) { setError(draft.role === 'Other' ? 'Enter a role, or choose Just exploring.' : 'Choose a role, or choose Just exploring.'); return }
    setBusy(true); setError('')
    const focus = skip ? 'Getting started' : draft.focus
    const isPreferenceProfile = initialProfile?.summary.startsWith('Practice preferences:') === true && initialProfile.story === '' && initialProfile.pressureAnswer === ''
    const profile: Profile = {
      ...(initialProfile ?? { story: '', pressureQuestion: '', pressureAnswer: '', summary: '', resumeText: null, resumeName: null, mode: 'text' as const }),
      role: selectedRole,
      focus,
      summary: initialProfile && !isPreferenceProfile ? initialProfile.summary : `Practice preferences: ${selectedRole}; ${focus}.`,
      firstQuestion: !initialProfile || isPreferenceProfile ? questionFor(selectedRole, focus === 'SQL' ? 'SQL' : 'Interview answers') : initialProfile.firstQuestion,
    }
    try {
      await api.saveProfile(profile)
      try { sessionStorage.removeItem(DRAFT_KEY) } catch { /* saved successfully */ }
      onDone(profile, true)
    } catch {
      setError('Could not save your practice setup. Your choices are still here. Try again.')
    } finally { setBusy(false) }
  }

  return <div className="practice-setup">
    <header className="practice-setup__header">
      <button type="button" className="practice-setup__brand" onClick={onBack}>MIRROR</button>
      <button type="button" className="practice-setup__back" onClick={onBack}>Back</button>
    </header>
    <main className="practice-setup__main" aria-labelledby="setup-title">
      <p className="practice-setup__eyebrow">A quick start</p>
      <h1 id="setup-title">Set up your practice</h1>
      <p className="practice-setup__intro">{isFirstRep ? 'Pick what you’re preparing for. Then preview your first question.' : 'Choose a role and what you’d like to practise.'}</p>

      <fieldset>
        <legend>What role are you preparing for?</legend>
        <div className="practice-setup__choices">
          {ROLES.map(role => <label key={role} className={draft.role === role ? 'is-selected' : ''}><input type="radio" name="role" value={role} checked={draft.role === role} onChange={() => update({ role, customRole: '' })} />{role}</label>)}
          <label className={draft.role === 'Other' ? 'is-selected' : ''}><input type="radio" name="role" value="Other" checked={draft.role === 'Other'} onChange={() => update({ role: 'Other' })} />Other</label>
          <label className={draft.role === 'Just exploring' ? 'is-selected' : ''}><input type="radio" name="role" value="Just exploring" checked={draft.role === 'Just exploring'} onChange={() => update({ role: 'Just exploring', customRole: '' })} />Just exploring</label>
        </div>
        {draft.role === 'Other' && <label className="practice-setup__custom">Role name<input autoComplete="off" maxLength={120} value={draft.customRole} onChange={e => update({ customRole: e.target.value })} placeholder="For example, Operations Analyst" /></label>}
      </fieldset>

      <fieldset>
        <legend>What would you like to practise first?</legend>
        <div className="practice-setup__choices practice-setup__choices--focus">
          {(['Interview answers', 'SQL'] as const).map(focus => <label key={focus} className={draft.focus === focus ? 'is-selected' : ''}><input type="radio" name="focus" value={focus} checked={draft.focus === focus} onChange={() => update({ focus })} />{focus}</label>)}
        </div>
      </fieldset>

      {error && <p className="practice-setup__error" role="alert">{error}</p>}
      <div className="practice-setup__actions">
        <button type="button" className="practice-setup__primary" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : isFirstRep ? 'See my first question' : 'Save preferences'}</button>
        {initialProfile ? <button type="button" className="practice-setup__skip" disabled={busy} onClick={onBack}>Cancel</button> : <button type="button" className="practice-setup__skip" disabled={busy} onClick={() => void save(true)}>Try a general question</button>}
      </div>
      <p className="practice-setup__note">No résumé or personal introduction needed. You can change these choices later.</p>
    </main>
  </div>
}
