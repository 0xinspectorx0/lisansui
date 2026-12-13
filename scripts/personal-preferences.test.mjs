import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

async function compile(entryPoint, mocks = {}) {
  const output = await build({
    entryPoints: [entryPoint],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    jsx: 'transform',
    jsxFactory: 'React.createElement',
    tsconfigRaw: { compilerOptions: { jsx: 'react' } },
    write: false,
    plugins: [{
      name: 'mock',
      setup(builder) {
        builder.onResolve({ filter: /.*/ }, args =>
          Object.hasOwn(mocks, args.path) ? { path: args.path, namespace: 'mock' } : null
        );
        builder.onLoad({ filter: /.*/, namespace: 'mock' }, args => ({
          contents: mocks[args.path],
          loader: 'jsx',
          resolveDir: process.cwd(),
        }));
      },
    }],
  });
  const filename = path.join(process.cwd(), `scripts/_${path.basename(entryPoint)}.cjs`);
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  mod._compile(output.outputFiles[0].text, filename);
  return mod.exports;
}

const P = await compile('lib/personalPreferences.ts');
const legacy = P.normalizeUserSettings({
  dailyGoal: 80,
  examPresetId: 'ags_2027',
  autoClearMistakes: false,
});
assert.deepEqual(legacy, {
  dailyGoal: 80,
  examPresetId: 'ags_2027',
  examMode: 'preset',
  customExamName: '',
  customExamDate: null,
  autoClearMistakes: false,
}, 'legacy settings remain compatible');

const customDraft = {
  dailyGoal: '75',
  examPresetId: 'lisans_2027',
  examMode: 'custom',
  customExamName: '  ÖABT Tarih  ',
  customExamDate: '2028-02-29',
};
const built = P.settingsFromDraft(legacy, customDraft);
assert.equal(built.ok, true);
assert.equal(built.settings.dailyGoal, 75);
assert.equal(built.settings.customExamName, 'ÖABT Tarih');
assert.equal(built.settings.customExamDate, '2028-02-29');
assert.equal(built.settings.autoClearMistakes, false, 'unrelated personal settings are preserved');

for (const dailyGoal of ['', '0', '-5', '12.5', '10000', 'abc']) {
  assert.equal(P.settingsFromDraft(legacy, { ...customDraft, dailyGoal }).ok, false, dailyGoal);
}
for (const dailyGoal of ['1', '20', '125', '9999']) {
  assert.equal(P.settingsFromDraft(legacy, { ...customDraft, dailyGoal }).ok, true, dailyGoal);
}
assert.equal(P.settingsFromDraft(legacy, { ...customDraft, customExamName: '   ' }).ok, false);
assert.equal(P.settingsFromDraft(legacy, { ...customDraft, customExamDate: '2027-02-29' }).ok, false);
assert.equal(P.settingsFromDraft(legacy, { ...customDraft, customExamDate: '18.07.2027' }).ok, false);
const presetAgain = P.settingsFromDraft(built.settings, {
  ...customDraft,
  examMode: 'preset',
  examPresetId: 'ags_2027',
});
assert.equal(presetAgain.ok, true);
assert.equal(presetAgain.settings.examMode, 'preset');
assert.equal(presetAgain.settings.customExamName, '');
assert.equal(presetAgain.settings.customExamDate, null);

const preset = { label: 'KPSS Lisans (GY-GK)', dateIso: '2027-07-18' };
assert.deepEqual(P.resolveExamPreference(built.settings, preset, '2027-01-10'), {
  dateIso: '2028-02-29',
  label: 'ÖABT Tarih',
  source: 'personal',
}, 'personal name and date beat the admin calendar');
assert.deepEqual(P.resolveExamPreference(legacy, preset, '2027-01-10'), {
  dateIso: '2027-01-10',
  label: 'KPSS Lisans (GY-GK) • yönetici takvimi',
  source: 'admin',
});
assert.deepEqual(P.resolveExamPreference(legacy, preset, null), {
  dateIso: '2027-07-18',
  label: 'KPSS Lisans (GY-GK)',
  source: 'preset',
});
assert.equal(P.normalizeUserSettings({ dailyGoal: 50000 }).dailyGoal, 9999);
assert.equal(P.normalizeUserSettings({ dailyGoal: -4 }).dailyGoal, 60);
assert.equal(P.normalizeUserSettings({ examPresetId: 'deleted-preset' }).examPresetId, 'lisans_2027');
assert.equal(P.normalizeUserSettings({ examMode: 'custom', customExamName: 'X', customExamDate: 'bad' }).examMode, 'preset');
console.log('✓ Personal preference validation, legacy migration and personal → admin → preset precedence');

// Real userDataSync transport: each Auth binding writes and reads only its own
// (userId, 'settings') PostgREST row, including after an account switch.
{
  const uidA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const uidB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  let authUser = uidA;
  const rows = new Map();
  const requests = [];
  const sync = await compile('lib/userDataSync.ts', {
    './sbGateway': `export const restFetch=(...args)=>globalThis.__preferencesRest(...args);`,
  });
  globalThis.__preferencesRest = async (table, query, init = {}) => {
    requests.push({ table, query, init, authUser });
    if (table !== 'user_data') {
      return { ok: true, status: 200, json: async () => ({ rows: [] }), text: async () => '' };
    }
    if ((init.method || 'GET') === 'POST') {
      const row = JSON.parse(init.body);
      if (row.userId !== authUser) return { ok: false, status: 403, text: async () => 'RLS' };
      rows.set(`${row.userId}|${row.kind}`, row);
      return { ok: true, status: 204, text: async () => '' };
    }
    const wanted = decodeURIComponent(query.match(/userId=eq\.([^&]+)/)?.[1] || '');
    const visible = wanted === authUser ? [...rows.values()].filter(row => row.userId === authUser) : [];
    return { ok: true, status: 200, json: async () => visible, text: async () => '' };
  };
  const payloadA = P.settingsFromDraft(legacy, { ...customDraft, dailyGoal: '45', customExamName: 'A Sınavı' }).settings;
  const payloadB = P.settingsFromDraft(legacy, { ...customDraft, dailyGoal: '140', customExamName: 'B Sınavı' }).settings;
  sync.bindMember({ email: 'a@example.com', userId: uidA });
  assert.equal((await sync.pushUserData('settings', payloadA)).ok, true);
  sync.bindMember({ email: 'b@example.com', userId: uidB });
  authUser = uidB;
  assert.equal((await sync.pushUserData('settings', payloadB)).ok, true);
  assert.equal(rows.size, 2);
  assert.equal(rows.get(`${uidA}|settings`).payload.customExamName, 'A Sınavı');
  assert.equal(rows.get(`${uidB}|settings`).payload.dailyGoal, 140);
  const writes = requests.filter(r => r.init.method === 'POST');
  assert.deepEqual(writes.map(r => r.authUser), [uidA, uidB]);
  assert.ok(writes.every(r => r.query === 'on_conflict=userId,kind'));
  assert.ok(writes.every(r => /resolution=merge-duplicates/.test(r.init.headers.Prefer)));
  const pulledB = await sync.pullUserData();
  assert.deepEqual(pulledB.data.settings, payloadB);
  sync.bindMember({ email: 'a@example.com', userId: uidA });
  authUser = uidA;
  const pulledA = await sync.pullUserData();
  assert.deepEqual(pulledA.data.settings, payloadA);
  sync.bindMember(null);
}
console.log('✓ Real REST settings transport keeps separate Auth UID upserts and pull results across account switches');

// Exercise the real AppProvider callback with deterministic React/storage/cloud
// hooks. No effects are needed: saveSettings is deliberately self-contained.
const cache = new Map();
const mocks = {
  react: `const R={createElement:(type,props,...children)=>({type,props:{...props,children}})};export default R;
    export const createContext=()=>({Provider:'provider'}); export const useContext=()=>null;
    export const useState=initial=>{const h=globalThis.__hooks;const i=h.index++;if(!(i in h.slots))h.slots[i]=typeof initial==='function'?initial():initial;return [h.slots[i],v=>{h.slots[i]=typeof v==='function'?v(h.slots[i]):v;}];};
    export const useRef=initial=>{const h=globalThis.__hooks;const i=h.index++;return h.slots[i]??(h.slots[i]={current:initial});};
    export const useCallback=f=>f; export const useMemo=f=>f(); export const useEffect=()=>{};`,
  '@react-native-async-storage/async-storage': `export default {
    getItem:async key=>globalThis.__cache.get(key)??null,
    setItem:async(key,value)=>{globalThis.__cache.set(key,value);},
    removeItem:async key=>{globalThis.__cache.delete(key);},
  };`,
  './kpssApi': `export const fetchCloudDailyTips=async()=>null,invalidateLiveContent=()=>{},getInitialCatalog=()=>({tarih:[]}),refreshCourseTopics=async()=>[];`,
  './adminStore': `export const applyAdminTips=x=>x,ALL_COURSE_IDS=['tarih'],getAdminState=()=>({settings:{featureFlags:{}}}),subscribeAdmin=()=>()=>{};`,
  './seedData': `export const INITIAL_DAILY_TIPS=[];`,
  './userDataSync': `export const STORAGE_KIND={'@kpss_settings_v2':'settings'};
    export const currentBinding=()=>globalThis.__owner;
    export const pullUserData=async()=>({ok:true,data:{}});
    export const pushUserData=(...args)=>globalThis.__pushSettings(...args);
    export const syncUserTestChanges=async()=>({ok:true});
    export const subscribeBinding=()=>()=>{};`,
  './textUtils': `export const calcKpssNet=(correct,wrong)=>correct-wrong*0.25;`,
  './contentUpdates': `export const watchContentUpdates=()=>()=>{};`,
  './watchUserData': `export const watchUserData=()=>()=>{};`,
  './personalLoadBarrier': `export const finishPersonalLoad=()=>{},subscribePersonalReload=()=>()=>{};`,
};
const App = await compile('lib/AppContext.tsx', mocks);
globalThis.__cache = cache;
let pushes = [];
let pushImpl = async () => ({ ok: true });
globalThis.__pushSettings = (kind, payload) => {
  pushes.push({ kind, payload, owner: globalThis.__owner });
  return pushImpl(kind, payload);
};
const create = () => ({ slots: [], index: 0 });
function render(client) {
  globalThis.__hooks = client;
  client.index = 0;
  return App.AppProvider({ children: null }).props.value;
}
const accountA = { email: 'a@example.com', userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' };
const accountB = { email: 'b@example.com', userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' };
const personalPatch = {
  dailyGoal: 85,
  examMode: 'custom',
  customExamName: 'Kendi KPSS Sınavım',
  customExamDate: '2028-02-29',
};

// A confirmed cloud write is not optimistic and populates only this UID's cache.
{
  const client = create();
  cache.clear(); pushes = []; globalThis.__owner = accountA;
  let finish;
  pushImpl = () => new Promise(resolve => { finish = resolve; });
  const initial = render(client);
  const pending = initial.saveSettings(personalPatch);
  assert.equal(render(client).settings.dailyGoal, 60, 'state waits for Supabase');
  assert.equal(cache.has(App.personalCacheKey('@kpss_settings_v2', accountA)), false);
  finish({ ok: true });
  const result = await pending;
  assert.deepEqual(result, { ok: true, cloud: true });
  const saved = render(client).settings;
  assert.equal(saved.dailyGoal, 85);
  assert.equal(saved.customExamName, 'Kendi KPSS Sınavım');
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].kind, 'settings');
  assert.equal(pushes[0].owner.userId, accountA.userId);
  const cached = JSON.parse(cache.get(App.personalCacheKey('@kpss_settings_v2', accountA)));
  assert.equal(cached.customExamDate, '2028-02-29');
}

// Rejected writes keep both the prior UI state and prior cache.
{
  const client = create();
  cache.clear(); pushes = []; globalThis.__owner = accountA;
  pushImpl = async () => ({ ok: false, error: 'RLS denied' });
  const result = await render(client).saveSettings(personalPatch);
  assert.equal(result.ok, false);
  assert.equal(result.cloud, true);
  assert.match(result.error, /RLS denied/);
  assert.equal(render(client).settings.dailyGoal, 60);
  assert.equal(cache.has(App.personalCacheKey('@kpss_settings_v2', accountA)), false);
}

// Guests get an explicit local-only result and never emit a cloud write.
{
  const client = create();
  cache.clear(); pushes = []; globalThis.__owner = null;
  const result = await render(client).saveSettings({ dailyGoal: 33 });
  assert.deepEqual(result, { ok: true, cloud: false });
  assert.equal(pushes.length, 0);
  assert.equal(render(client).settings.dailyGoal, 33);
  assert.equal(JSON.parse(cache.get('@kpss_settings_v2')).dailyGoal, 33);
}

// A delayed response from account A must never land in account B.
{
  const client = create();
  cache.clear(); pushes = []; globalThis.__owner = accountA;
  let finish;
  pushImpl = () => new Promise(resolve => { finish = resolve; });
  const pending = render(client).saveSettings(personalPatch);
  globalThis.__owner = accountB;
  finish({ ok: true });
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.stale, true);
  assert.equal(result.error, undefined, 'stale responses carry no feedback for the next account');
  assert.equal(render(client).settings.dailyGoal, 60);
  assert.equal(cache.has(App.personalCacheKey('@kpss_settings_v2', accountB)), false);
}

// A newer personal edit wins over an older save completion.
{
  const client = create();
  cache.clear(); pushes = []; globalThis.__owner = accountA;
  let finishFirst;
  pushImpl = (_kind, payload) => payload.dailyGoal === 80
    ? new Promise(resolve => { finishFirst = resolve; })
    : Promise.resolve({ ok: true });
  const view = render(client);
  const older = view.saveSettings({ dailyGoal: 80 });
  view.updateSettings({ dailyGoal: 120 });
  await Promise.resolve();
  finishFirst({ ok: true });
  const result = await older;
  assert.equal(result.ok, false);
  assert.match(result.error, /bu sırada değişti/);
  assert.equal(render(client).settings.dailyGoal, 120);
}
console.log('✓ AppContext settings save waits for Supabase, isolates identities/caches and handles guest/failure/race paths');

const home = readFileSync('screens/HomeScreen.tsx', 'utf8');
assert.match(home, /testID="daily-goal-input"/);
assert.match(home, /testID="custom-exam-name-input"/);
assert.match(home, /testID="custom-exam-date-input"/);
assert.match(home, /saveSettings\(built\.settings\)/);
assert.match(home, /<KeyboardAvoidingView[\s\S]*?<ScrollView[\s\S]*?keyboardShouldPersistTaps="handled"/);
assert.doesNotMatch(home, /updateSettings\(\{\s*(dailyGoal|examPresetId)/, 'modal drafts save once instead of writing partial keystrokes');
console.log('✓ Home exposes editable daily goal, exam name/date and keyboard-safe confirmed save form');
const paywall = readFileSync('screens/MembershipPaywallScreen.tsx', 'utf8');
assert.match(paywall, /Math\.max\(MIN_DAILY_GOAL, settings\.dailyGoal - 20\)/, 'quick goal reduction never raises a custom low goal');
for (const goal of [1, 5, 10, 20, 75]) {
  assert.ok(Math.max(P.MIN_DAILY_GOAL, goal - 20) <= goal);
}
