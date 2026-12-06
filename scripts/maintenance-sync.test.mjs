import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';
const mocks={
  react:`const R={createElement:(type,props,...children)=>({type,props:{...props,children}})};export default R; export const createContext=()=>({Provider:'provider'});export const useContext=()=>null;export const useState=initial=>{const h=globalThis.__client;const i=h.index++;if(!(i in h.slots))h.slots[i]=initial;return [h.slots[i],v=>{h.slots[i]=typeof v==='function'?v(h.slots[i]):v;}];};export const useRef=initial=>{const h=globalThis.__client;const i=h.index++;return h.slots[i]??(h.slots[i]={current:initial});};export const useCallback=f=>f;export const useEffect=f=>{if(!globalThis.__client.mounted)globalThis.__client.effects.push(f);};`,
  'react/jsx-runtime':`export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`,
  'react-native':`export const AppState={addEventListener:()=>({remove(){}})};`,
  '@supabase/realtime-js':`export class RealtimeClient {channel(){return {on:(a,b,cb)=>{globalThis.__channels.push(cb);return {subscribe:()=>{}}}}}disconnect(){}}`,
  './supabaseConfig':`export const cloudTarget=()=>({url:'https://example.invalid',anonKey:'key',schema:'public'});export const isCloudConfigured=()=>true;`,
  './sbGateway':`export const restFetch=(...a)=>globalThis.__rest(...a);`,
};
const output=await build({entryPoints:['lib/MaintenanceContext.tsx'],bundle:true,platform:'node',format:'cjs',jsx:'transform',write:false,plugins:[{name:'mock',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
const file=path.join(process.cwd(),'scripts/_maintenance_sync.cjs');const m=new Module(file);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));m._compile(output.outputFiles[0].text,file);
let stored={enabled:false,title:'Bakım',message:'Bekleyiniz'},writes=0,offline=false,denied=false;globalThis.__channels=[];
globalThis.__rest=async (table,query,opts)=>{assert.equal(table,'app_maintenance');if(offline) throw new Error('offline');if(opts?.method==='PATCH'){if(denied)return {ok:false,status:403,text:async()=> 'denied'};writes++;stored=JSON.parse(opts.body);}const rows=[{...stored}];return {ok:true,json:async()=>rows};};
const create=()=>({slots:[],effects:[],mounted:false,index:0,cleanup:[]});
function render(c){globalThis.__client=c;c.index=0;const result=m.exports.MaintenanceProvider({children:null});return result.props.value;}
async function mount(c){render(c);c.mounted=true;c.cleanup=c.effects.map(f=>f());await new Promise(r=>setTimeout(r,0));return render(c);}
const admin=create(),user=create();let av=await mount(admin),uv=await mount(user);assert.equal(av.config.enabled,false);assert.equal(uv.config.enabled,false);
assert.equal(await av.save({enabled:true,title:'Çalışıyoruz',message:'Biraz bekleyin'}),true);assert.equal(writes,1);assert.equal(render(admin).config.enabled,true);
globalThis.__channels[1]();await new Promise(r=>setTimeout(r,0));uv=render(user);assert.equal(uv.config.enabled,true);assert.equal(uv.config.message,'Biraz bekleyin');
denied=true;assert.equal(await uv.save({enabled:false,title:'X',message:'X'}),false);assert.equal(render(user).config.enabled,true);assert.match(render(user).error,/kaydedilemedi/);assert.equal(writes,1);
offline=true;await render(user).refresh();uv=render(user);assert.equal(uv.config,null,'failed verification blocks rather than showing stale content');assert.match(uv.error,/offline/);
offline=false;await render(user).refresh();assert.equal(render(user).config.enabled,true);
denied=false;assert.equal(await render(admin).save({enabled:false,title:'Bitti',message:''}),true);globalThis.__channels[1]();await new Promise(r=>setTimeout(r,0));assert.equal(render(user).config.enabled,false);
for(const c of [admin,user])for(const dispose of c.cleanup)dispose?.();
console.log('✓ Maintenance sync propagates between clients, rejects failed writes and recovers from offline');
