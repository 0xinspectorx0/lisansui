import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

const bundle = await build({ entryPoints:['lib/memberStatsQueue.ts'], bundle:true, platform:'node', format:'cjs', write:false,
  plugins:[{name:'queue-mocks',setup(b){
    b.onResolve({filter:/^@react-native-async-storage\/async-storage$/},()=>({path:'storage',namespace:'mock'}));
    b.onResolve({filter:/^\.\/sbGateway$/},()=>({path:'gateway',namespace:'mock'}));
    b.onLoad({filter:/storage/,namespace:'mock'},()=>({contents:`export default {getItem:(...a)=>globalThis.__statsStorage.getItem(...a),setItem:(...a)=>globalThis.__statsStorage.setItem(...a)};`,loader:'js'}));
    b.onLoad({filter:/gateway/,namespace:'mock'},()=>({contents:`export const restFetch=(...a)=>globalThis.__statsFetch(...a);`,loader:'js'}));
  }}]});
const filename=path.join(process.cwd(),'scripts/_stats_queue.cjs'); const mod=new Module(filename); mod.filename=filename; mod.paths=Module._nodeModulePaths(path.dirname(filename)); mod._compile(bundle.outputFiles[0].text,filename);
const {MemberStatsQueue}=mod.exports;
const storage = new Map();
globalThis.__statsStorage = { getItem: async key => storage.get(key) ?? null, setItem: async (key,value) => {storage.set(key,value);} };
const server = {questionsSolved:0,testsCompleted:0,netSum:0,courseUsage:{}};
const seen = new Set(); const calls=[]; let responseLost=true; let offline=true;
globalThis.__statsFetch=async (table, query, init) => {
  const body=JSON.parse(init.body); calls.push({table, body});
  if (offline) return {ok:false,status:503,text:async()=> 'offline'};
  const key=body.p_user_id+':'+body.p_session_id+':'+(body.p_question_index ?? 'finish');
  if (!seen.has(key)) {
    seen.add(key);
    if (table.endsWith('completed_quiz')) {server.questionsSolved+=body.p_correct+body.p_wrong;server.netSum+=body.p_correct-body.p_wrong/4;server.testsCompleted++;if(body.p_count_usage) server.courseUsage[body.p_course_id]=(server.courseUsage[body.p_course_id]||0)+1;}
    else if (table.endsWith('answer')) {server.questionsSolved++;server.netSum+=body.p_is_correct ? 1 : -0.25;}
    else {server.testsCompleted++;if(body.p_count_usage) server.courseUsage[body.p_course_id]=(server.courseUsage[body.p_course_id]||0)+1;}
  }
  // Server commits but the response is lost. Retry must not duplicate it.
  if (responseLost) {responseLost=false;return {ok:false,status:503,text:async()=> 'response lost'};}
  return {ok:true,json:async()=>({...server}),text:async()=>''};
};
const settle=()=>new Promise(resolve=>setTimeout(resolve,30));
const errors=[];const results=[];
const queue=new MemberStatsQueue('user-A',s=>results.push(s),e=>errors.push(e));
await queue.enqueue({kind:'completed',sessionId:'run-1',courseId:'tarih',correct:13,wrong:5,countUsage:true});
await settle(); assert.ok(errors.length); assert.equal(server.questionsSolved,0);
const key=[...storage.keys()][0]; assert.match(key,/user-A/); assert.equal(JSON.parse(storage.get(key)).length,1);
queue.close();
// Restart with the same account; queued events survive and remain ordered.
const q2=new MemberStatsQueue('user-A',s=>results.push(s),e=>errors.push(e));
offline=false; await q2.flush(); assert.equal(server.questionsSolved,18); assert.equal(JSON.parse(storage.get(key)).length,1);
await q2.flush(); assert.equal(server.questionsSolved,18); assert.equal(server.testsCompleted,1); assert.equal(server.netSum,11.75); assert.equal(JSON.parse(storage.get(key)).length,0);
assert.equal(calls.at(-1).body.p_user_id,'user-A'); assert.deepEqual(server.courseUsage,{tarih:1}); assert.equal(results.length,1);
q2.close();
// Another account never receives the first account's saved work.
const q3=new MemberStatsQueue('user-B',()=>{},()=>{}); const before=calls.length; await q3.flush(); assert.equal(calls.length,before); q3.close();
console.log('✓ Completed stats outbox: immediate send, persisted offline retry, lost response dedupe and account isolation');
