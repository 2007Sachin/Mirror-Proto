import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { DrillProps } from '../types'
import { problems } from './problems'
import { PythonRunner, type RunResult, type RuntimeState } from './runner'
import './drill.css'

const steps = ['Question', 'Write code', 'Test results'] as const
type Step = 0 | 1 | 2

export default function Drill({ item, onAttempt, onClose }: DrillProps) {
  const problem = problems.find(p => p.id === item.id)
  const id = useId()
  const [code, setCode] = useState(problem?.starter ?? '')
  const [step, setStep] = useState<Step>(0)
  const [rt, setRt] = useState<RuntimeState>('idle')
  const [running, setRunning] = useState(false)
  const [review, setReview] = useState<{ res: RunResult; code: string; assisted: boolean } | null>(null)
  const [hint, setHint] = useState(false)
  const [solution, setSolution] = useState(false)
  const runner = useRef<PythonRunner | null>(null)
  const busy = useRef(false)
  const hints = useRef(0)
  const [started] = useState(() => Date.now())
  const solutionSeen = useRef(false)
  const [download, setDownload] = useState(0)
  const panels = useRef<Array<HTMLElement | null>>([])
  const changeStep = useCallback((index: Step) => {
    setStep(index)
    requestAnimationFrame(() => panels.current[index]?.focus())
  }, [])

  useEffect(() => {
    if (!problem) return
    const r = new PythonRunner()
    runner.current = r
    const bootTimeout = window.setTimeout(() => {
      if (runner.current === r && r.state === 'downloading') setRt('failed')
    }, 30_000)
    const off = r.onState(state => {
      if (state === 'ready' || state === 'failed') window.clearTimeout(bootTimeout)
      setRt(state)
    })
    r.ensureReady().catch(() => {
      window.clearTimeout(bootTimeout)
      if (runner.current === r) setRt('failed')
    })
    return () => { window.clearTimeout(bootTimeout); off(); r.dispose(); runner.current = null; busy.current = false }
  }, [download, problem])

  const run = useCallback(async () => {
    const r = runner.current
    if (!problem || !r || busy.current || r.state !== 'ready' || !code.trim()) return
    busy.current = true
    setRunning(true)
    const assisted = solutionSeen.current
    const hintsUsed = hints.current
    try {
      const res = await r.run(code, problem.tests)
      if (runner.current !== r) return
      setReview({ res, code, assisted })
      changeStep(2)
      onAttempt({
        itemId: problem.id, track: 'python', topic: problem.topic, level: problem.level,
        correct: res.ok && !assisted,
        seconds: Math.min(3600, Math.round((Date.now() - started) / 1000)),
        hintsUsed,
      })
    } catch {
      if (runner.current === r) setRt('failed')
    } finally {
      if (runner.current === r) { busy.current = false; setRunning(false) }
    }
  }, [changeStep, code, problem, onAttempt, started])

  const showHint = () => { if (!hint) { hints.current += 1; setHint(true) } }
  const showSolution = () => { solutionSeen.current = true; setSolution(true) }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() }
  }

  if (!problem) {
    return <section className="mirror-landing py-round" role="alert">
      <p>This problem is not available.</p>
      <button type="button" className="ml-btn" onClick={onClose}>Back</button>
    </section>
  }

  const prompt = problem.prompt.split('\n\nExample:')[0]
  const example = problem.tests[0]
  const res = review?.res
  const passed = res?.results.filter(test => test.passed).length ?? 0
  return <section className="mirror-landing py-round" data-step={step} aria-labelledby={`${id}-title`}>
    <header className="py-top">
      <div>
        <p className="ml-eyebrow">Python · {problem.topic} · {problem.minutes} min</p>
        <h1 id={`${id}-title`}>{problem.title}</h1>
      </div>
      <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={onClose}>Exit exercise</button>
    </header>

    <nav className="py-steps" aria-label="Exercise steps">
      {steps.map((label, i) => <button key={label} type="button" aria-current={step === i ? 'step' : undefined}
        aria-controls={`${id}-step-${i}`} onClick={() => changeStep(i as Step)} disabled={i === 2 && !review}>
        <span aria-hidden="true">{i + 1}</span>{label}
      </button>)}
    </nav>

    <div className="py-main">
      <section ref={el => { panels.current[0] = el }} className="py-side ml-glass" id={`${id}-step-0`} tabIndex={-1} aria-labelledby={`${id}-question`}>
        <h2 id={`${id}-question`}>Your task</h2>
        <p className="py-prompt">{prompt}</p>
        {example && <div className="py-example" aria-label="Example">
          <div><b>Input</b><code>{example.call}</code></div>
          <div><b>Expected return</b><code>{example.expected}</code></div>
        </div>}
        <div className="py-row">
          <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={showHint} disabled={hint}>{hint ? 'Hint shown' : 'Show hint'}</button>
          <button type="button" className="ml-btn ml-btn--sm py-mobile-action" onClick={() => changeStep(1)}>Start coding</button>
        </div>
        <div aria-live="polite" className="py-hint-slot">
          {hint && <p className="py-hint"><b>Hint.</b> {problem.hint}</p>}
        </div>
        <details className="py-reference">
          <summary>Reference answer</summary>
          <p className="py-note">Once you view it, later runs will not count as solved.</p>
          {!solution ? <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={showSolution}>Reveal answer</button>
            : <pre><code>{problem.solution}</code></pre>}
        </details>
      </section>

      <div className="py-work">
        <section ref={el => { panels.current[1] = el }} className="py-editor ml-glass" id={`${id}-step-1`} tabIndex={-1} aria-labelledby={`${id}-code-label`}>
          <h2><label id={`${id}-code-label`} htmlFor={`${id}-code`}>Your Python code</label></h2>
          <p className="py-note" id={`${id}-help`}>Replace <code>pass</code> with your code. Return the answer; use <code>print</code> to debug.</p>
          <textarea id={`${id}-code`} aria-describedby={`${id}-help`} value={code} onChange={e => setCode(e.target.value)} onKeyDown={onKey}
            spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={7} />
          <div className="py-row">
            <button type="button" className="ml-btn" onClick={() => void run()} disabled={rt !== 'ready' || running || !code.trim()}>{running ? 'Running…' : 'Run tests'}</button>
            <span className="py-note py-shortcut">Ctrl/Cmd + Enter</span>
          </div>
          <div role="status">
            {(rt === 'idle' || rt === 'downloading') && <p className="py-note">Loading Python in your browser (about 10 MB on first load). You can write code while you wait.</p>}
            {rt === 'failed' && <div className="py-error">
              <p>Python couldn’t load. Check your connection and retry. Your code is still here.</p>
              <button type="button" className="py-link" onClick={() => setDownload(n => n + 1)}>Retry Python</button>
            </div>}
          </div>
        </section>

        <section ref={el => { panels.current[2] = el }} className="py-results ml-glass" id={`${id}-step-2`} tabIndex={-1} aria-labelledby={`${id}-results`}>
          <h2 id={`${id}-results`}>Test results</h2>
          {!res && <p className="py-note">Run your code to see what passed and what to change.</p>}
          {res && <>
            <div role="status" className="py-verdict">
              {res.ok ? 'All tests passed.' : res.error ? 'Python could not run this code.' : `${passed}/${res.results.length} tests passed.`}
              {res.ok && review?.assisted && <p className="py-note">Reference answer viewed. This run isn’t counted as solved.</p>}
              {review?.code !== code && <p className="py-note">These results are from your last run. Run again to check the changes.</p>}
            </div>
            {res.error && <p className="py-error">{res.error}</p>}
            {res.results.length > 0 && <ul className="py-tests" aria-label="Checks">
              {res.results.map((test, index) => <li key={`${index}-${test.name}`}>
                <span className={test.passed ? 'py-pass' : 'py-fail'}>{test.passed ? 'Passed' : 'Failed'}</span>
                <span className="py-test-name">{test.name}</span>
                {test.detail && <span className="py-detail">{test.detail}</span>}
              </li>)}
            </ul>}
            {res.stdout && <details className="py-reference">
              <summary>Printed output</summary>
              <pre><code>{res.stdout}</code></pre>
            </details>}
            <div className="py-row">
              <button type="button" className="ml-btn ml-btn--quiet ml-btn--sm" onClick={() => changeStep(1)}>Edit code</button>
              {res.ok && <button type="button" className="ml-btn ml-btn--sm" onClick={onClose}>Back to Python roadmap</button>}
            </div>
          </>}
        </section>
      </div>
    </div>
  </section>
}
