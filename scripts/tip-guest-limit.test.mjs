// Üye olmayanlar hap bilgide her desteden (ders) yalnız 3 kart görür (Hap Bilgiler sekmesi + ana ekran kutusu).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/tipAccess.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/tipAccessBundle.mjs', '--log-level=error']);
const { GUEST_TIP_LIMIT, tipsVisibleTo, hiddenTipCount } = await import(`/tmp/tipAccessBundle.mjs?${Date.now()}`);

const tips = Array.from({ length: 10 }, (_, i) => `Bilgi ${i + 1}: cevap ${i + 1}`);
assert.equal(GUEST_TIP_LIMIT, 3);
assert.deepEqual(tipsVisibleTo(tips, false), tips.slice(0, 3), 'misafir ilk 3 kartı görür');
assert.deepEqual(tipsVisibleTo(tips, true), tips, 'üye tümünü görür');
assert.equal(hiddenTipCount(tips, false), 7);
assert.equal(hiddenTipCount(tips, true), 0);
assert.deepEqual(tipsVisibleTo(tips.slice(0, 2), false), tips.slice(0, 2), '3ten az varsa hepsi');
assert.equal(hiddenTipCount(tips.slice(0, 2), false), 0);
const src = tips.slice();
tipsVisibleTo(src, false);
assert.deepEqual(src, tips, 'kaynak liste değişmez');

// Ekran sözleşmesi: iki ekran da kısıtlı listeyi kullanır.
const tipsScreen = readFileSync('screens/TipsScreen.tsx', 'utf8');
assert.match(tipsScreen, /dailyTips: allTips/, 'TipsScreen ham listeyi doğrudan kullanmaz');
assert.match(tipsScreen, /tipsVisibleTo\(allTips, signedIn\)/);
assert.match(tipsScreen, /navigate\('Auth', \{ mode: 'uye-ol' \}\)/, 'üye ol yönlendirmesi');
const home = readFileSync('screens/HomeScreen.tsx', 'utf8');
assert.match(home, /tipsVisibleTo\(dailyTips, membership\.signedIn\)/);
assert.match(home, /const currentTip = homeTips\[/, 'ana ekran kutusu kısıtlı listeden');

console.log('✓ Üye olmayanlar hap bilgide her desteden yalnız 3 kart görür; üyeler tümünü');
