import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

// Render the actual profile, varying the membership and the source of VIP access.
const mocks = {
  'react-native': `import React from 'react'; const el=tag=>({children})=>React.createElement(tag,null,children); export const View=el('div'),Text=el('span'),Pressable=el('button'),ScrollView=el('section');export const StyleSheet={create:x=>x};export const AppState={currentState:'active'};`,
  'react-native-safe-area-context': `import React from 'react';export const SafeAreaView=({children})=>React.createElement('main',null,children);`,
  '@expo/vector-icons/Ionicons': `import React from 'react';export default ()=>React.createElement('i');`,
  '@react-navigation/native': `export const useNavigation=()=>({canGoBack:()=>false,navigate(){}});export const useIsFocused=()=>true;`,
  '../lib/theme': `export const useAppTheme=()=>({colors:{}});export const COURSES={tarih:{title:'Tarih'}};`,
  '../lib/AppContext': `export const useApp=()=>({catalog:{tarih:[]}});`,
  '../lib/AdminContext': `export const useAdmin=()=>({localUser:globalThis.__localVip});`,
  '../lib/MembershipContext': `export const useMembership=()=>globalThis.__membership;`,
  '../components/admin/ui': `import React from 'react';export const AdminButton=({label})=>React.createElement('button',null,label),AdminCard=({children})=>React.createElement('article',null,children),AdminChip=({label})=>React.createElement('b',null,label),AdminConfirm=()=>null,AdminField=()=>null,AdminRow=()=>null,AdminSectionTitle=({label})=>React.createElement('h2',null,label),AdminSheet=()=>null;`,
  '../components/membership/ui': `import React from 'react';export const CloudStatusBanner=()=>null,MembershipCta=({reason})=>React.createElement('em',null,'cta:',reason),QuotaList=()=>null;`,
};
const compiled=await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {ProfileScreen} from './screens/ProfileScreen';export const render=()=>renderToStaticMarkup(React.createElement(ProfileScreen));`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'shims',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
const filename=path.join(process.cwd(),'scripts/_profile-vip-view.cjs');const mod=new Module(filename);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(compiled.outputFiles[0].text,filename);
const baseMember={id:'private-id',displayName:'Deniz',email:'test@example.com',city:'',status:'active',role:'user',vip:false,vipPlan:'free',vipExpiresAt:'',courseUsage:{tarih:1},testsCompleted:4,questionsSolved:13};
globalThis.__localVip={vipPlan:'free',vipExpiresAt:null};
const base={signedIn:true,member:baseMember,isVip:false,vipSource:'none',quota:{enforced:true,isVip:false,freeTestsPerCourse:1},usedFor:()=>0};
function render(overrides={}) {globalThis.__membership={...base,...overrides};return mod.exports.render();}
let html=render();assert.match(html,/<b>VIP değil<\/b>/);assert.doesNotMatch(html,/Rol:|Üye kimliği|<b>Aktif<\/b>|gün kaldı/);assert.match(html,/>13</);assert.match(html,/cta:none/);
const fixed=new Date();const expiration=new Date(fixed.getTime()+9*86400000);const localDate=`${expiration.getFullYear()}-${String(expiration.getMonth()+1).padStart(2,'0')}-${String(expiration.getDate()).padStart(2,'0')}`;
html=render({member:{...baseMember,vip:true,vipPlan:'monthly',vipExpiresAt:localDate},isVip:true,vipSource:'cloud'});assert.match(html,/<b>VIP<\/b>/);assert.match(html,/\d+ gün kaldı/);assert.doesNotMatch(html,/Rol:|VIP değil|cta:/);
html=render({member:{...baseMember,vip:true,vipPlan:'lifetime',vipExpiresAt:''},isVip:true,vipSource:'cloud'});assert.match(html,/Süresiz VIP/);assert.doesNotMatch(html,/gün kaldı/);
html=render({member:{...baseMember,vip:true,vipPlan:'monthly',vipExpiresAt:''},isVip:true,vipSource:'cloud'});assert.match(html,/VIP süresi belirtilmemiş/);
html=render({member:{...baseMember,vip:true,vipPlan:'monthly',vipExpiresAt:'2000-01-01'}});assert.match(html,/VIP değil/);assert.match(html,/cta:expired/);assert.doesNotMatch(html,/gün kaldı/);
globalThis.__localVip={vipPlan:'monthly',vipExpiresAt:localDate};html=render({isVip:true,vipSource:'local-admin'});assert.match(html,/<b>VIP<\/b>/);assert.match(html,/\d+ gün kaldı/);
html=render({member:{...baseMember,role:'admin'}});assert.match(html,/Rol: admin/);assert.match(html,/Üye kimliği: private-id/);
html=render({signedIn:false,member:null});assert.match(html,/Giriş yapılmamış/);
console.log('✓ Profile displays VIP and duration for ordinary users; guest and admin views remain intact');
