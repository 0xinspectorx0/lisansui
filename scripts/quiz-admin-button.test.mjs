import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

// Render the real quiz screen, not a source-code approximation. The same
// screen is reached by topic tests, mixed exams and saved-question tests.
const mocks = {
  'react-native': `import React from 'react';
    const box = tag => ({children, testID, accessibilityLabel}) => React.createElement(tag, { 'data-testid': testID, 'aria-label': accessibilityLabel }, children);
    export const View = box('div'), Text = box('span'), Pressable = box('button'), ScrollView = box('div');
    export const Modal = ({visible, children}) => visible ? React.createElement('div', null, children) : null;
    export const Platform = { OS: 'web' }; export const StyleSheet = { create: s => s };`,
  'react-native-safe-area-context': `import React from 'react'; export const SafeAreaView = ({children}) => React.createElement('div', null, children);`,
  '@expo/vector-icons/Ionicons': `import React from 'react'; export default () => React.createElement('i');`,
  'expo-haptics': `export const notificationAsync = async () => {}; export const NotificationFeedbackType = {Success:1, Warning:2};`,
  '../components/ModalFrame': `import React from 'react'; export const ModalFrame = ({children}) => React.createElement('div', null, children);`,
  '../components/QuestionNavStrip': `export const QuestionNavStrip = () => null;`,
  '../components/ReportQuestionModal': `export const ReportQuestionModal = () => null;`,
  '../components/QuizQuestionEditor': `export const QuizQuestionEditor = () => null;`,
  '../lib/theme': `export const useAppTheme = () => ({colors: new Proxy({}, {get: () => '#000'})});`,
  '../lib/AppContext': `export const useApp = () => ({isFavorite: () => false, toggleFavorite: () => {}, mistakes: [], finalizeQuizSession: () => {}});`,
  '../lib/AdminContext': `export const useAdmin = () => ({featureOn: () => false, cloudWrite: {}, retryCloudWrites: () => {}});`,
  '../lib/AdminAccessContext': `export const useAdminAccess = () => ({allowed: globalThis.__quizAdmin});`,
  '../lib/MembershipContext': `export const useMembership = () => ({signedIn: true});`,
};
const result = await build({
  stdin: {
    contents: `import React from 'react'; import { renderToStaticMarkup } from 'react-dom/server'; import { QuizScreen } from './screens/QuizScreen'; export const render = session => renderToStaticMarkup(React.createElement(QuizScreen, {route:{params:{session}}, navigation:{canGoBack:()=>true, goBack:()=>{}, navigate:()=>{}, replace:()=>{}}}));`,
    resolveDir: process.cwd(), loader: 'tsx', sourcefile: 'quiz-button-entry.tsx',
  },
  bundle: true, platform: 'node', format: 'cjs', write: false,
  plugins: [{ name: 'quiz-shims', setup(builder) {
    builder.onResolve({ filter: /.*/ }, args => Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'mock' } : null);
    builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({ contents: mocks[args.path], loader: 'jsx', resolveDir: process.cwd() }));
  } }],
});
const filename = path.join(process.cwd(), 'scripts', '_quiz-button-test-bundle.cjs');
const mod = new Module(filename);
mod.filename = filename;
mod.paths = Module._nodeModulePaths(path.dirname(filename));
mod._compile(result.outputFiles[0].text, filename);
const question = { id: 'q1', question: 'Soru?', options: ['Bir', 'İki'], answer: 0, explanation: '', courseId: 'tarih', topicDocId: 'konu' };
for (const mode of ['normal', 'mixed', 'mistake', 'favorite']) {
  for (const isAdmin of [false, true]) {
    globalThis.__quizAdmin = isAdmin;
    const html = mod.exports.render({ title: 'Test', courseId: 'tarih', mode, questions: [question] });
    assert.equal(html.includes('data-testid="edit-question-button"'), isAdmin, `${mode}: admin=${isAdmin}`);
  }
}
globalThis.__quizAdmin = true;
const noTopic = { ...question, topicDocId: undefined };
assert.match(mod.exports.render({ title: 'Test', courseId: 'tarih', mode: 'normal', questions: [noTopic] }), /data-testid="edit-question-button"/, 'missing topic does not silently hide the button');
console.log('✓ Quiz screen shows the edit button only to verified admins in every quiz mode');
