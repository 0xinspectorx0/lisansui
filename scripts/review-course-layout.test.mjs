import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import Yoga from 'yoga-layout';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

const source = readFileSync('screens/ReviewScreen.tsx', 'utf8');
const { styles } = vm.runInNewContext(source.slice(source.indexOf('const styles = StyleSheet.create(')).replace('const styles = StyleSheet.create(', 'globalThis.styles = StyleSheet.create(') + '\n;globalThis;', { StyleSheet: { create: x => x } });
assert.equal(styles.chipsWrap.flexDirection, 'row');
assert.equal(styles.chipsWrap.flexWrap, 'wrap');
assert.equal(styles.chip.maxWidth, '100%');
assert.equal(styles.chipText.flexShrink, 1);
assert.doesNotMatch(source, /<ScrollView\s+horizontal/);

// Use the screen's real style values with Yoga and representative measured text.
for (const width of [240, 280, 320, 360, 390, 430, 768]) {
  for (const scale of [1, 1.5, 2]) {
    const root = Yoga.Node.create(); root.setWidth(width); root.setFlexDirection(Yoga.FLEX_DIRECTION_ROW); root.setFlexWrap(Yoga.WRAP_WRAP);
    root.setPadding(Yoga.EDGE_LEFT, styles.chipsWrap.paddingHorizontal); root.setPadding(Yoga.EDGE_RIGHT, styles.chipsWrap.paddingHorizontal); root.setGap(Yoga.GUTTER_ALL, styles.chipsWrap.gap);
    const nodes = [];
    for (const label of ['Tümü (99999)', 'Tarih (99999)', 'Coğrafya (99999)', 'Türkçe (99999)', 'Vatandaşlık (99999)', 'Güncel (99999)']) {
      const chip = Yoga.Node.create(); chip.setMaxWidthPercent(100); chip.setFlexShrink(styles.chip.flexShrink);
      chip.setPadding(Yoga.EDGE_HORIZONTAL, styles.chip.paddingHorizontal); chip.setPadding(Yoga.EDGE_VERTICAL, styles.chip.paddingVertical); chip.setBorder(Yoga.EDGE_ALL, styles.chip.borderWidth);
      const text = Yoga.Node.create(); text.setFlexShrink(styles.chipText.flexShrink); text.setMeasureFunc((available, mode) => ({width: mode === Yoga.MEASURE_MODE_UNDEFINED ? label.length * 7 * scale : Math.min(available, label.length * 7 * scale), height: 16 * scale}));
      chip.insertChild(text, 0); root.insertChild(chip, nodes.length); nodes.push(chip);
    }
    root.calculateLayout(undefined, undefined, Yoga.DIRECTION_LTR);
    for (const node of nodes) {
      const box = node.getComputedLayout();
      assert.ok(box.left >= styles.chipsWrap.paddingHorizontal - 0.1 && box.left + box.width <= width - styles.chipsWrap.paddingHorizontal + 0.1, `filter outside ${width}px at ${scale}x`);
    }
    if (width === 320 && scale === 1) assert.ok(new Set(nodes.map(node => node.getComputedTop())).size > 1, 'filters wrap to another row');
    root.freeRecursive();
  }
}

// Render the real screen with stateful hook shims and press the filter/tab controls.
const mocks = {
  'react-native': `import React from 'react';
    export const View=({children})=>React.createElement('div',null,children);
    export const Text=({children})=>React.createElement('span',null,children);
    export const Pressable=({children,onPress,accessibilityState,accessibilityRole})=>{ if(accessibilityRole==='button') globalThis.__filters.push({onPress,selected:!!accessibilityState?.selected, label:children.props.children}); else if(Array.isArray(children) && children.some(x=>x?.type===Text && String(x.props.children).includes('Favorilerim'))) globalThis.__favoriteTab=onPress; return React.createElement('button',null,children); };
    export const FlatList=({data,ListEmptyComponent})=>{globalThis.__data=data;return React.createElement('div',null,data.length?null:ListEmptyComponent);};
    export const Switch=()=>null; export const StyleSheet={create:x=>x};`,
  'react-native-safe-area-context': `import React from 'react';export const SafeAreaView=({children})=>React.createElement('div',null,children);`,
  '@react-navigation/native': `export const useNavigation=()=>({navigate(){}});`,
  '@expo/vector-icons/Ionicons': `import React from 'react';export default ()=>React.createElement('i');`,
  '../lib/theme': `export const COURSE_LIST=[{id:'tarih',shortTitle:'Tarih'},{id:'cografya',shortTitle:'Coğrafya'},{id:'turkce',shortTitle:'Türkçe'},{id:'vatandaslik',shortTitle:'Vatandaşlık'},{id:'guncel',shortTitle:'Güncel'}];export const COURSES=Object.fromEntries(COURSE_LIST.map(c=>[c.id,{...c,title:c.shortTitle}]));export const useAppTheme=()=>({colors:{}});`,
  '../lib/AppContext': `export const useApp=()=>({mistakes:[{id:'1',courseId:'tarih'},{id:'2',courseId:'turkce'}],favorites:[{id:'3',courseId:'tarih'}],removeMistake(){},toggleFavorite(){},settings:{},updateSettings(){}});`,
  '../components/admin/VipGate': `export const useVipLocked=()=>false; export const VipLockedScreen=()=>null;`,
  '../lib/textUtils': `export const formatQuestionLayout=x=>x; export const prepareQuizQuestions=x=>x;`,
};
const compiled = await build({ stdin: { contents: `import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {ReviewScreen} from './screens/ReviewScreen';export const render=()=>renderToStaticMarkup(React.createElement(ReviewScreen));`, resolveDir: process.cwd(), loader:'jsx' }, bundle:true, platform:'node',format:'cjs',write:false,plugins:[{name:'shims',setup(b){
  b.onResolve({filter:/^react$/},a=>a.importer.endsWith('/screens/ReviewScreen.tsx')?{path:'screen-react',namespace:'mock'}:null);
  b.onResolve({filter:/.*/},a=>Object.hasOwn(mocks,a.path)?{path:a.path,namespace:'mock'}:null);
  b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='screen-react'?`import React from 'react';export default React;export const useMemo=f=>f();export const useState=initial=>{const i=globalThis.__hookIndex++;if(!(i in globalThis.__hooks))globalThis.__hooks[i]=initial;return [globalThis.__hooks[i],v=>{globalThis.__hooks[i]=typeof v==='function'?v(globalThis.__hooks[i]):v;}];};`:mocks[a.path],loader:'jsx',resolveDir:process.cwd()}));
}}]});
const filename=path.join(process.cwd(),'scripts/_review-layout.cjs');const mod=new Module(filename);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(compiled.outputFiles[0].text,filename);
function render(){globalThis.__hookIndex=0;globalThis.__filters=[];return mod.exports.render();}
globalThis.__hooks=[];render();assert.equal(globalThis.__filters.length,6);assert.equal(globalThis.__data.length,2);assert.equal(globalThis.__filters[0].selected,true);
globalThis.__filters[1].onPress();render();assert.equal(globalThis.__filters[1].selected,true);assert.deepEqual(globalThis.__data.map(x=>x.id),['1']);
globalThis.__favoriteTab();render();assert.deepEqual(globalThis.__data.map(x=>x.id),['3']);assert.equal(globalThis.__filters[1].selected,true);
globalThis.__filters[0].onPress();render();assert.equal(globalThis.__filters[0].selected,true);assert.deepEqual(globalThis.__data.map(x=>x.id),['3']);
console.log('✓ Review course filters wrap within 240–768px, remain selectable and retain tab counts');
