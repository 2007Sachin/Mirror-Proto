// Synthetic loopback-only acceptance harness. Requires PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE.
// Run with node --import tsx scripts/neon-local-browser.mjs; never connects to a hosted service.
import { PGlite } from '@electric-sql/pglite'
import { generateKeyPair,exportJWK,createLocalJWKSet,SignJWT } from 'jose'
import { serve } from '@hono/node-server'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { pathToFileURL } from 'node:url'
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
 await db.query('insert into mirror_staging.portable_profiles(user_id,data) values($1::uuid,$2::jsonb)',['00000000-0000-0000-0000-000000000001',JSON.stringify(profile)])
 for(const file of ['003_runtime_rls.sql','004_invited_identity.sql','005_atomic_attempt.sql']) await db.exec(await readFile(`neon/staging/${file}`,'utf8'))
 await db.exec('reset search_path; set role mirror_staging_runtime')
 const owned={forIdentity:(iss,sub)=>({query:async(q,params=[])=>db.transaction(async tx=>{await tx.query("select set_config('search_path','mirror_staging,pg_catalog',true),set_config('mirror.issuer',$1,true),set_config('mirror.subject',$2,true)",[iss,sub]);return tx.query(q,params)})})}
 const {publicKey,privateKey}=await generateKeyPair('EdDSA',{extractable:true});const keys=createLocalJWKSet({keys:[{...await exportJWK(publicKey),kid:'fixture',alg:'EdDSA'}]})
 const tokens={};for(const id of ['alice','bob'])tokens[id]=await new SignJWT({email:`${id}@example.invalid`}).setProtectedHeader({alg:'EdDSA',kid:'fixture'}).setIssuer(issuer).setAudience(issuer).setSubject(id).setIssuedAt().setExpirationTime('10m').sign(privateKey)
 const app=createNeonStagingApp({mode:'neon-local-staging',voice:'disabled',siteOrigin:'http://127.0.0.1:3000',databaseUrl:'unused',authBaseUrl:issuer,jwksUrl:issuer+'/jwks'},{db:owned,keys})
 server=serve({fetch:app.fetch,hostname:'127.0.0.1',port:8795})
 vite=spawn('./node_modules/.bin/vite',['--host','127.0.0.1','--strictPort'],{env:{...process.env,MIRROR_LOCAL_STAGING:'1',VITE_MIRROR_AUTH_PROVIDER:'neon-local-staging',VITE_LOCAL_ATOMIC_PROOF:'1',VITE_NEON_AUTH_URL:issuer+'/neondb/auth'},stdio:'ignore'})
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:3000/')).ok)break}catch{};await new Promise(r=>setTimeout(r,200))}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'],headless:true})
 page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(12000);let signed=null
 await page.route('**/*',async route=>{const req=route.request(),url=new URL(req.url());if(url.hostname==='auth.example.invalid'){
  const cors={'access-control-allow-origin':'http://127.0.0.1:3000','access-control-allow-credentials':'true','access-control-allow-headers':'content-type,authorization,x-force-fetch','access-control-allow-methods':'GET,POST,OPTIONS','access-control-expose-headers':'set-auth-jwt'}
  if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:cors})
  if(url.pathname.endsWith('/sign-in/email')){signed=req.postDataJSON().email.startsWith('bob')?'bob':'alice';return route.fulfill({json:{user:{id:signed,email:`${signed}@example.invalid`},token:'opaque'},headers:cors})}
  if(url.pathname.endsWith('/sign-out')){signed=null;return route.fulfill({json:{success:true},headers:cors})}
  if(url.pathname.endsWith('/get-session'))return route.fulfill({json:signed?{session:{id:'s',userId:signed,token:'opaque',expiresAt:new Date(Date.now()+3600000).toISOString()},user:{id:signed,email:`${signed}@example.invalid`,emailVerified:true,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}}:null,headers:{...cors,'set-auth-jwt':signed?tokens[signed]:''}})
  return route.fulfill({status:404,json:{error:'unsupported'},headers:cors})
 }if(!['localhost','127.0.0.1'].includes(url.hostname))return route.abort();return route.continue()})
 const login=async(email)=>{await page.getByLabel('Email').fill(email);await page.getByLabel('Password').fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click()}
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
} catch(e) {console.error('FAILED:',e.message);if(page){console.log('URL:',page.url());console.log('HEADINGS:',await page.getByRole('heading').allTextContents());console.log('BUTTONS:',await page.getByRole('button').allTextContents());console.log('ALERTS:',await page.getByRole('alert').allTextContents())}process.exitCode=1} finally {if(browser)await browser.close();if(vite)vite.kill();if(server)await new Promise(r=>server.close(r));await db.close()}
