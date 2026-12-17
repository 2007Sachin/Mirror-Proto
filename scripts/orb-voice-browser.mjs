// Run from the repository root: PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs
// CHROMIUM_EXECUTABLE=/path/to/chromium node --import tsx scripts/orb-voice-browser.mjs
// No credentials or external services. Real Interview/RoomOrb, voice hook, browser capture,
// PCM playback, socket, gateway and memory repo. Only browser input, identity and providers
// are fixtures. Synthetic audio + injected transcript do NOT test speech recognition quality.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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
const interview = await repo.createInterview(user, { role: 'Product Analyst', industry: 'Technology / SaaS', openingQuestion: first })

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
const noop=()=>{}
function App(){
  const [question,setQuestion]=useState(${JSON.stringify(first)}),[index,setIndex]=useState(0),[answer,setAnswer]=useState('')
  const voice=useVoiceSession({onQuestion:(q,i)=>{setQuestion(q);setIndex(i)}})
  return <Interview question={question} questionIndex={index} totalDots={4} isLast={false}
    focusLabel="Product Analyst" answers={[]} orb={voice.orbState} voice={voice} flowText={null}
    canRetry={false} waiting={false} busy={false} answer={answer} setAnswer={setAnswer}
    sessionId={${JSON.stringify(interview.id)}} onSubmit={()=>{throw Error('Unexpected typed answer')}}
    onSwitchToType={()=>voice.continueByTyping()} onSwitchToSpeak={()=>voice.start(${JSON.stringify(interview.id)},'coached')}
    onEnd={voice.stop} onContinueLater={voice.stop} onRetry={noop} coachMode="coached" calmMotion />
}
createRoot(document.getElementById('root')).render(<App />)`
const bundle = await build({stdin:{contents:source,resolveDir:process.cwd(),loader:'tsx'},bundle:true,
  outfile:'orb-fixture.js',write:false,jsx:'automatic',platform:'browser',
  define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},logLevel:'silent'})
const assets = Object.fromEntries(bundle.outputFiles.map(f=>['/'+f.path.split('/').at(-1),f.contents]))
const html = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/orb-fixture.css"><div id="root"></div><script src="/orb-fixture.js"></script>'
const http = createServer((req,res)=>{
  if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end(html);return}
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
    '--no-sandbox','--no-proxy-server','--disable-background-networking','--autoplay-policy=no-user-gesture-required',
    '--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+wav,
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']})
  const ctx=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone'],reducedMotion:'reduce'})
  await ctx.addCookies([{name:'orb_fixture',value:'local',url:origin}]);await ctx.route('**/*',r=>
    new URL(r.request().url()).origin===origin?r.continue():r.abort())
  const page=await ctx.newPage();page.setDefaultTimeout(10000)
  const events=[], commands=[], pageErrors=[]
  page.on('pageerror',e=>pageErrors.push(e.message))
  page.on('websocket',ws=>{
    assert.equal(ws.url(),origin.replace('http:','ws:')+'/ws/voice')
    ws.on('framereceived',f=>{if(typeof f.payload==='string')events.push(JSON.parse(f.payload))})
    ws.on('framesent',f=>{if(typeof f.payload==='string')commands.push(JSON.parse(f.payload))})
  })
  await page.goto(origin)
  await page.getByRole('heading',{name:first}).waitFor()
  await page.getByRole('button',{name:/^(Speak|Speak my answers)$/}).first().click()
  await until(()=>quiet>=100,'did not observe 2 seconds of quiet PCM following non-silent input')
  const q=events.find(e=>e.type==='question')
  assert.ok(q?.turnId)
  assert.ok(events.some(e=>e.type==='partial_transcript'&&e.payload.text===transcript))
  assert.ok(commands.some(e=>e.type==='playback_complete'))
  assert.equal(commands.filter(e=>e.type==='finalize_turn').length,0)
  assert.equal((await repo.getTurns(user,interview.id)).length,0)
  assert.equal(finalized,0)
  assert.equal(await page.getByRole('heading',{name:first}).count(),1)
  const heldMs=quiet*20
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
  if(process.env.ORB_QA_SCREENSHOT) await page.screenshot({path:process.env.ORB_QA_SCREENSHOT})
  await page.getByRole('button',{name:/^(I[’']m done|Send answer)$/i}).first().click()
  await until(()=>events.some(e=>e.type==='turn_accepted'),'explicit finish did not accept the answer')
  await until(()=>events.some(e=>e.type==='question'&&e.payload.questionIndex===1),'no next question')
  const turns=await repo.getTurns(user,interview.id)
  assert.equal(turns.length,1);assert.equal(turns[0].transcriptSource,'voice')
  assert.ok(Object.values(turns[0]).includes(transcript),'saved turn lacks exact synthetic transcript')
  assert.equal(finalized,1);assert.equal(commands.filter(e=>e.type==='finalize_turn').length,1)
  assert.equal(events.filter(e=>e.type==='turn_accepted'&&e.turnId===q.turnId).length,1)
  assert.deepEqual(pageErrors,[])
  console.log('ORB BROWSER PASS: 390px room, browser mic → '+received+' PCM frames → loopback gateway; '+heldMs+'ms recorded quiet with zero commits; on-demand hint + repeated question preserved the turn and captions; explicit finish → exactly one persisted voice answer and question 2. Scripted STT, silent TTS; no hosted providers.')
}finally{
  await browser?.close();gateway.close();await new Promise(r=>http.close(r));await rm(runDir,{recursive:true,force:true})
}
