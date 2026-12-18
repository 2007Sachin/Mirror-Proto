// Run from the repository root: PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs
// CHROMIUM_EXECUTABLE=/path/to/chromium node --import tsx scripts/orb-voice-browser.mjs
// No credentials or external services. Real Interview/RoomOrb, voice hook, browser capture,
// PCM playback, socket, gateway and memory repo. Only browser input, identity and providers
// are fixtures. Synthetic audio + injected transcript do NOT test speech recognition quality.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { createMemoryRepository } from '../server/repo/memory.ts'
import { createVoiceGateway } from '../server/voice/gateway.ts'
import { createMockTts } from '../server/voice/tts/mockTts.ts'
import { makeEnv } from '../server/__tests__/helpers.ts'

if (!process.env.PLAYWRIGHT_MODULE || !process.env.CHROMIUM_EXECUTABLE)
  throw Error('Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE to installed files')
const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
const first = 'What did you change in your analysis?'
const second = 'How did you check whether the new result was correct?'
const transcript = 'I compared distinct orders before and after the join and removed duplicate payment attempts.'
const repo = createMemoryRepository()
const user = 'orb-browser-smoke'
await repo.ensureWorkspace(user)
const interviewInput = {role:'Product Analyst', industry:'Technology / SaaS', openingQuestion:first}
const interview = await repo.createInterview(user,interviewInput)
const screenInterview = await repo.createInterview(user,interviewInput)

// One opening tone then silence. We observe actual PCM frames arriving from Chromium,
// including at least 2 seconds of quiet after the tone, before clicking the finish action.
function fixtureWav() {
  const rate = 48000, frames = rate * 30
  const wav = Buffer.alloc(44 + frames * 2)
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8)
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22)
  wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28)
  wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(frames*2,40)
  for(let i=0;i<rate*5;i++) wav.writeInt16LE(Math.round(4500*Math.sin(2*Math.PI*330*i/rate)),44+i*2)
  return wav
}
let received=0, voiced=false, quiet=0, finalized=0, partialSent=false
const stt = {startStream() {
  let closed=false, partial, final
  return {onPartial(fn){partial=fn}, onFinal(fn){final=fn}, onError(){}, whenReady:async()=>{},
    sendAudio(bytes){
      assert.equal(bytes.length,640)
      received++; let peak=0
      for(let i=0;i<bytes.length;i+=2) peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)))
      if(peak>32){voiced=true; quiet=0; if(!partialSent){partialSent=true;partial?.(transcript)}} else if(voiced) quiet++
    },
    async finalize(){finalized++; final?.(transcript);return transcript},abort(){closed=true},isClosed(){return closed}}
}}
const source = `
import React,{useState} from 'react'
import {createRoot} from 'react-dom/client'
import Interview from './src/pages/Interview'
import {useVoiceSession} from './src/voice/useVoiceSession'
import './src/styles/paper.css'
import './src/styles/paper-session.css'
import './src/styles/paper-practice.css'
import './src/styles/brand.css'
import './src/styles/site-theme.css'
import './src/styles/app-revamp.css'
import './src/styles/interview-room.css'
const noop=()=>{}
const isScreen=new URLSearchParams(location.search).has('screen')
const id=isScreen?${JSON.stringify(screenInterview.id)}:${JSON.stringify(interview.id)}
function App(){
  const [question,setQuestion]=useState(${JSON.stringify(first)}),[index,setIndex]=useState(0),[answer,setAnswer]=useState('')
  const voice=useVoiceSession({onQuestion:(q,i)=>{setQuestion(q);setIndex(i)}})
  return <Interview question={question} questionIndex={index} totalDots={4} isLast={false}
    focusLabel="Product Analyst" answers={[]} orb={voice.orbState} voice={voice} flowText={null}
    canRetry={false} waiting={false} busy={false} answer={answer} setAnswer={setAnswer}
    sessionId={id} onSubmit={()=>{throw Error('Unexpected typed answer')}}
    onSwitchToType={()=>voice.continueByTyping()} onSwitchToSpeak={()=>voice.start(id,isScreen?'mock':'coached')}
    onEnd={voice.stop} onContinueLater={voice.stop} onRetry={noop} coachMode={isScreen?'mock':'coached'}
    screen={isScreen?{remainingSeconds:90,totalSeconds:90,onEnd:voice.stop}:undefined} calmMotion />
}
createRoot(document.getElementById('root')).render(<App />)`
const bundle = await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,
  outfile:'orb-fixture.js',external:['/fonts/*'],write:false,jsx:'automatic',platform:'browser',
  define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},logLevel:'silent'})
const assets = Object.fromEntries(bundle.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
const nudgeAssets = Object.fromEntries(await Promise.all(['ready','resting','speaking'].map(async pose => [
  '/nudge/'+pose+'.webp', await readFile('public/nudge/'+pose+'.webp'),
])))
const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/orb-fixture.css"><div id="root"></div><script src="/orb-fixture.js"></script>'
const http = createServer((req,res)=>{
  if(req.url==='/'||req.url==='/?screen'){res.setHeader('Content-Type','text/html');res.end(html);return}
  if(nudgeAssets[req.url]){res.setHeader('Content-Type','image/webp');res.end(nudgeAssets[req.url]);return}
  if(assets[req.url]){res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(assets[req.url]);return}
  res.writeHead(404);res.end()
})
const gateway=createVoiceGateway({env:makeEnv({voiceLocalOnly:true}),repoFor:()=>repo,
  auth:{fromContext:async()=>null,fromUpgrade:async req=>req.headers.cookie==='orb_fixture=local'?{id:user,email:null,accessToken:null}:null},
  stt,tts:createMockTts({chunkCount:4}),provider:{generateFollowUp:async()=>second,generateReflection:async()=>{throw Error('unused')}}})
gateway.attach(http)
const runDir=await mkdtemp(join(tmpdir(),'mirror-orb-smoke-'))
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function until(check, label, max=20000){const start=Date.now();while (!await check()){if(Date.now()-start>max)throw Error(label);await pause(50)}}
let browser
try{
  const wav=join(runDir,'candidate.wav');await writeFile(wav,fixtureWav())
  await new Promise(r=>http.listen(0,'127.0.0.1',r))
  const origin='http://127.0.0.1:'+http.address().port
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,args:[
    '--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-proxy-server','--disable-background-networking','--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+wav,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone'],reducedMotion:'reduce'})
  await ctx.addCookies([{name:'orb_fixture',value:'local',url:origin}]);await ctx.route('**/*',r=>
    new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const page=await ctx.newPage();page.setDefaultTimeout(10000)
  const events=[], commands=[], pageErrors=[]
  let sentPcm=0
  page.on('pageerror',e=>pageErrors.push(e.message))
  page.on('websocket',ws=>{
    assert.equal(ws.url(),origin.replace('http:','ws:')+'/ws/voice')
    ws.on('framereceived',f=>{if(typeof f.payload==='string')events.push(JSON.parse(f.payload))})
    ws.on('framesent',f=>{if(typeof f.payload==='string')commands.push(JSON.parse(f.payload));else sentPcm++})
  })
  await page.addInitScript(() => {
    window.nudgeObserved = new Set()
    new MutationObserver(() => {
      const state = document.querySelector('.practice-companion')?.getAttribute('data-state')
      if (state) window.nudgeObserved.add(state)
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state'] })
  })
  await page.goto(origin)
  await page.getByRole('heading',{name:first}).waitFor()
  assert.equal(commands.length,0,'no voice connection until the candidate starts it')
  await page.getByRole('button',{name:/^(Speak|Speak my answers)$/}).first().click()
  await until(()=>quiet>=100,'did not observe 2 seconds of quiet PCM following non-silent input').catch(err=>{throw Error(err.message+'; capture='+JSON.stringify({received,sentPcm,voiced,quiet,events:events.map(e=>e.type),pageErrors}))})
  const q=events.find(e=>e.type==='question')
  assert.ok(q?.turnId)
  assert.ok(events.some(e=>e.type==='partial_transcript'&&e.payload.text===transcript))
  assert.ok(commands.some(e=>e.type==='playback_complete'))
  assert.equal(commands.filter(e=>e.type==='finalize_turn').length,0)
  assert.equal((await repo.getTurns(user,interview.id)).length,0)
  assert.equal(finalized,0)
  assert.equal(await page.getByRole('heading',{name:first}).count(),1)
  const heldMs=quiet*20
  const mascot = page.locator('.practice-companion')
  await page.locator('.practice-companion[data-state="listening"]').waitFor()
  await until(() => mascot.locator('img').evaluateAll(imgs => imgs.length === 3 && imgs.every(img=>img.complete && img.naturalWidth>0)), 'Nudge poses did not load')
  assert.equal(await mascot.locator('img[data-active="true"]').getAttribute('src'), '/nudge/ready.webp')
  assert.ok(await page.evaluate(() => window.nudgeObserved.has('speaking')), 'Nudge never reflected the speaking state')
  assert.equal(await mascot.locator('.practice-companion__body').evaluate(el=>getComputedStyle(el).animationName), 'none', 'reduced motion was ignored')
  assert.equal(await page.getByRole('textbox').count(),0,'voice room should not open a typing panel')
  const captions=page.getByRole('button',{name:'Captions',exact:true})
  assert.equal(await captions.getAttribute('aria-pressed'),'false')
  await captions.click()
  await page.getByLabel('Live captions').getByText(transcript,{exact:false}).last().waitFor()
  const assistance=async(button,type,arrived)=>{
    const before=events.length
    await page.getByRole('button',{name:button,exact:true}).click()
    await until(()=>events.slice(before).some(e=>e.turnId===q.turnId && arrived(e)),type+' did not keep the current turn')
    await until(()=>events.slice(before).some(e=>e.type==='state'&&e.payload.state==='listening'),type+' did not resume listening')
    assert.ok(commands.some(e=>e.type===type))
    assert.equal(finalized,0);assert.equal((await repo.getTurns(user,interview.id)).length,0)
  }
  await assistance('Ask for a hint','request_hint',e=>e.type==='nudge'&&e.payload.reason==='requested_hint')
  await assistance('Repeat question aloud','repeat_question',e=>e.type==='question'&&e.payload.repeated===true)
  await page.getByLabel('Live captions').getByText(transcript,{exact:false}).last().waitFor()
  const moment=page.getByRole('button',{name:'Give me a moment',exact:true})
  const resume=page.getByRole('button',{name:'Resume speaking',exact:true})
  const done=page.getByRole('button',{name:'I’m done',exact:true})
  const muteEvents=()=>commands.filter(e=>e.type==='mute').map(e=>e.payload.muted)
  await moment.click()
  await page.getByText('Microphone muted while you think',{exact:true}).waitFor()
  await page.locator('.practice-companion[data-state="resting"]').waitFor()
  assert.equal(await mascot.locator('img[data-active="true"]').getAttribute('src'), '/nudge/resting.webp')
  await until(()=>muteEvents().at(-1)===true,'hold did not send mute')
  assert.ok(await done.isDisabled())
  assert.ok(await page.getByRole('heading',{name:first}).isVisible())
  assert.ok(await page.getByLabel('Live captions').getByText(transcript,{exact:false}).last().isVisible())
  assert.equal(await page.getByRole('alertdialog').count(),0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false)
  const heldFrames=sentPcm
  const heldEvents=events.length
  await page.keyboard.press('m') // Mute shortcut must not defeat the hold.
  await pause(750)
  assert.equal(sentPcm,heldFrames,'browser sent PCM while candidate was thinking')
  assert.ok(!events.slice(heldEvents).some(e=>e.type==='nudge'||e.type==='turn_accepted'),'server changed the turn while holding')
  assert.equal(finalized,0)
  if(process.env.ORB_QA_SCREENSHOT) await page.screenshot({path:process.env.ORB_QA_SCREENSHOT})
  await resume.click()
  await page.getByText('Microphone on',{exact:true}).waitFor()
  await until(()=>sentPcm>heldFrames && muteEvents().at(-1)===false,'explicit resume did not restart audio')
  // A manual mute must survive entering and leaving think time.
  await page.getByRole('button',{name:'Mute microphone',exact:true}).click()
  await moment.click()
  await resume.click()
  await page.getByText('Microphone muted',{exact:true}).waitFor()
  assert.ok(await done.isDisabled())
  await page.getByRole('button',{name:'Unmute microphone',exact:true}).click()
  await page.getByText('Microphone on',{exact:true}).waitFor()

  await page.getByRole('button',{name:/^(I[’']m done|Send answer)$/i}).first().click()
  await until(()=>events.some(e=>e.type==='turn_accepted'),'explicit finish did not accept the answer')
  await until(()=>events.some(e=>e.type==='question'&&e.payload.questionIndex===1),'no next question')
  const turns=await repo.getTurns(user,interview.id)
  assert.equal(turns.length,1);assert.equal(turns[0].transcriptSource,'voice')
  assert.ok(Object.values(turns[0]).includes(transcript),'saved turn lacks exact synthetic transcript')
  assert.equal(finalized,1);assert.equal(commands.filter(e=>e.type==='finalize_turn').length,1)
  assert.equal(events.filter(e=>e.type==='turn_accepted'&&e.turnId===q.turnId).length,1)
  await page.close()
  // Separately verify that blocked microphone permissions leave the same question
  // answerable by typing, without any WebSocket or hidden retry.
  const blocked=await ctx.newPage()
  blocked.setDefaultTimeout(10000)
  let blockedSockets=0
  blocked.on('websocket',()=>blockedSockets++)
  await blocked.addInitScript(()=>{
    navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Permission denied','NotAllowedError')}
  })
  await blocked.goto(origin)
  await blocked.getByRole('button',{name:/^(Speak|Speak my answers)$/}).first().click()
  await blocked.getByRole('alert').getByText(/Microphone unavailable/).waitFor()
  await blocked.getByRole('textbox',{name:'Your answer'}).fill('I can answer by typing.')
  await blocked.getByRole('heading',{name:first}).waitFor()
  assert.equal(blockedSockets,0)
  await blocked.close()
  const screen=await ctx.newPage()
  screen.setDefaultTimeout(10000)
  await screen.goto(origin+'/?screen')
  await screen.locator('.room-orb').waitFor()
  assert.equal(await screen.locator('.practice-companion').count(),0)
  await screen.getByRole('button',{name:/^(Speak|Speak my answers)$/}).first().click()
  await screen.getByRole('button',{name:'Repeat question aloud'}).waitFor()
  assert.ok(await screen.getByRole('button',{name:'Mute microphone'}).isVisible())
  assert.equal(await screen.getByRole('button',{name:'Give me a moment'}).count(),0)
  assert.equal(await screen.getByRole('button',{name:'Ask for a hint'}).count(),0)
  assert.equal(await screen.getByRole('button',{name:'Pause'}).count(),0)
  await screen.keyboard.press('k')
  assert.equal(await screen.getByRole('button',{name:'Resume speaking'}).count(),0)
  assert.deepEqual(pageErrors,[])
  console.log('ORB BROWSER PASS: 390px room, browser mic → '+received+' PCM frames → loopback gateway; '+heldMs+'ms recorded quiet with zero commits; on-demand hint + repeated question preserved the turn and captions; candidate hold sent zero PCM and needed explicit resume; manual mute survived hold; denied microphone fell back to the same question; screening stayed unpausable; explicit finish → exactly one persisted voice answer and question 2. Scripted STT, silent TTS; no hosted providers.')
}finally{
  await browser?.close();gateway.close();await new Promise(r=>http.close(r));await rm(runDir,{recursive:true,force:true})
}
