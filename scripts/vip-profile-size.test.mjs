// VIP profil simgesi: çember ve taç normalin 2 katı; menü taşan kısım kadar yükselir.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

execFileSync('npx', ['esbuild', 'lib/tabBarMetrics.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/tabBarMetricsBundle.mjs', '--log-level=error']);
const M = await import(`/tmp/tabBarMetricsBundle.mjs?${Date.now()}`);
assert.equal(M.VIP_AVATAR, 2 * M.PROFILE_AVATAR, 'VIP çember 2 kat');
assert.equal(M.VIP_AVATAR, 48);
assert.equal(M.VIP_CROWN, 2 * M.PROFILE_CROWN, 'VIP taç 2 kat');
assert.equal(M.VIP_CROWN, 20);
assert.equal(M.tabBarHeight(false, 0), 64, 'VIP değilken menü aynı');
assert.equal(M.tabBarPaddingTop(false), 3);
// İçerik alanı (yükseklik − üst − alt boşluk) VIP'te de normalle aynı: etiketler aynı yerde.
assert.equal(M.tabBarHeight(true, 20) - M.tabBarPaddingTop(true) - (3 + 20), M.tabBarHeight(false, 20) - M.tabBarPaddingTop(false) - (3 + 20));
// Taşan kısım (çemberin kutudan taşması + taç) üst boşluğa sığar.
assert.ok(M.tabBarPaddingTop(true) - 3 >= M.VIP_AVATAR - M.TAB_ICON_BOX + M.VIP_CROWN_OVERHANG, 'çember + taç menüden taşmaz');

const icon = readFileSync('components/ProfileButton.tsx', 'utf8');
assert.match(icon, /size=\{VIP_CROWN\}/, 'VIP taç boyutu sabitten');
assert.match(icon, /width: VIP_AVATAR/, 'VIP çember boyutu sabitten');
for (const f of ['App.tsx', 'components/StackTabBar.tsx']) {
  const s = readFileSync(f, 'utf8');
  assert.match(s, /tabBarHeight\((membership\.)?isVip, (insets\.)?bottom\)/, `${f}: menü yüksekliği VIP'e göre`);
  assert.match(s, /paddingTop: tabBarPaddingTop\((membership\.)?isVip\)/, `${f}: üst boşluk VIP'e göre`);
}
console.log('✓ VIP profil çemberi ve taç 2 kat; alt menü taşan kısım kadar yükselir, etiketler yerinde');
