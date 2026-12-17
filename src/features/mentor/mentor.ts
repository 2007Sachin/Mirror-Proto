// The supervisor delegates to a scenario planner, one domain coach and a comparison reviewer.
// Deterministic by design: no model, network request, hidden grade or guessed personal history.
import { coachJoinRep, compareJoinReps, JOIN_EXPECTED_RESULT } from './joinRep'
import { revenueMission } from './analytics-labs/case'
import type { SavedRehearsal } from '../rehearsal/rehearsalData'

type Lane = 'decision' | 'product' | 'sql' | 'revenue'
type Skill = 'choice' | 'tradeoff' | 'comparison' | 'evidence' | 'grain' | 'validation' | 'volume-price' | 'mix-fixed'
export interface MentorMission { id: string; title: string; scenario: string; question: string; requirement: string }
export interface MentorCue { heading: string; detail: string; excerpt: string | null; criterion: string }
interface Card extends MentorMission { lane: Lane; skills: readonly [Skill, Skill] }
const cards: readonly Card[] = [
  {...revenueMission,lane:'revenue',skills:['volume-price','mix-fixed']},
  {id:'release',lane:'decision',title:'The Friday release',scenario:'Your team can fix a confusing checkout error or finish a feature promised for Friday. One engineer is free.',question:'Which work would you do first? Talk me through what you would give up.',requirement:'Make a product decision with limited engineering time.',skills:['choice','tradeoff']},
  {id:'handoff',lane:'decision',title:'The handoff nobody owns',scenario:'A customer has explained the same issue to two people. Sales wants a new form; support wants one person to own the case.',question:'What would you try first, and what would make you change your mind?',requirement:'Choose a first intervention and explain the alternative.',skills:['choice','tradeoff']},
  {id:'activation',lane:'product',title:'Sign-ups rose. Did activation?',scenario:'Sign-ups rose from 200 to 400. First purchases rose from 40 to 60. A teammate wants to double campaign spend.',question:'What would you tell the team before they change the budget?',requirement:'Turn counts into a fair comparison before recommending a spend change.',skills:['comparison','evidence']},
  {id:'reminder',lane:'product',title:'A reminder that looks like a win',scenario:'A renewal reminder gets more customers to click, but fewer reach payment. The team wants to roll it out.',question:'What comparison and check would help you decide whether to ship?',requirement:'Test whether an increase in clicks is helping customers finish.',skills:['comparison','evidence']},
  {id:'join',lane:'sql',title:'The extra orders',scenario:'There are 120 orders today. After you join orders to payment attempts, the report shows 147. Finance needs an explanation.',question:'Before changing the query, what would you inspect? Explain it to Finance without writing SQL.',requirement:'Explain row grain and validate totals after joining two tables.',skills:['grain','validation']},
  {id:'tickets',lane:'sql',title:'Tickets or replies?',scenario:'Support says 80 tickets were resolved. Your report joins tickets to replies and shows 137 resolutions.',question:'How would you find out what the report is actually counting?',requirement:'Distinguish tickets from replies and check the reported count.',skills:['grain','validation']},
]

type CueSpec = {heading: string; hint: string; signal: RegExp}
const rubric: Record<Skill,CueSpec> = {
 'volume-price':{heading:'Separate orders from price',hint:'Compare how many orders there were and the price per order within the same product group. What would you check first?',signal:/^(?=.*\b(?:orders?|volume|units?|quantity)\b)(?=.*\b(?:prices?|per order|average selling price)\b)(?=.*\b(?:compare|check|calculate|measure|hold|constant|prior|previous|period|separate)\b)/i},
 'mix-fixed':{heading:'Check what people bought',hint:'Hold each product’s price at its earlier level. If more orders went to a cheaper product, how would that change revenue?',signal:/^(?=.*\b(?:product mix|order mix|sales mix|mix of|share of|shift(?:ed)? (?:toward|to)|cheaper product)\b)(?=.*\b(?:same prices?|fixed|hold|constant|earlier prices?|previous prices?|average|within each)\b)/i},

 choice:{heading:'Pick one first move',hint:'Finish this sentence: “I would start with ___ because ___.” Name a specific step, even if you would revisit it later.',signal:/\b(?:i would|i’d|i'd|i will|i’ll|i'll|my first (?:move|step)|prioriti[sz]e|start with|recommend)\s+(?:\w+[ -])?\w+/i},
 tradeoff:{heading:'Name what waits',hint:'Mention the other option and why you would leave it for later, or one observation that would change your choice.',signal:/\b(?:instead of|rather than|defer|postpone|trade[- ]?off|at the cost of|would switch|change my mind|if .{1,55}(?:i would|i’d|i'd|switch))\b/i},
 comparison:{heading:'Make the comparison fair',hint:'Which group or denominator belongs under the number? Say what you would compare with what, using the same time window.',signal:/\b(?:denominator|per (?:sign[- ]?up|customer|user|eligible|visitor)|control group|same cohort|conversion rate|\d+\s*(?:out of|of)\s*\d+)\b|\b\d+(?:\.\d+)?\s*%/i},
 evidence:{heading:'Ask for one check before acting',hint:'Name one reason the numbers might be misleading. What could you look at to tell whether that explanation fits?',signal:/\b(?:segment|break down|split by|compare by|chann(?:el|els)|cohorts?|randomi[sz]e|control group|mix of|tracking|instrumentation|same (?:window|period)|seasonal)\b/i},
 grain:{heading:'Say what one row represents',hint:'Name the unit in each table. Can one item on the left have several matching records on the right?',signal:/\b(?:one[- ]to[- ]many|multiple (?:payment |matching )?(?:attempts|payments|replies|records|rows)|one row per|each row|one (?:order|ticket) (?:can|may|has)|grain)\b/i},
 validation:{heading:'Give me a check I could run',hint:'Pick a single ID or compare distinct IDs on each side of the join. Say what result would support your explanation.',signal:/\b(?:count\s*\(\s*distinct|distinct (?:orders?|tickets?|ids?)|unique (?:orders?|tickets?|ids?)|group by|sample (?:an?|one|a few)|trace (?:an?|one)|inspect (?:an?|one)|before and after|row counts?)\b/i},
}

const normalize = (s:string) => s.trim().replace(/\s+/g,' ').toLowerCase()
const clauses = (s:string) => s.slice(0,3000).split(/[.!?;\n]+/).map(s=>s.trim()).filter(Boolean)
// Only acknowledge an observable text cue. Never promise that a SQL explanation or decision is correct.
function hit(skill: Skill, answer:string) {
 for (const clause of clauses(answer)) {
   if ((skill === 'volume-price' || skill === 'mix-fixed') && /\b(?:not|never|no need|without|cannot|can.t|didn.t|wouldn.t)\b/i.test(clause)) continue
   const m = rubric[skill].signal.exec(clause)
   if (!m) continue
   if (/\b(?:not|never|no|without|cannot|can't|didn.t|wouldn.t)\b(?:\s+\w+){0,4}\s*$/i.test(clause.slice(0,m.index))) continue
   return clause
 }
 return null
}
const excerpt=(s:string)=>s.length<=150?s:s.slice(0,147)+'…'
function known(m:MentorMission):Card|undefined {return cards.find(c=>c.id===m.id)}
export function mentorCoach(mission:MentorMission, answer:string):MentorCue {
 const card=known(mission)
 if (card?.id==='join') return coachJoinRep(answer)
 const skills=card?.skills??cards[0].skills
 const skill=skills.find(s=>!hit(s,answer))
 const line=clauses(answer)[0]
 if (!skill) return {heading:'Put your reasoning under pressure',detail:'Name one fact that would reverse your recommendation. If you cannot verify it, say what you would need to learn.',excerpt:line?excerpt(line):null,criterion:'counterexample'}
 const stuck=!line||/^(?:i (?:do not|don.t) know|i.m not sure|no idea|not sure)(?:[.!? ]*)$/i.test(answer.trim())
 return {heading:stuck?'Start with one sentence':rubric[skill].heading, detail:rubric[skill].hint, excerpt:!stuck&&line?excerpt(line):null,criterion:skill}
}
const contains=(criterion:string,answer:string)=>criterion==='counterexample' ? clauses(answer).find(c=>/\b(?:unless|would reverse|would switch|change my mind|if (?:instead|we found|it turn(?:s|ed) out|the data showed))\b/i.test(c))??null : Object.prototype.hasOwnProperty.call(rubric,criterion)?hit(criterion as Skill,answer):null
export function mentorCompare(mission:MentorMission, first:string, second:string, cue:MentorCue):{detail:string;matched:boolean} {
 if (!known(mission)) return {detail:'Read both takes side by side. There is no rubric for this scenario.',matched:false}
 if (normalize(first)===normalize(second)) return {detail:'The wording stayed the same. Keep the coaching note for another attempt.',matched:false}
 if (mission.id==='join' && cue.criterion===JOIN_EXPECTED_RESULT) return compareJoinReps(first,second)
 const found=contains(cue.criterion,second)
 if (found&&!contains(cue.criterion,first)) return {detail:'Your second take now includes a cue I was looking for: “'+excerpt(found)+'”. That is a wording change, not a score for correctness.',matched:true}
 return {detail:'Your wording changed. I couldn’t reliably identify the requested detail as new; compare the two takes yourself.',matched:false}
}

const byRole = (role:string,focus:string):Lane=>/\bsql\b/i.test(focus)?'sql':/\b(analyst|analytics|product manager|product management)\b/i.test(role)?'product':'decision'
const roleKey=(role:string)=>normalize(role)==='general interview practice'?'':normalize(role)
const label:Record<Lane,string>={revenue:'revenue analysis',sql:'SQL reasoning',product:'product measurement',decision:'making a decision'}
export function chooseMission({role='',focus='',history,now=new Date()}:{role?:string;focus?:string;history:SavedRehearsal[];now?:Date}):{mission:MentorMission;reason:string} {
 const lane=byRole(role,focus), pool=cards.filter(c=>c.lane===lane)
 const matches=history.filter(r=>roleKey(r.role)===roleKey(role)&&Date.parse(r.createdAt)<=now.getTime()+60_000).flatMap(r=>{
   const c=pool.find(c=>c.requirement===r.requirement&&c.question===r.question)
   return c?[{r,c}]:[]
 }).sort((a,b)=>Date.parse(b.r.createdAt)-Date.parse(a.r.createdAt))
 if(!matches.length)return {mission:pool[0],reason:'Start with '+label[lane]+'. You can work through this situation without a résumé or a job description.'}
 const {r,c}=matches[0], cue=mentorCoach(c,r.firstAnswer)
 const changed=mentorCompare(c,r.firstAnswer,r.secondAnswer,cue).matched
 const days=(now.getTime()-Date.parse(r.createdAt))/86400000
 if(!changed&&days>=1)return {mission:c,reason:'Last time you worked on “'+c.title+'”. Try it from memory today, with this cue: '+cue.heading.toLowerCase()+'.'}
 const next=pool.find(x=>x.id!==c.id)??c
 return {mission:next,reason:changed?'In “'+c.title+'”, your second take added the requested detail. Try the same skill in a different situation.':'You practised “'+c.title+'”. Here’s the same skill in a fresh situation; keep this cue in mind: '+cue.heading.toLowerCase()+'.'}
}

/** An orb session uses the whole case as its first question, not a pasted requirement. */
export function mentorRoomOpening(mission: MentorMission): string {
  return mission.scenario + ' ' + mission.question
}

/** Spoken opener is shorter than the case card and does not give away the check. */
export function firstRepOpening(mission: MentorMission): string {
  return mission.id === 'join'
    ? 'You had 120 orders. After joining payment attempts, the report shows 147. What would you check first?'
    : mentorRoomOpening(mission)
}

/** Recover the exact exercise even when the session prefixed a greeting. */
export function firstRepMission(question: string): MentorMission | undefined {
  const spoken = normalize(question)
  return cards.find(card => [firstRepOpening(card), mentorRoomOpening(card)]
    .some(opening => spoken.endsWith(normalize(opening))))
}

/** A completed orb answer is not a two-take comparison. Remember the scenario, without claiming improvement. */
export function chooseOrbMission(input: Parameters<typeof chooseMission>[0] & {
  recentRooms: { role: string; status: string; turns: readonly { question: string; answer: string }[] }[]
}): ReturnType<typeof chooseMission> {
  const lane = byRole(input.role ?? '', input.focus ?? '')
  const pool = cards.filter(card => card.lane === lane)
  for (const room of input.recentRooms) {
    if (room.status !== 'completed' || roleKey(room.role) !== roleKey(input.role ?? '')) continue
    const first = room.turns[0]
    if (!first?.answer.trim()) continue
    // The interview service can prepend a greeting, but never match a fragment of the case.
    const previous = pool.find(card => card.id === firstRepMission(first.question)?.id)
    const next = previous && pool.find(card => card.id !== previous.id)
    if (previous && next) return {
      mission: next,
      reason: 'You tried “' + previous.title + '”. Test the same skill in a different situation.',
    }
  }
  return chooseMission(input)
}
