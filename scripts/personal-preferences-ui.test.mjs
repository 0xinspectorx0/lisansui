import assert from 'node:assert/strict';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

const mocks = {
  react: `
    let active;
    const React={createElement:(type,props,...children)=>({type,props:{...(props||{}),children:children.length<=1?children[0]:children}})};
    export default React;
    export const __mount=h=>{active=h;h.index=0;h.effects=[];};
    export const __flush=()=>{const jobs=active.effects;active.effects=[];for(const run of jobs)run();return jobs.length>0;};
    const same=(a,b)=>a&&b&&a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
    export const useState=initial=>{const h=active,i=h.index++;if(!(i in h.slots))h.slots[i]=typeof initial==='function'?initial():initial;return [h.slots[i],v=>{h.slots[i]=typeof v==='function'?v(h.slots[i]):v;}];};
    export const useRef=initial=>{const h=active,i=h.index++;return h.slots[i]??(h.slots[i]={current:initial});};
    export const useMemo=(factory,deps)=>{const h=active,i=h.index++;const prev=h.slots[i];if(!prev||!same(prev.deps,deps))h.slots[i]={deps,value:factory()};return h.slots[i].value;};
    export const useCallback=(fn,deps)=>useMemo(()=>fn,deps);
    export const useEffect=(fn,deps)=>{const h=active,i=h.index++;const prev=h.slots[i];if(!prev||!same(prev.deps,deps)){h.slots[i]={deps};h.effects.push(fn);}};
    Object.assign(React,{useState,useRef,useMemo,useCallback,useEffect});
  `,
  'react-native': `
    export const View='view',Text='text',Pressable='pressable',ScrollView='scroll',TextInput='input',
      Modal='modal',KeyboardAvoidingView='keyboard',ActivityIndicator='activity';
    export const Platform={OS:'ios'};
    export const StyleSheet={create:s=>s,absoluteFill:{}};
    export const Alert={alert(){}};
  `,
  'react-native-safe-area-context': `export const SafeAreaView='safe-area';`,
  '../components/ModalFrame': `export const ModalFrame='modal-frame';`,
  '@react-navigation/native': `export const useNavigation=()=>({navigate:(...a)=>globalThis.__nav.push(a)});`,
  '@expo/vector-icons/Ionicons': `export default 'icon';`,
  'expo-haptics': `export const impactAsync=async()=>{}; export const ImpactFeedbackStyle={Light:1};`,
  '../lib/theme': `
    const colors=new Proxy({isDark:false},{get:(o,k)=>k in o?o[k]:'#123456'});
    export const useAppTheme=()=>({colors,toggleTheme(){}});
    export const COURSES={tarih:{title:'Tarih'}};
    export const COURSE_LIST=[{id:'tarih',title:'Tarih'}];
  `,
  '../lib/AppContext': `
    export const EXAM_PRESETS=[
      {id:'lisans_2027',label:'KPSS Lisans (GY-GK)',dateIso:'2027-07-18'},
      {id:'ags_2027',label:'2027 KPSS AGS',dateIso:'2027-07-25'},
    ];
    export const useApp=()=>globalThis.__world.app;
  `,
  '../lib/AdminContext': `export const useAdmin=()=>({
    courseOrder:['tarih'],hiddenCourses:[],courseTitle:(_id,fallback)=>fallback,
    isVipGated:()=>false,featureOn:()=>false,settings:{quizDefaults:{shuffleOptions:false}},
    announcement:{enabled:false,tone:'info',text:''},
  });`,
  '../lib/MaintenanceContext': `export const useMaintenance=()=>({config:{enabled:false}});`,
  '../lib/ExamDateContext': `export const useExamDate=()=>({config:globalThis.__world.calendar});`,
  '../components/membership/ui': `export const MembershipPill=()=>null;`,
  '../lib/MembershipContext': `export const useMembership=()=>globalThis.__world.membership;`,
  '../lib/AdminAccessContext': `export const useAdminAccess=()=>({allowed:false});`,
  '../lib/kpssApi': `export const buildGeneralMixedExam=async()=>[];`,
  '../lib/textUtils': `export const calcKpssNet=(c,w)=>c-w*0.25,formatNet=String,prepareQuizQuestions=x=>x;`,
  '../components/CourseCard': `export const CourseCard=()=>null;`,
  '../components/AnnouncementTicker': `export const AnnouncementTicker=()=>null;`,
};
const bundle = await build({
  stdin: {
    contents: `import React,{__mount,__flush} from 'react';import {HomeScreen} from './screens/HomeScreen';
      export const render=h=>{__mount(h);let tree=HomeScreen({});if(__flush()){__mount(h);tree=HomeScreen({});}return tree;};`,
    resolveDir: process.cwd(),
    loader: 'tsx',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  write: false,
  tsconfigRaw: { compilerOptions: { jsx: 'react' } },
  plugins: [{
    name: 'mocks',
    setup(b) {
      b.onResolve({ filter: /.*/ }, a => Object.hasOwn(mocks, a.path) ? { path: a.path, namespace: 'mock' } : null);
      b.onLoad({ filter: /.*/, namespace: 'mock' }, a => ({ contents: mocks[a.path], loader: 'jsx', resolveDir: process.cwd() }));
    },
  }],
});
const filename = path.join(process.cwd(), 'scripts/_personal_preferences_ui.cjs');
const mod = new Module(filename);
mod.filename = filename;
mod.paths = Module._nodeModulePaths(path.dirname(filename));
mod._compile(bundle.outputFiles[0].text, filename);
globalThis.__nav = [];

function nodes(root) {
  const found = [];
  const visit = node => {
    if (node == null || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (typeof node.type === 'function') { visit(node.type(node.props)); return; }
    if (node.type === 'modal' && !node.props.visible) return;
    found.push(node);
    visit(node.props?.children);
  };
  visit(root);
  return found;
}
const byId = (tree, id) => nodes(tree).find(n => n.props?.testID === id);
const byLabel = (tree, label) => nodes(tree).find(n => n.props?.accessibilityLabel === label);
const text = root => {
  let out = '';
  const visit = node => {
    if (node == null || typeof node === 'boolean') return;
    if (typeof node === 'string' || typeof node === 'number') { out += String(node); return; }
    if (Array.isArray(node)) { node.forEach(visit); return; }
    if (typeof node.type === 'function') { visit(node.type(node.props)); return; }
    if (node.type === 'modal' && !node.props.visible) return;
    visit(node.props?.children);
  };
  visit(root);
  return out.replace(/\s+/g, ' ').trim();
};
const baseSettings = {
  dailyGoal: 60,
  examPresetId: 'lisans_2027',
  examMode: 'preset',
  customExamName: '',
  customExamDate: null,
  autoClearMistakes: true,
};
const member = uid => ({
  signedIn: true,
  member: { authUid: uid },
  isVip: true,
  quota: { enforced: false, freeTestsPerCourse: 1 },
  usedFor: () => 0,
  remainingFor: () => 99,
  canStartMixed: () => true,
});
function world(uid = 'uid-A') {
  return {
    calendar: { examDateOverride: '2027-01-10' },
    membership: member(uid),
    app: {
      catalog: { tarih: [] }, results: [], mistakes: [], streak: { current: 0 },
      todayStats: { solved: 12, correct: 10, wrong: 2 },
      settings: { ...baseSettings },
      saveSettings: async () => ({ ok: true, cloud: true }),
    },
  };
}
const open = client => {
  let tree = mod.exports.render(client);
  byLabel(tree, 'Günlük hedef ve sınav ayarlarını düzenle').props.onPress();
  tree = mod.exports.render(client);
  assert.ok(byId(tree, 'personal-preferences-modal'));
  return tree;
};
const enterCustom = (client, goal = '75', name = 'Kişisel ÖABT Tarih', date = '2028-02-29') => {
  let tree = mod.exports.render(client);
  byId(tree, 'exam-mode-custom').props.onPress();
  tree = mod.exports.render(client);
  byId(tree, 'daily-goal-input').props.onChangeText(goal);
  byId(tree, 'custom-exam-name-input').props.onChangeText(name);
  byId(tree, 'custom-exam-date-input').props.onChangeText(date);
  return mod.exports.render(client);
};

// Validation happens before any cloud write; custom mode reveals both inputs.
{
  globalThis.__world = world();
  const client = { slots: [], index: 0, effects: [] };
  let tree = open(client);
  assert.equal(byId(tree, 'custom-exam-name-input'), undefined);
  assert.match(text(tree), /senin Supabase kullanıcı kimliğine kaydedilir/);
  tree = enterCustom(client, '12.5', 'Kişisel Sınav', '2028-02-29');
  await byId(tree, 'save-personal-preferences').props.onPress();
  tree = mod.exports.render(client);
  assert.match(text(tree), /tam sayı olarak girin/);
  byId(tree, 'daily-goal-input').props.onChangeText('75');
  byId(tree, 'custom-exam-date-input').props.onChangeText('2027-02-29');
  await byId(mod.exports.render(client), 'save-personal-preferences').props.onPress();
  assert.match(text(mod.exports.render(client)), /Geçerli bir sınav tarihi/);
}

// Signed-in flow: one confirmed payload, duplicate-submit lock, success notice
// and personal countdown label overriding the admin calendar.
{
  globalThis.__world = world();
  const client = { slots: [], index: 0, effects: [] };
  const calls = [];
  let finish;
  globalThis.__world.app.saveSettings = payload => {
    calls.push(payload);
    return new Promise(resolve => {
      finish = value => {
        if (value.ok) globalThis.__world.app.settings = payload;
        resolve(value);
      };
    });
  };
  open(client);
  const tree = enterCustom(client, '75', '  Kişisel ÖABT Tarih  ', '2028-02-29');
  const pending = byId(tree, 'save-personal-preferences').props.onPress();
  const busy = mod.exports.render(client);
  assert.equal(byId(busy, 'save-personal-preferences').props.disabled, true);
  assert.match(text(busy), /Supabase’e kaydediliyor/);
  byId(busy, 'save-personal-preferences').props.onPress();
  assert.equal(calls.length, 1, 'double tap sends only one save');
  finish({ ok: true, cloud: true });
  await pending;
  assert.deepEqual(calls[0], {
    ...baseSettings,
    dailyGoal: 75,
    examMode: 'custom',
    customExamName: 'Kişisel ÖABT Tarih',
    customExamDate: '2028-02-29',
  });
  const saved = mod.exports.render(client);
  assert.equal(byId(saved, 'personal-preferences-modal'), undefined);
  assert.match(text(byId(saved, 'personal-preferences-notice')), /Supabase’de kendi hesabına kaydedildi/);
  assert.match(text(saved), /Kişisel ÖABT Tarih/);
  assert.doesNotMatch(text(saved), /KPSS Lisans \(GY-GK\) • yönetici takvimi/);
  assert.match(text(saved), /12\s*\/\s*75|12\/75/);
}

// Rejected cloud write keeps the form open and never reports success.
{
  globalThis.__world = world();
  globalThis.__world.app.saveSettings = async () => ({ ok: false, cloud: true, error: 'Çevrimdışı' });
  const client = { slots: [], index: 0, effects: [] };
  open(client);
  const tree = enterCustom(client);
  await byId(tree, 'save-personal-preferences').props.onPress();
  const failed = mod.exports.render(client);
  assert.ok(byId(failed, 'personal-preferences-modal'));
  assert.match(text(failed), /Çevrimdışı/);
  assert.doesNotMatch(text(failed), /Supabase’de kendi hesabına kaydedildi/);
}

// Guest / UID-less legacy sessions clearly remain device-local.
for (const legacy of [false, true]) {
  globalThis.__world = world();
  globalThis.__world.membership = legacy
    ? { ...member(''), member: { email: 'legacy@example.com' } }
    : { ...member(''), signedIn: false, member: null };
  globalThis.__world.app.saveSettings = async payload => {
    globalThis.__world.app.settings = payload;
    return { ok: true, cloud: false };
  };
  const client = { slots: [], index: 0, effects: [] };
  const tree = enterCustomAfterOpen(client);
  assert.match(text(tree), /yalnızca bu cihazda saklanır/);
  await byId(tree, 'save-personal-preferences').props.onPress();
  const local = mod.exports.render(client);
  assert.equal(byId(local, 'personal-preferences-modal'), undefined);
  assert.match(text(byId(local, 'personal-preferences-notice')), /yalnızca bu cihaza kaydedildi/);
}
function enterCustomAfterOpen(client) {
  open(client);
  return enterCustom(client, '33', 'Cihaz Sınavı', '2028-03-01');
}

// A's delayed response is invisible after switching to B and must not unlock
// B's own newer save. Only B's confirmed values are displayed at the end.
{
  globalThis.__world = world('uid-A');
  const client = { slots: [], index: 0, effects: [] };
  const finishes = new Map();
  globalThis.__world.app.saveSettings = payload => new Promise(resolve => {
    finishes.set(globalThis.__world.membership.member.authUid, value => {
      if (value.ok && !value.stale) globalThis.__world.app.settings = payload;
      resolve(value);
    });
  });
  open(client);
  let tree = enterCustom(client, '75', 'A Hesabının Sınavı', '2028-02-29');
  const pendingA = byId(tree, 'save-personal-preferences').props.onPress();

  globalThis.__world = world('uid-B');
  globalThis.__world.app.settings = { ...baseSettings, dailyGoal: 90 };
  globalThis.__world.app.saveSettings = payload => new Promise(resolve => {
    finishes.set('uid-B', value => {
      if (value.ok) globalThis.__world.app.settings = payload;
      resolve(value);
    });
  });
  tree = mod.exports.render(client);
  assert.equal(byId(tree, 'personal-preferences-modal'), undefined, 'account switch closes A draft');
  open(client);
  tree = enterCustom(client, '120', 'B Hesabının Sınavı', '2028-04-01');
  const pendingB = byId(tree, 'save-personal-preferences').props.onPress();
  finishes.get('uid-A')({ ok: false, cloud: true, stale: true });
  await pendingA;
  tree = mod.exports.render(client);
  assert.equal(byId(tree, 'save-personal-preferences').props.disabled, true, 'A response cannot unlock B save');
  assert.doesNotMatch(text(tree), /A Hesabının Sınavı|Oturum değişti/);
  assert.equal(byId(tree, 'personal-preferences-notice'), undefined);
  finishes.get('uid-B')({ ok: true, cloud: true });
  await pendingB;
  tree = mod.exports.render(client);
  assert.match(text(tree), /B Hesabının Sınavı/);
  assert.match(text(tree), /12\s*\/\s*120|12\/120/);
}
console.log('✓ HomeScreen interaction: draft validation, single confirmed save, guest honesty and account-switch race isolation');
