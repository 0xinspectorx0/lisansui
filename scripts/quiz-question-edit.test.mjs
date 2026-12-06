import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

execFileSync('npx', ['esbuild', 'lib/quizQuestionEdit.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/quizQuestionEdit.mjs', '--log-level=error']);
const { applyQuizQuestionEdit } = await import(`/tmp/quizQuestionEdit.mjs?${Date.now()}`);
const original = { id: 'q1', courseId: 'tarih', topicDocId: 't1', question: 'Eski', options: ['bir', 'iki', 'üç'], answer: 1, explanation: '' };
const displayed = { ...original, options: ['üç', 'bir', 'iki'], answer: 2 };
const textEdit = { ...original, question: 'Yeni', explanation: 'Açıklama' };
let result = applyQuizQuestionEdit(displayed, original, textEdit);
assert.deepEqual(result.question.options, displayed.options);
assert.equal(result.question.answer, 2);
assert.equal(result.question.question, 'Yeni');
assert.equal(result.question.explanation, 'Açıklama');
assert.equal(result.resetAnswer, false);
for (const edit of [
  { ...textEdit, options: ['bir', 'iki değişti', 'üç'] },
  { ...textEdit, options: ['bir', 'iki'] },
  { ...textEdit, answer: 0 },
]) {
  result = applyQuizQuestionEdit(displayed, original, edit);
  assert.equal(result.resetAnswer, true);
  assert.deepEqual(result.question.options, edit.options);
  assert.equal(result.question.answer, edit.answer);
  assert.equal(result.question.id, 'q1');
}
const screen = readFileSync('screens/QuizScreen.tsx', 'utf8');
assert.match(screen, /\{isAdmin && \([\s\S]*?testID="edit-question-button"/);
assert.doesNotMatch(screen, /isAdmin && session\.mode === 'normal'/);
assert.match(screen, /topicDocId=\{currentQuestion\.topicDocId \|\| session\.topicDocId\}/);
assert.match(screen, /delete next\[currentIndex\]/);
assert.match(screen, /setSession\(previous =>/);
const editor = readFileSync('components/QuizQuestionEditor.tsx', 'utf8');
assert.match(editor, /fetchTopicQuestions\(question\.courseId, topicDocId, question\.topicName, true\)/);
assert.match(editor, /admin\.materializeQuestions/);
assert.match(editor, /admin\.updateQuestion/);
assert.match(editor, /if \(!canSave\.current\) return/);
console.log('✓ Testte soru düzenleme: özgün şıklar, karışık sıra, yanıt sıfırlama ve admin erişimi');
