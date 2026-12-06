import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';
const mocks={
  'react-native':`import React from 'react'; const box=tag=>({children,testID,onPress})=>{if(testID) globalThis.__handlers[testID]=onPress; return React.createElement(tag,null,children)}; export const View=box('div'),Text=box('span'),Pressable=box('button'),ScrollView=box('div'); export const Modal=({visible,children})=>visible?React.createElement('div',null,children):null; export const Platform={OS:'web'}; export const StyleSheet={create:s=>s};`,
  'react-native-safe-area-context':`import React from 'react'; export const SafeAreaView=({children})=>React.createElement('div',null,children);`,
  '@expo/vector-icons/Ionicons':`import React from 'react'; export default ()=>React.createElement('i');`,
  'expo-haptics':`export const notificationAsync=async()=>{};export const NotificationFeedbackType={Success:1,Warning:2};`,
  '../components/ModalFrame':`import React from 'react';export const ModalFrame=({children})=>React.createElement('div',null,children);`,
  '../components/QuestionNavStrip':`export const QuestionNavStrip=()=>null;`,
  '../components/ReportQuestionModal':`export const ReportQuestionModal=()=>null;`,
  '../components/QuizQuestionEditor':`export const QuizQuestionEditor=()=>null;`,
  '../lib/theme':`export const useAppTheme=()=>({colors:new Proxy({}, {get:()=> '#000'})});`,
  '../lib/AppContext':`export const useApp=()=>({isFavorite:()=>false,toggleFavorite:()=>{},mistakes:[],finalizeQuizSession:(session,answers)=>{globalThis.__finished={session,answers};return {};}});`,
  '../lib/AdminContext':`export const useAdmin=()=>({featureOn:()=>false,cloudWrite:{},retryCloudWrites:()=>{}});`,
  '../lib/AdminAccessContext':`export const useAdminAccess=()=>({allowed:false});`,
  '../lib/MembershipContext':`export const useMembership=()=>({signedIn:!!globalThis.__owner,member:globalThis.__owner?{authUid:globalThis.__owner}:null,reportQuestionAnswered:(...a)=>globalThis.__answers.push(a)});`,
};
const b=await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {QuizScreen} from './screens/QuizScreen';export const render=session=>renderToStaticMarkup(React.createElement(QuizScreen,{route:{params:{session}},navigation:{canGoBack:()=>true,goBack:()=>{},navigate:()=>{},replace:()=>{}}}));`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'shims',setup(x){x.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);x.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
const file=path.join(process.cwd(),'scripts/_live-quiz.cjs');const mod=new Module(file);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));mod._compile(b.outputFiles[0].text,file);
const session={title:'Test',courseId:'tarih',mode:'normal',questions:[{id:'q1',question:'Soru',options:['A','B'],answer:0,explanation:'',courseId:'tarih',topicDocId:'t1'}]};
globalThis.__handlers={};globalThis.__answers=[];globalThis.__owner='user-A';
mod.exports.render(session); const option=globalThis.__handlers['quiz-option-0']; assert.equal(typeof option,'function'); option(); option();
assert.equal(globalThis.__answers.length,0,'selecting answers must not send stats before finish');
assert.equal(globalThis.__finished,undefined,'no result is submitted before finishing');
globalThis.__handlers['finish-quiz-button']();
assert.ok(globalThis.__finished.session.statsSessionId);assert.equal(globalThis.__finished.session.statsOwnerUserId,'user-A');assert.deepEqual(globalThis.__finished.answers,{0:0});
globalThis.__handlers['finish-quiz-button']();assert.equal(globalThis.__answers.length,0);
globalThis.__handlers={};globalThis.__answers=[];globalThis.__owner='';mod.exports.render(session);globalThis.__handlers['quiz-option-1']();assert.deepEqual(globalThis.__answers,[],'guest does not write member stats');
console.log('✓ Quiz screen saves no answers before completion and finishes an account-scoped run');
