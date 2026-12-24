import fs from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {uploadImage,saveReservation,listReservations,changeReservation} from '../src/reservations.mjs';
const repository='mijitaku-training/mijitaku-training.github.io';
if(process.env.REPOSITORY!==repository)throw Error('Training repository only');
const env={REPOSITORY:repository},token=process.env.GH_TOKEN;
const initial=await listReservations(env,token);
const schedulerTest=['reserve-scheduler','cleanup-scheduler'].includes(process.env.TEST_ACTION);
const testNumbers=schedulerTest?[7]:[1,3,5];
const testNumber=testNumbers.find(n=>!initial.some(j=>j.revision===String(n).padStart(32,'0')))||testNumbers.at(-1);
const revision=String(testNumber).padStart(32,'0'),cancelRevision=String(testNumber+1).padStart(32,'0'),issueId=`2000-0${testNumber}`;
const context={window:{}};vm.runInNewContext(await fs.readFile('site-data.js','utf8'),context,{timeout:1000});
const data=context.window.MIJITAKU_SITE_DATA;
if(['cleanup','cleanup-scheduler'].includes(process.env.TEST_ACTION)) {
 let removed=0;
 for(const n of testNumbers) {
  const id=`2000-0${n}`,rev=String(n).padStart(32,'0');
  const issue=data.issues.find(i=>i.id===id);
  if(!issue)continue;
  assert.equal(issue.folder,`${id}-${rev}`);
  const job=JSON.parse(await fs.readFile(`publishing/jobs/${rev}.json`,'utf8'));
  assert.equal(job.status,'published','Wait for live publication verification before cleanup');
  data.issues=data.issues.filter(i=>i.id!==id);removed++;
 }
 if(!removed){console.log('No test issue in catalogue');process.exit(0);}
 await fs.writeFile('site-data.js','window.MIJITAKU_SITE_DATA = '+JSON.stringify(data,null,2)+';\n');
 const git=(...args)=>execFileSync('git',args,{stdio:'inherit'});
 git('add','site-data.js');git('commit','-m','Remove verified training test issue from catalogue');git('push','origin','HEAD:main');
 console.log('Test issue removed from catalogue; publication evidence retained');
} else {
 assert.equal(data.issues.some(i=>i.id===issueId),false,'Test issue already exists');
 assert.equal(initial.some(j=>[revision,cancelRevision].includes(j.revision)),false,'Test already reserved; inspect existing result');
 const source=data.issues.find(i=>i.latest)||data.issues[0];
 const bytes=await fs.readFile(`viewer/issues/${source.folder}/p-01.webp`);
 const image=await uploadImage(env,token,bytes.toString('base64'));
 const input={revision,issueId,publishAt:new Date(Date.now()+120000).toISOString(),images:[image,image]};
 const saved=await saveReservation(env,token,input,'training-workflow-test');
 assert.equal(saved.job.status,'reserved');assert.equal(saved.alreadySaved,false);
 const duplicate=await saveReservation(env,token,input,'training-workflow-test');assert.equal(duplicate.alreadySaved,true);
 await saveReservation(env,token,{...input,revision:cancelRevision,issueId:`2000-0${testNumber+1}`},'training-workflow-test');
 await changeReservation(env,token,cancelRevision,'cancel');
 const jobs=await listReservations(env,token);
 assert.equal(jobs.filter(j=>j.revision===revision).length,1);
 assert.equal(jobs.find(j=>j.revision===cancelRevision).status,'cancelled');
 const summary=`Training reservation saved: ${issueId}, revision ${revision}, due ${saved.job.publishAt}. Upload, save, duplicate save and cancellation verified against GitHub. Waiting for scheduled publication.\n`;
 console.log(summary);if(process.env.GITHUB_STEP_SUMMARY)await fs.appendFile(process.env.GITHUB_STEP_SUMMARY,summary);
}
