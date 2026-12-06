import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';
const mocks={
  'react-native':`import React from 'react';const el=t=>({children})=>React.createElement(t,null,children);export const Text=el('span'),View=el('div');export const StyleSheet={create:x=>x};`,
  'react-native-safe-area-context':`import React from 'react';export const SafeAreaView=({children})=>React.createElement('main',null,children);`,
  '@expo/vector-icons/Ionicons':`import React from 'react';export default ()=>React.createElement('i');`,
  '@react-navigation/native':`export const useNavigation=()=>({navigate:(...a)=>{globalThis.__navigate=a}});`,
  '../../lib/theme':`export const useAppTheme=()=>({colors:{}});`,
  '../../lib/MaintenanceContext':`export const useMaintenance=()=>globalThis.__maintenance;`,
  '../../lib/AdminAccessContext':`export const useAdminAccess=()=>({allowed:globalThis.__allowed});`,
  './ui':`import React from 'react';export const AdminButton=({label,onPress})=>{globalThis.__buttons[label]=onPress;return React.createElement('button',null,label)};`,
};
const b=await build({stdin:{contents:`import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {AdminMaintenanceGate} from './components/admin/MaintenanceGate';export const render=()=>renderToStaticMarkup(React.createElement(AdminMaintenanceGate,null,React.createElement('b',null,'APP CONTENT')));`,resolveDir:process.cwd(),loader:'jsx'},bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'shim',setup(x){x.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);x.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
const file=path.join(process.cwd(),'scripts/_maintenance.cjs');const mod=new Module(file);mod.filename=file;mod.paths=Module._nodeModulePaths(path.dirname(file));mod._compile(b.outputFiles[0].text,file);
const render=(config,allowed,error=null)=>{globalThis.__buttons={};globalThis.__maintenance={config,error,refresh:()=>{globalThis.__retried=true}};globalThis.__allowed=allowed;return mod.exports.render();};
for(const role of ['guest','user','vip','editor']){const html=render({enabled:true,title:'Çalışıyoruz',message:'Sonra gelin'},false);assert.match(html,/Çalışıyoruz/);assert.doesNotMatch(html,/APP CONTENT/,role);assert.ok(globalThis.__buttons['Üye girişi']);assert.ok(globalThis.__buttons['Üye ol']);}
globalThis.__buttons['Üye girişi']();assert.deepEqual(globalThis.__navigate,['Auth',{mode:'giris'}]);
assert.match(render({enabled:true,title:'Bakım',message:''},true),/APP CONTENT/);
assert.match(render({enabled:false,title:'',message:''},false),/APP CONTENT/);
assert.doesNotMatch(render(null,false),/APP CONTENT/);
assert.match(render(null,false,'offline'),/Bağlantınızı kontrol/);globalThis.__buttons['Tekrar dene']();assert.equal(globalThis.__retried,true);
assert.match(render(null,true,'offline'),/APP CONTENT/);
const app=readFileSync('App.tsx','utf8');
for(const route of ['MaintenanceCourseTopics','MaintenanceQuiz','MaintenanceQuizResult','MaintenanceProfile','MaintenancePaywall']) assert.match(app,new RegExp(`component=\\{${route}\\}`));
assert.match(app,/<AdminMaintenanceGate><AdminGate><Component/);
assert.match(app,/!maintenanceBlocked && rootRoute !== 'MainTabs'/);
assert.match(app,/component=\{AuthScreen\}/);
assert.match(app,/sqlDeliveryRequested\(\) && !maintenanceBlocked/);
console.log('✓ Maintenance gate blocks all student routes until verified admin or maintenance ends; login stays reachable');
