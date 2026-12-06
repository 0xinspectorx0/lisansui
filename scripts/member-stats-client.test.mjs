import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
const result = await build({
  stdin: { contents: `export { emptyMember, memberToFields, memberFromFields } from './lib/membership'; export { bumpLocalUsage, syncMembersIntoAdmin, getAdminState } from './lib/adminStore';`, loader: 'ts', resolveDir: process.cwd() },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  plugins: [{ name:'mock-storage', setup(b) {
    b.onResolve({filter:/^@react-native-async-storage\/async-storage$/}, () => ({path:'store',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'}, () => ({contents:`export default { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} };`,loader:'js'}));
  } }],
});
const file = path.join(process.cwd(), 'scripts/_member-stats.cjs');
const mod = new Module(file); mod.filename = file; mod.paths = Module._nodeModulePaths(path.dirname(file)); mod._compile(result.outputFiles[0].text, file);
const { emptyMember, memberToFields, memberFromFields, bumpLocalUsage, syncMembersIntoAdmin, getAdminState } = mod.exports;
const member = { ...emptyMember('user@example.com'), email: 'user@example.com', netSum: 11.75, testsCompleted: 1, questionsSolved: 18, courseUsage: { tarih: 1 } };
const roundTrip = memberFromFields(memberToFields(member), member.id);
assert.equal(roundTrip.netSum, 11.75, 'quarter points survive member field coercion');
assert.equal(roundTrip.questionsSolved, 18);
assert.equal(roundTrip.courseUsage.tarih, 1);
syncMembersIntoAdmin([member]);
const row = getAdminState().users.find(u => u.remoteId === member.id);
assert.equal(row.solved, 18); assert.equal(row.net, 11.75); assert.equal(row.testsCompleted, 1);
const local = bumpLocalUsage([{ isLocal: true, solved: 0, net: 0, streak: 0, testsCompleted: 0, questionsSolved: 0 }], 'tarih', {total:20,correct:13,wrong:5})[0];
assert.equal(local.solved, 18); assert.equal(local.net, 11.75); assert.equal(local.questionsSolved, 18);
const app = readFileSync('lib/AppContext.tsx','utf8');
assert.match(app, /countUsage: !!saveKey/);
assert.match(app, /if \(saveKey\) \{[\s\S]*?\n      \}\n      testCompletionListener\?\./, 'all finalized sessions report stats outside saveKey');
const membership = readFileSync('lib/MembershipContext.tsx','utf8');
assert.match(membership, /reportRef\.current = reportTestCompleted/, 'completion listener must invoke the actual callback');
assert.match(membership, /kind: 'completed', sessionId: r.sessionId, courseId, correct: r.correct, wrong: r.wrong, countUsage: r.countUsage/, 'a finished run sends all counters together');
assert.match(membership, /r.ownerUserId !== owner.authUid/, 'never apply an earlier account’s run to a different account');
const quiz = readFileSync('screens/QuizScreen.tsx','utf8');
assert.doesNotMatch(quiz, /reportQuestionAnswered/, 'selecting an answer must not send member statistics');
const queue = readFileSync('lib/memberStatsQueue.ts','utf8');
assert.match(queue, /kpss_record_completed_quiz/);
assert.match(queue, /p_correct: event.correct, p_wrong: event.wrong/);
assert.match(membership, /rpc\/kpss_record_test_stats/);
assert.match(membership, /p_correct: r.correct, p_wrong: r.wrong, p_count_usage: r.countUsage/);
assert.match(membership, /statsChain\.current = statsChain\.current\.then\(job, job\)/);
assert.match(membership, /current\?\.id !== owner\.id \|\| current\?\.authUid !== owner\.authUid/);
assert.doesNotMatch(membership, /answered \/ 4/);
console.log('✓ Member stats client: precise codec, admin mapping, blanks, all modes and account-safe queue');
