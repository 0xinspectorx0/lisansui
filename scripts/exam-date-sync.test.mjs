import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import Module from 'node:module';
import path from 'node:path';

const mocks = {
  react: `const R={createElement:(type,props,...children)=>({type,props:{...props,children}})};export default R;
    export const createContext=()=>({Provider:'provider'});
    export const useContext=()=>null;
    export const useState=initial=>{const h=globalThis.__client;const i=h.index++;if(!(i in h.slots))h.slots[i]=initial;return [h.slots[i],v=>{h.slots[i]=typeof v==='function'?v(h.slots[i]):v;}];};
    export const useRef=initial=>{const h=globalThis.__client;const i=h.index++;return h.slots[i]??(h.slots[i]={current:initial});};
    export const useCallback=f=>f;
    export const useEffect=f=>{if(!globalThis.__client.mounted)globalThis.__client.effects.push(f);};`,
  'react/jsx-runtime': `export const jsx=(type,props)=>({type,props});export const jsxs=jsx;`,
  'react-native': `export const AppState={addEventListener:(event,fn)=>{const item={event,fn,active:true};globalThis.__appListeners.push(item);return {remove(){item.active=false;}};}};`,
  '@supabase/realtime-js': `export class RealtimeClient {
    channel(name){return {on:(event,filter,cb)=>{const item={name,filter,cb};globalThis.__channels.push(item);return {subscribe:status=>{globalThis.__subscriptions.push(status);}};}};}
    disconnect(){globalThis.__disconnects++;}
  }`,
  './supabaseConfig': `export const cloudTarget=()=>({url:'https://example.invalid',anonKey:'key',schema:'public'});export const isCloudConfigured=()=>true;`,
  './sbGateway': `export const restFetch=(...args)=>globalThis.__rest(...args);`,
};

const output = await build({
  entryPoints: ['lib/ExamDateContext.tsx'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  jsx: 'transform',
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
const filename = path.join(process.cwd(), 'scripts/_exam_date_sync.cjs');
const mod = new Module(filename);
mod.filename = filename;
mod.paths = Module._nodeModulePaths(path.dirname(filename));
mod._compile(output.outputFiles[0].text, filename);

for (const valid of ['2027-07-18', '2028-02-29', '2026-12-13']) {
  assert.equal(mod.exports.isValidExamDate(valid), true, valid);
}
for (const invalid of ['2027-02-29', '2027-02-30', '2027-13-01', '2027-7-18', '18.07.2027', '', '2027-07-18x']) {
  assert.equal(mod.exports.isValidExamDate(invalid), false, invalid);
}

const realSetInterval = globalThis.setInterval;
const realClearInterval = globalThis.clearInterval;
const intervals = new Set();
globalThis.setInterval = fn => {
  const handle = { fn };
  intervals.add(handle);
  return handle;
};
globalThis.clearInterval = handle => intervals.delete(handle);
const windowListeners = [];
globalThis.window = {
  addEventListener: (event, fn) => windowListeners.push({ event, fn, active: true }),
  removeEventListener: (event, fn) => {
    const item = windowListeners.find(x => x.event === event && x.fn === fn);
    if (item) item.active = false;
  },
};
globalThis.__channels = [];
globalThis.__subscriptions = [];
globalThis.__appListeners = [];
globalThis.__disconnects = 0;

let stored = { exam_date_override: null };
let writes = 0;
let offline = false;
let denied = false;
let emptyPatch = false;
let malformed = false;
let heldRead = null;
globalThis.__rest = async (table, query, options) => {
  assert.equal(table, 'app_settings');
  assert.equal(query, 'id=eq.1&select=exam_date_override');
  if (options?.method === 'PATCH') {
    if (offline) throw new Error('offline');
    if (denied) return { ok: false, status: 403, text: async () => 'RLS denied' };
    if (emptyPatch) return { ok: true, json: async () => [] };
    stored = JSON.parse(options.body);
    writes++;
    return { ok: true, json: async () => [{ ...stored }] };
  }
  if (offline) throw new Error('offline');
  const snapshot = { ...stored };
  if (heldRead) await heldRead;
  return {
    ok: true,
    json: async () => [malformed ? { unexpected: true } : snapshot],
  };
};

const create = () => ({ slots: [], effects: [], mounted: false, index: 0, cleanup: [] });
function render(client) {
  globalThis.__client = client;
  client.index = 0;
  return mod.exports.ExamDateProvider({ children: null }).props.value;
}
async function mount(client) {
  render(client);
  client.mounted = true;
  client.cleanup = client.effects.map(effect => effect());
  await flush();
  return render(client);
}
const flush = () => new Promise(resolve => setTimeout(resolve, 0));
const emitApp = (index, state) => globalThis.__appListeners.filter(x => x.active)[index].fn(state);

try {
  const loading = create();
  const admin = create();
  const user = create();
  assert.equal(render(loading).config, null, 'loading is distinct from a loaded NULL override');
  let adminValue = await mount(admin);
  let userValue = await mount(user);
  assert.deepEqual(adminValue.config, { examDateOverride: null });
  assert.deepEqual(userValue.config, { examDateOverride: null });
  assert.equal(globalThis.__channels[1].filter.table, 'app_settings');

  assert.equal(await adminValue.save('2027-08-15'), true);
  assert.equal(writes, 1);
  assert.equal(render(admin).config.examDateOverride, '2027-08-15');
  assert.equal(render(user).config.examDateOverride, null, 'no cross-client local mutation');
  globalThis.__channels[1].cb();
  await flush();
  assert.equal(render(user).config.examDateOverride, '2027-08-15', 'Realtime invalidation re-reads the cloud row');

  stored = { exam_date_override: '2027-09-20' };
  [...intervals][1].fn();
  await flush();
  assert.equal(render(user).config.examDateOverride, '2027-09-20', 'polling covers blocked Realtime');

  stored = { exam_date_override: null };
  emitApp(1, 'active');
  await flush();
  userValue = render(user);
  assert.deepEqual(userValue.config, { examDateOverride: null }, 'foreground refresh propagates clearing the date');

  assert.equal(await render(admin).save('2027-10-03'), true);
  stored = { exam_date_override: '2027-10-03' };
  windowListeners.filter(x => x.active)[1].fn();
  await flush();
  assert.equal(render(user).config.examDateOverride, '2027-10-03', 'online recovery refreshes other devices');

  denied = true;
  assert.equal(await render(user).save('2028-01-01'), false);
  assert.equal(writes, 2, 'rejected write does not reach storage');
  assert.equal(render(user).config.examDateOverride, '2027-10-03', 'rejected write is not optimistic');
  assert.match(render(user).error, /kaydedilemedi.*403/s);
  denied = false;

  emptyPatch = true;
  assert.equal(await render(user).save('2028-01-01'), false, 'RLS-filtered empty PATCH is not a success');
  assert.equal(render(user).config.examDateOverride, '2027-10-03');
  assert.match(render(user).error, /yetkiniz yok/);
  emptyPatch = false;

  assert.equal(await render(admin).save('2027-02-30'), false);
  assert.equal(writes, 2, 'invalid calendar dates are never sent');
  assert.equal(render(admin).config.examDateOverride, '2027-10-03');

  offline = true;
  await render(user).refresh();
  assert.equal(render(user).config.examDateOverride, '2027-10-03', 'transient offline keeps the last verified date');
  assert.match(render(user).error, /offline/);
  offline = false;
  await render(user).refresh();
  assert.equal(render(user).error, null);

  // A slow GET that started before a PATCH returns an older snapshot. It must
  // not roll the admin back after the PATCH has already succeeded.
  let release;
  heldRead = new Promise(resolve => { release = resolve; });
  const staleRead = render(admin).refresh();
  await flush();
  assert.equal(await render(admin).save('2028-02-29'), true);
  release();
  await staleRead;
  heldRead = null;
  assert.equal(render(admin).config.examDateOverride, '2028-02-29', 'stale reads cannot overwrite a newer save');

  malformed = true;
  await render(user).refresh();
  assert.equal(render(user).config.examDateOverride, '2027-10-03');
  assert.match(render(user).error, /0016_global_exam_date/);
  malformed = false;

  assert.equal(await render(admin).save(null), true);
  globalThis.__channels[1].cb();
  await flush();
  assert.deepEqual(render(user).config, { examDateOverride: null });

  for (const client of [admin, user]) {
    for (const dispose of client.cleanup) dispose?.();
  }
  assert.equal(intervals.size, 0, 'polling timers are cleaned up');
  assert.equal(globalThis.__disconnects, 2, 'Realtime sockets are cleaned up');
  assert.ok(globalThis.__appListeners.every(x => !x.active));
  assert.ok(windowListeners.every(x => !x.active));

  const app = readFileSync('App.tsx', 'utf8');
  const home = readFileSync('screens/HomeScreen.tsx', 'utf8');
  const settings = readFileSync('screens/AdminSettingsScreen.tsx', 'utf8');
  const store = readFileSync('lib/adminStore.ts', 'utf8');
  const adminContext = readFileSync('lib/AdminContext.tsx', 'utf8');
  assert.match(app, /<ExamDateProvider>\s*<RootNavigator/);
  assert.match(home, /examCalendar\?\.examDateOverride/);
  assert.doesNotMatch(home, /admin\.examDateOverride/);
  assert.match(settings, /examCalendar\.save\(next \|\| null\)/);
  assert.doesNotMatch(settings, /patchSettings\(\{\s*examDateOverride/);
  assert.doesNotMatch(store + adminContext, /examDateOverride/, 'no device-local exam-date source remains');

  console.log('✓ Exam date sync: two clients, Realtime + polling + foreground/online refresh, NULL reset, validation and race safety');
} finally {
  globalThis.setInterval = realSetInterval;
  globalThis.clearInterval = realClearInterval;
  delete globalThis.window;
}
