import { describe, expect, it } from 'vitest'
import { items, statsBriefs } from './items'
import { trackModule } from './index'
import { sampleSizePerArm, srm, twoProp } from './math'

const all = (id: string) => { const i = items.find(x => x.id === id)!; return [i.scenario, ...i.options.map(o => o.why), ...(i.working ?? [])].join(' ') }

describe('stats items', () => {
  it('ids are unique, prefixed and match the catalog', () => {
    expect(new Set(items.map(i => i.id)).size).toBe(items.length)
    items.forEach(i => expect(i.id.startsWith('stats-')).toBe(true))
    expect(trackModule.items.map(i => i.id)).toEqual(items.map(i => i.id))
  })
  it('covers every topic and level quota', () => {
    for (const t of trackModule.topics) expect(items.some(i => i.topic === t), t).toBe(true)
    items.forEach(i => expect(trackModule.topics).toContain(i.topic))
    const c = (l: number) => items.filter(i => i.level === l).length
    expect(c(1)).toBeGreaterThanOrEqual(4)
    expect(c(2)).toBeGreaterThanOrEqual(5)
    expect(c(3)).toBeGreaterThanOrEqual(3)
  })
  it('every item has 3-4 options, one valid best, and an explanation for each', () => {
    for (const i of items) {
      expect(i.options.length).toBeGreaterThanOrEqual(3)
      expect(i.options.length).toBeLessThanOrEqual(4)
      expect(Number.isInteger(i.best) && i.best >= 0 && i.best < i.options.length, i.id).toBe(true)
      i.options.forEach(o => expect(o.why.length, i.id).toBeGreaterThan(20))
    }
  })
  it('visible text avoids banned words', () => {
    const text = JSON.stringify(items).toLowerCase()
    for (const w of ['agentic', 'evidence', 'reflection', 'evaluation']) expect(text).not.toContain(w)
  })
  it('numeric claims match math.ts', () => {
    const t1 = twoProp(820, 20000, 900, 20000)
    expect(all('stats-first-read')).toContain(`= ${t1.p.toFixed(3)}`)
    expect(t1.p).toBeLessThan(0.05)
    expect(twoProp(500, 10000, 570, 10000).p.toFixed(2)).toBe('0.03')
    expect(all('stats-sample-size')).toContain(sampleSizePerArm(0.04, 0.045).toLocaleString('en-US'))
    expect(all('stats-srm-split')).toContain(srm([52000, 48000]).chi2.toFixed(0))
    expect(twoProp(1000, 20000, 1080, 20000).ci[0]).toBeLessThan(0)
    expect(twoProp(8, 200, 11, 200).p).toBeGreaterThan(0.05)
    expect(twoProp(400, 10000, 462, 10000).p).toBeLessThan(0.05)
    expect(twoProp(1120, 28000, 1198, 28000).p).toBeGreaterThan(0.05)
    expect(twoProp(1010, 10000, 1040, 10000).p).toBeGreaterThan(0.05)
    expect(twoProp(50000, 1000000, 51500, 1000000).ci[1]).toBeLessThan(0.005)
    expect(twoProp(500, 50000, 650, 50000).p).toBeLessThan(0.001)
  })
})


describe('subscription recovery release', () => {
  const release = items.filter(item => item.id.startsWith('stats-recovery-'))
  it('adds one catalogued exercise per level with structured sample data and a hint', () => {
    expect(release.map(item => item.level)).toEqual([1, 2, 3])
    expect(trackModule.items.filter(item => item.id.startsWith('stats-recovery-')).map(item => item.id)).toEqual(release.map(item => item.id))
    expect(release.map(item => statsBriefs[item.id].lesson?.helpSteps?.length ?? 0)).toEqual([3,3,0])
    for (const item of release) {
      const brief = statsBriefs[item.id]
      expect(brief.context).toContain('Fictional')
      expect(brief.table?.rows.length).toBeGreaterThan(1)
      expect(brief.hint.length).toBeGreaterThan(25)
      expect(brief.hint).not.toContain(item.options[item.best].text)
    }
  })
  it('uses mature failed subscriptions rather than attempts or immature failures', () => {
    const item = release[0]
    expect(item.options[item.best].text).toContain(`${(900 / 2400 * 100).toFixed(1)}%`)
    expect(statsBriefs[item.id].table?.rows.map(([, count]) => count)).toEqual(['2,400', '900', '3,800', '300'])
  })
  it('shows that the full recovery interval clears its floor and the complaint interval breaches its cap', () => {
    const item = release[1]
    const recovery = twoProp(2160, 6000, 2340, 6000)
    const complaints = twoProp(84, 6000, 156, 6000)
    expect(recovery.ci[0]).toBeGreaterThan(.01)
    expect(complaints.ci[0]).toBeGreaterThan(.005)
    expect(statsBriefs[item.id].interval).toMatchObject({ lower:recovery.ci[0]*100, upper:recovery.ci[1]*100, threshold:1 })
    expect(statsBriefs[item.id].secondInterval).toMatchObject({ lower:complaints.ci[0]*100, upper:complaints.ci[1]*100, threshold:.5, limit:'maximum' })
    expect(item.options[item.best].text).toMatch(/^Hold the rollout/)
  })
  it('does not treat the per-attempt increase as causal subscription recovery', () => {
    const item = release[2]
    const lift = twoProp(1440, 4000, 1500, 4000)
    expect(lift.ci[0]).toBeLessThan(0)
    expect(lift.ci[1]).toBeGreaterThan(0)
    expect(statsBriefs[item.id].interval).toMatchObject({ lower:lift.ci[0]*100, upper:lift.ci[1]*100 })
    expect(item.question).toContain('20.0% → 30.0%')
    expect(item.options[item.best].why).toContain('36.0% vs 37.5%')
    expect(item.options[item.best].why).toContain('includes zero')
  })
})
