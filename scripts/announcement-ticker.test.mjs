import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

// Exercise the component's real hooks, measurement, animation and cleanup with
// deterministic stand-ins for native layout and the animation driver.
const mocks={
  react:`const R={createElement:(type,props,...children)=>({type,props:{...props,children}})};export default R;
    export const useState=initial=>{const h=globalThis.__hooks;const i=h.index++;if(!(i in h.slots))h.slots[i]=initial;return [h.slots[i],v=>{h.slots[i]=typeof v==='function'?v(h.slots[i]):v;}];};
    export const useRef=value=>{const h=globalThis.__hooks;const i=h.index++;return h.slots[i]??(h.slots[i]={current:value});};
    export const useEffect=(fn,deps)=>{const h=globalThis.__hooks;const i=h.index++;const previous=h.effects[i];if(!previous||deps.some((v,j)=>!Object.is(v,previous.deps[j]))){h.pending.push(()=>{previous?.cleanup?.();h.effects[i]={deps,cleanup:fn()};});}};`,
  'react/jsx-runtime':`export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`,
  'react-native':`export const Text='Text',View='View';export const StyleSheet={create:x=>x};export const Platform={OS:globalThis.__platform};
    export const AccessibilityInfo={isReduceMotionEnabled:async()=>globalThis.__reduced,addEventListener:(e,fn)=>{globalThis.__motion=fn;return {remove(){globalThis.__motionRemoved=true}};}};
    export const AppState={currentState:'active',addEventListener:(e,fn)=>{globalThis.__app=fn;return {remove(){globalThis.__appRemoved=true}};}};
    export const Easing={linear:'linear'};
    export const Animated={Value:class {constructor(v){this.v=v}setValue(v){this.v=v}},View:'AnimatedView',timing:(value,config)=>{globalThis.__timings.push(config);return {value,config}},loop:a=>({start(){globalThis.__starts++},stop(){globalThis.__stops++}})};`,
  '@react-navigation/native':`export const useIsFocused=()=>globalThis.__focused;`,
};
const b=await build({entryPoints:['components/AnnouncementTicker.tsx'],bundle:true,platform:'node',format:'cjs',write:false,plugins:[{name:'mock',setup(x){x.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);x.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));}}]});
const filename=path.join(process.cwd(),'scripts/_ticker.cjs');const mod=new Module(filename);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(b.outputFiles[0].text,filename);
globalThis.__hooks={slots:[],effects:[],pending:[],index:0};globalThis.__focused=true;globalThis.__reduced=false;globalThis.__starts=0;globalThis.__stops=0;globalThis.__timings=[];globalThis.__platform='ios';
function render(text='Duyuru metni'){const h=globalThis.__hooks;h.index=0;h.pending=[];const tree=mod.exports.AnnouncementTicker({text,style:{fontSize:12}});for(const f of h.pending)f();return tree;}
let tree=render('Duyuru\nmetni');assert.equal(tree.props.accessibilityLabel,'Duyuru metni');await new Promise(r=>setTimeout(r,0));tree=render('Duyuru\nmetni');
tree.props.onLayout({nativeEvent:{layout:{width:300}}});const measure=tree.props.children[0];measure.props.children.props.onLayout({nativeEvent:{layout:{width:100}}});
tree=render('Duyuru\nmetni');assert.equal(globalThis.__starts,1);assert.equal(globalThis.__timings[0].toValue,-156);assert.equal(globalThis.__timings[0].duration,6500);assert.equal(globalThis.__timings[0].isInteraction,false);assert.equal(tree.props.children[1].props.children.length,3);assert.equal(tree.props.children[1].props.importantForAccessibility,'no-hide-descendants');
globalThis.__motion(true);tree=render('Duyuru\nmetni');assert.equal(globalThis.__stops,1);assert.equal(tree.props.children[1].type,'Text','reduced motion presents full static text');
globalThis.__motion(false);render('Duyuru\nmetni');assert.equal(globalThis.__starts,2);
globalThis.__app('background');render('Duyuru\nmetni');assert.equal(globalThis.__stops,2);globalThis.__app('active');render('Duyuru\nmetni');assert.equal(globalThis.__starts,3);
globalThis.__focused=false;render('Duyuru\nmetni');assert.equal(globalThis.__stops,3);
globalThis.__focused=true;render('Yeni duyuru');assert.equal(globalThis.__starts,4,'edited announcement restarts');
for(const effect of globalThis.__hooks.effects) effect?.cleanup?.();assert.equal(globalThis.__starts,globalThis.__stops);assert.equal(globalThis.__motionRemoved,true);assert.equal(globalThis.__appRemoved,true);
const home=readFileSync('screens/HomeScreen.tsx','utf8'),admin=readFileSync('screens/AdminPanelScreen.tsx','utf8');
assert.match(home,/<AnnouncementTicker text=\{admin.announcement.text\}/);assert.match(admin,/<AnnouncementTicker\s+text=\{announcement.text\}/);assert.match(home,/maintenance\?\.enabled \? \(\s*<Text/,'maintenance message remains stationary');
console.log('✓ Announcements loop slowly right-to-left, fit short and long text, respect reduced motion, and clean up');
