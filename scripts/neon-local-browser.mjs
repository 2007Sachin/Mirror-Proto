// Synthetic loopback-only acceptance harness. Requires PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE.
// Run with node --import tsx scripts/neon-local-browser.mjs; never connects to a hosted service.
// For a prebuilt run, build with VITE_MIRROR_AUTH_PROVIDER=neon-local-staging VITE_LOCAL_ATOMIC_PROOF=1
// VITE_NEON_AUTH_URL=https://auth.example.invalid/neondb/auth, then set MIRROR_QA_PREBUILT=1.
import { PGlite } from '@electric-sql/pglite'
import { generateKeyPair,exportJWK,createLocalJWKSet,SignJWT } from 'jose'
import { serve } from '@hono/node-server'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { analyticsLabsJourney } from './analytics-labs-journey.mjs'
import { createNeonStagingApp } from '../server/staging/bootstrap.ts'
if (!process.env.PLAYWRIGHT_MODULE || !process.env.CHROMIUM_EXECUTABLE) throw Error('Set PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE to local installed files')
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href)
const db=new PGlite();let vite,server,browser,page
try {
 await db.exec('create role mirror_staging_runtime nologin nobypassrls')
 for(const file of ['001_base.sql','002_progress.sql']) await db.exec(await readFile(`neon/staging/${file}`,'utf8'))
 const issuer='https://auth.example.invalid'
 await db.exec(`insert into mirror_staging.portable_users(id) values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'); insert into mirror_staging.portable_identities values ('https://auth.example.invalid','alice','00000000-0000-0000-0000-000000000001'),('https://auth.example.invalid','bob','00000000-0000-0000-0000-000000000002');`)
 const profile={role:'Data Analyst',story:'I improved a report.',pressureQuestion:'What did you do?',pressureAnswer:'I joined tables.',summary:'I checked counts.',focus:'Explain a SQL join',firstQuestion:'How did you check the join?',resumeText:null,resumeName:null,mode:'text'}
 for (const uid of ['00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002']) await db.query('insert into mirror_staging.portable_profiles(user_id,data) values($1::uuid,$2::jsonb)',[uid,JSON.stringify(profile)])
 for(const file of ['003_runtime_rls.sql','004_invited_identity.sql','005_atomic_attempt.sql']) await db.exec(await readFile(`neon/staging/${file}`,'utf8'))
 await db.exec("insert into mirror_staging.portable_invites values ('https://auth.example.invalid','new-invited'), ('https://auth.example.invalid','skipped-invited'), ('https://auth.example.invalid','analytics-invited')")
 await db.exec('reset search_path; set role mirror_staging_runtime')
 const owned={forIdentity:(iss,sub)=>({query:async(q,params=[])=>db.transaction(async tx=>{await tx.query("select set_config('search_path','mirror_staging,pg_catalog',true),set_config('mirror.issuer',$1,true),set_config('mirror.subject',$2,true)",[iss,sub]);return tx.query(q,params)})})}
 const {publicKey,privateKey}=await generateKeyPair('EdDSA',{extractable:true});const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'fixture',alg:'EdDSA'}]})
 const tokens={};for(const id of ['alice','bob','new-invited','skipped-invited','analytics-invited'])tokens[id]=await new SignJWT({email:`${id}@example.invalid`}).setProtectedHeader({alg:'EdDSA',kid:'fixture'}).setIssuer(issuer).setAudience(issuer).setSubject(id).setIssuedAt().setExpirationTime('10m').sign(privateKey)
 const app=createNeonStagingApp({mode:'neon-local-staging',voice:'disabled',siteOrigin:'http://127.0.0.1:3000',databaseUrl:'unused',authBaseUrl:issuer,jwksUrl:issuer+'/jwks'},{db:owned,keys})
 server=serve({fetch:app.fetch,hostname:'127.0.0.1',port:8795})
 vite=spawn('./node_modules/.bin/vite',[...(process.env.MIRROR_QA_PREBUILT==='1'?['preview','--port','3000']:[]),'--host','127.0.0.1','--strictPort'],{env:{...process.env,MIRROR_LOCAL_STAGING:'1',VITE_MIRROR_AUTH_PROVIDER:'neon-local-staging',VITE_LOCAL_ATOMIC_PROOF:'1',VITE_NEON_AUTH_URL:issuer+'/neondb/auth'},stdio:'ignore'})
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:3000/')).ok)break}catch{};await new Promise(r=>setTimeout(r,200))}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],headless:true})
 page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(18000);page.setDefaultNavigationTimeout(60000);let signed=null,failNextPracticeProfile=true
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.hostname==='auth.example.invalid'){
  const cors={'access-control-allow-origin':'http://127.0.0.1:3000','access-control-allow-credentials':'true','access-control-allow-headers':'content-type,authorization,x-force-fetch','access-control-allow-methods':'GET,POST,OPTIONS','access-control-expose-headers':'set-auth-jwt'}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors})
  if(url.pathname.endsWith('/sign-in/email')){const user=req.postDataJSON().email.split('@')[0];signed=Object.hasOwn(tokens,user)?user:'alice';return route.fulfill({json:{user:{id:signed,email:`${signed}@example.invalid`},token:'opaque'},headers:cors})}
  if(url.pathname.endsWith('/request-password-reset'))return route.fulfill({json:{status:true,message:'If the account exists, check email.'},headers:cors})
  if(url.pathname.endsWith('/reset-password')){const body=req.postDataJSON();if(body.token!=='synthetic-reset-token')return route.fulfill({status:400,json:{message:'Invalid token'},headers:cors});return route.fulfill({json:{status:true},headers:cors})}
  if(url.pathname.endsWith('/sign-out')){signed=null;return route.fulfill({json:{success:true},headers:cors})}
  if(url.pathname.endsWith('/get-session'))return route.fulfill({json:signed?{session:{id:'s',userId:signed,token:'opaque',expiresAt:new Date(Date.now()+3600000).toISOString()},user:{id:signed,email:`${signed}@example.invalid`,emailVerified:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}}:null,headers:{...cors,'set-auth-jwt':signed?tokens[signed]:''}})
  return route.fulfill({status:404,json:{error:'unsupported'},headers:cors})
 }if(url.origin==='http://127.0.0.1:3000'&&url.pathname==='/api/profile'&&req.method()==='PUT'&&signed==='new-invited'&&failNextPracticeProfile){failNextPracticeProfile=false;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'synthetic temporary failure'})})}if(!['localhost','127.0.0.1'].includes(url.hostname))return route.abort();return route.continue()})
 const login=async(email)=>{await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click()}
 if (process.env.MIRROR_QA_ANALYTICS_ONLY === '1') {
  await analyticsLabsJourney(page, login)
 } else {
 await page.goto('http://127.0.0.1:3000/workspace',{waitUntil:'domcontentloaded'});await login('alice@example.invalid');await page.getByRole('button',{name:'Account'}).waitFor();console.log('signed in and reached Today')
 await page.goto('http://127.0.0.1:3000/rehearsals',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Practise one answer'}).click();await page.getByRole('button',{name:'Use an example'}).click();await page.getByRole('button',{name:'Get my question'}).click();await page.getByRole('textbox',{name:'Your first answer'}).fill('I joined sessions to orders to check the totals.');await page.getByRole('button',{name:'Get feedback'}).click();await page.getByRole('textbox',{name:'Your second answer'}).fill('I joined sessions to orders and checked the counts.');await page.getByRole('button',{name:'Compare my answers'}).click();await page.getByLabel('What are you preparing for?').fill('Data Analyst');await page.getByRole('button',{name:'Save both takes'}).click();await page.getByRole('heading',{name:'Next time you practise'}).waitFor();console.log('saved rehearsal via scoped API')
 await page.goto('http://127.0.0.1:3000/reports',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Begin a practice'}).click();await page.getByRole('button',{name:'Type my answers'}).click();await page.getByRole('textbox',{name:'Your answer'}).fill('I joined sessions to orders and checked the row counts before presenting the result to my team.');await page.getByRole('button',{name:'Send answer',exact:true}).last().click();await page.waitForTimeout(600);await page.getByRole('button',{name:'Continue later'}).last().click();await page.getByRole('button',{name:'Pick it up'}).waitFor();console.log('typed first answer and returned to Today');await page.getByRole('button',{name:'Pick it up'}).click();
 for(let i=1;i<5;i++){await page.getByRole('textbox',{name:'Your answer'}).fill(`I checked the SQL joins carefully and shared synthetic example number ${i} with the team.`);await page.getByRole('button',{name:i===4?'Finish':'Send answer',exact:true}).last().click();await page.waitForTimeout(500)}
 await page.getByRole('heading',{name:'Try this answer again'}).waitFor();console.log('completed typed interview and opened evidence report')
 await page.getByRole('button',{name:'Practise a related SQL join'}).click();await page.getByRole('button',{name:'Your query',exact:true}).click();await page.getByRole('button',{name:'Skip',exact:true}).click();await page.getByRole('textbox',{name:'SQL query'}).fill('SELECT 1 AS value');const savedAttempt=page.waitForResponse(r=>r.url().endsWith('/api/practice/attempts') && r.request().method()==='POST');await page.getByRole('button',{name:'Run',exact:true}).click();const attempt=await savedAttempt;if(attempt.status()!==201)throw Error(`SQL attempt status ${attempt.status()}`);console.log('ran SQL sandbox and saved an attempt')
 const summary=await fetch('http://127.0.0.1:8795/api/practice/summary',{headers:{authorization:`Bearer ${tokens.alice}`}}).then(r=>r.json());if(!summary.items?.length)throw Error('SQL attempt missing from summary')
 const other=await fetch('http://127.0.0.1:8795/api/practice/summary',{headers:{authorization:`Bearer ${tokens.bob}`}}).then(r=>r.json());if(other.items?.length)throw Error('cross-account progress leaked')
 await page.getByRole('button',{name:'Back to interview review'}).click();await page.getByRole('heading',{name:'Try this answer again'}).waitFor();console.log('returned from SQL to interview review; other account has no progress')
 const assertNoTokens=async()=>{const value=await page.evaluate(()=>JSON.stringify({local:{...localStorage},session:{...sessionStorage}}));if(Object.values(tokens).some(t=>value.includes(t)))throw Error('test token persisted in browser storage')};await assertNoTokens()
 await page.getByRole('button',{name:'Account'}).click();await page.getByRole('button',{name:'Sign out'}).click();await page.getByLabel('Email').waitFor();console.log('signed out to login')
 await login('bob@example.invalid');await page.getByRole('button',{name:'Account'}).waitFor();const bobRehearsals=page.waitForResponse(r=>r.url().endsWith('/api/prep-rehearsals') && r.request().method()==='GET');await page.goto('http://127.0.0.1:3000/rehearsals',{waitUntil:'domcontentloaded'});const bobResult=await bobRehearsals;if(bobResult.status()!==200 || (await bobResult.json()).rehearsals.length)throw Error('cross-account rehearsal visible');await page.getByRole('button',{name:'Practise one answer'}).waitFor();console.log('second account signed in without first account rehearsal')
 await assertNoTokens();console.log('no test token in browser storage')
 await page.goto('http://127.0.0.1:3000/workspace',{waitUntil:'domcontentloaded'});await page.getByRole('button',{name:'Account',exact:true}).click();await page.getByRole('button',{name:'Sign out'}).click();await page.getByLabel('Email').waitFor()
 await page.goto('http://127.0.0.1:3000/forgot-password',{waitUntil:'domcontentloaded'});await page.getByLabel('Email').fill('invited@example.invalid');await page.getByRole('button',{name:'Send setup link'}).click();await page.getByRole('heading',{name:'Check your email'}).waitFor()
 await page.goto('http://127.0.0.1:3000/reset-password?token=synthetic-reset-token',{waitUntil:'domcontentloaded'});await page.getByRole('textbox',{name:'Password'}).waitFor();if(new URL(page.url()).search)throw Error('reset token remained in browser URL');if(await page.getByRole('alert').count())throw Error('valid reset link was marked invalid');await page.getByRole('textbox',{name:'Password'}).fill('synthetic-new-password');await page.getByRole('button',{name:'Save password'}).click();await page.getByRole('heading',{name:'Password saved'}).waitFor();console.log('forgot-password and reset-password routes completed against loopback auth mock')
 await page.goto('http://127.0.0.1:3000/reset-password?error=INVALID_TOKEN&token=synthetic-invalid-token',{waitUntil:'domcontentloaded'});await page.getByRole('alert').waitFor();if(new URL(page.url()).search)throw Error('invalid reset token remained in browser URL');if(!(await page.getByRole('button',{name:'Save password'}).isDisabled()))throw Error('invalid reset callback still allowed submit');if((await page.getByRole('alert').textContent()).includes('synthetic-invalid-token'))throw Error('invalid token leaked into UI');console.log('invalid reset link cleared and blocked without provider request')
 await page.goto('http://127.0.0.1:3000/login',{waitUntil:'domcontentloaded'})
 await login('new-invited@example.invalid')
 await page.getByRole('heading',{name:'Set up your practice'}).waitFor()
 const unseededProfile=await fetch('http://127.0.0.1:8795/api/profile',{headers:{authorization:`Bearer ${tokens['new-invited']}`}})
 if(unseededProfile.status!==404)throw Error('new invite should have no profile')
 await page.getByLabel('Data Analyst').check()
 await page.getByLabel('SQL',{exact:true}).check()
 await page.getByRole('button',{name:'See my first question'}).click()
 await page.getByRole('alert').waitFor()
 await page.reload({waitUntil:'domcontentloaded'})
 await page.getByRole('heading',{name:'Set up your practice'}).waitFor()
 if(!(await page.getByLabel('SQL',{exact:true}).isChecked()))throw Error('failed save lost setup choices')
 await page.getByRole('button',{name:'See my first question'}).click()
 const question='You had 120 orders. After joining payment attempts, the report shows 147. What would you check first?'
 await page.getByText(question,{exact:true}).waitFor()
 await page.getByText('Voice is unavailable here. You can still practise by typing.').waitFor()
 if(await page.getByRole('button',{name:'Answer by voice'}).count()||await page.getByRole('navigation').count())throw Error('first-run unexpectedly opened voice or the dashboard')
 await page.getByRole('button',{name:'Edit setup'}).click()
 if(!(await page.getByLabel('Data Analyst').isChecked()))throw Error('editing lost selected role')
 await page.getByRole('button',{name:'See my first question'}).click()
 await page.getByText(question,{exact:true}).waitFor()
 if(process.env.MENTOR_QA_SCREENSHOT)await page.screenshot({path:process.env.MENTOR_QA_SCREENSHOT,fullPage:true})
 const ids=[]
 for(const [index,answer] of ['One order can have multiple payment attempts. I would compare distinct order IDs before and after the join.','I would compare distinct order IDs before and after the join. I expect 120 unique orders and 147 joined rows.'].entries()){
  const creating=page.waitForResponse(r=>r.url().endsWith('/api/interviews')&&r.request().method()==='POST')
  await page.getByRole('button',{name:index?'Try again by typing':'Type instead',exact:true}).click()
  const response=await creating
  if(response.status()!==201)throw Error('first-rep create status '+response.status())
  const created=await response.json()
  if(created.role!=='Data Analyst'||created.questionCap!==1||created.questions.length!==1||created.questions[0]!==question)throw Error('first rep is not one role-specific ungreeted question')
  ids.push(created.id)
  await page.getByRole('textbox',{name:'Your answer'}).fill(answer)
  if(!index){
   await page.reload({waitUntil:'domcontentloaded'})
   await page.getByRole('textbox',{name:'Your answer'}).waitFor()
   if((await page.getByRole('textbox',{name:'Your answer'}).inputValue())!==answer)throw Error('open first rep or typed draft not restored')
  }
  await page.getByRole('button',{name:'Get feedback',exact:true}).click()
  await page.getByRole('heading',{name:index?'Your second take added the missing detail':'Say what result would confirm it'}).waitFor()
  if(!index){
   await page.getByText(/You named a count of distinct orders/).waitFor()
   await page.reload({waitUntil:'domcontentloaded'})
   await page.getByRole('heading',{name:'Say what result would confirm it'}).waitFor()
  }
  if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error('first feedback overflows 390px')
  const saved=await fetch('http://127.0.0.1:8795/api/interviews/'+created.id,{headers:{authorization:`Bearer ${tokens['new-invited']}`}}).then(r=>r.json())
  if(saved.status!=='completed'||saved.turns.length!==1||saved.turns[0].answer!==answer)throw Error('the one-question take did not persist')
 }
 if(ids[0]===ids[1])throw Error('retry overwrote first take')
 const otherTake=await fetch('http://127.0.0.1:8795/api/interviews/'+ids[0],{headers:{authorization:`Bearer ${tokens.bob}`}})
 if(otherTake.status!==404)throw Error('other account read first rep')
 await page.getByText('Open SQL Join Lab',{exact:true}).click()
 await page.getByText('Every order has a match, but 27 orders have two.',{exact:false}).waitFor()
 await page.getByLabel('Join type').selectOption('left')
 await page.getByLabel('Remove order 120’s only payment attempt').check()
 await page.getByRole('cell',{name:'NULL',exact:true}).waitFor()
 if(await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth))throw Error('SQL lab overflows 390px')
 await page.getByRole('button',{name:'Try a fresh case'}).click()
 await page.getByRole('heading',{name:'Try the same skill in a new case'}).waitFor()
 await page.getByText(/80 tickets were resolved/).waitFor()
 await page.getByRole('button',{name:'Type instead',exact:true}).click()
 await page.getByRole('textbox',{name:'Your answer'}).fill('I would count distinct ticket IDs. I expect 80 unique tickets and 137 joined rows.')
 await page.getByRole('button',{name:'Get feedback',exact:true}).click()
 await page.getByRole('heading',{name:'You gave a result someone could check'}).waitFor()
 if(await page.getByRole('button',{name:'Try a fresh case'}).count())throw Error('fresh-case review loops back to the same exercise')
 await page.getByRole('button',{name:'Go to Today',exact:true}).click()
 await page.getByRole('button',{name:'Account'}).waitFor()
 await page.getByRole('button',{name:'Account'}).click()
 await page.getByRole('button',{name:'Sign out'}).click()
 await page.goto('http://127.0.0.1:3000/login',{waitUntil:'domcontentloaded'})
 await login('skipped-invited@example.invalid')
 await page.getByRole('button',{name:'Try a general question'}).click()
 await page.getByRole('heading',{name:'Your first practice question'}).waitFor()
 const skipped=await fetch('http://127.0.0.1:8795/api/profile',{headers:{authorization:`Bearer ${tokens['skipped-invited']}`}}).then(r=>r.json())
 if(skipped.role!=='Interview practice'||skipped.focus!=='Getting started'||skipped.story!==''||skipped.pressureAnswer!=='')throw Error('general setup captured unexpected personal data')
 console.log('390px new invite: direct setup, failed-save recovery, edit, voice-unavailable fallback, one-question feedback, immediate retry with result comparison, separately saved takes, account isolation, checkpoint recovery, browser SQLite lab, direct fresh case and general start')
 }
} catch(e) {console.error('FAILED:',e.message);if(page){console.log('URL:',page.url());try{console.log('HEADINGS:',await page.getByRole('heading').allTextContents());console.log('BUTTONS:',await page.getByRole('button').allTextContents());console.log('ALERTS:',await page.getByRole('alert').allTextContents())}catch{/* page may have crashed */}}process.exitCode=1} finally {if(browser)await browser.close();if(vite)vite.kill();if(server)await new Promise(r=>server.close(r));await db.close()}
