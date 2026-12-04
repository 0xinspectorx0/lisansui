// Parola en az 8 karakter; giriş butonu olan her yerde üye ol seçeneği; eski bilgi notu kaldırıldı.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

execFileSync('npx', ['esbuild', 'lib/passwordPolicy.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/passwordPolicyBundle.mjs', '--log-level=error']);
const P = await import(`/tmp/passwordPolicyBundle.mjs?${Date.now()}`);
assert.equal(P.MIN_PASSWORD_LENGTH, 8);
assert.equal(P.passwordTooShort('1234567'), true);
assert.equal(P.passwordTooShort('12345678'), false);
assert.equal(P.passwordTooShort(''), true);
assert.equal(P.passwordTooShort(undefined), true);
assert.equal(P.passwordLengthError('Yeni parola'), 'Yeni parola en az 8 karakter olmalı.');
assert.equal(P.PASSWORD_HINT, 'en az 8 karakter');

const read = f => readFileSync(f, 'utf8');
function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs)$/.test(n)) out.push(p);
  }
  return out;
}
const sources = ['lib', 'screens', 'components'].flatMap(d => walk(d)).concat('App.tsx');
for (const f of sources) {
  const s = read(f);
  assert.ok(!/en az 6 karakter/i.test(s), `${f}: "en az 6 karakter" kalmamalı`);
  assert.ok(!/(assword|pwNext|newPassword|next0)[^\n]{0,30}\.length < 6/.test(s), `${f}: parola için 6 sınırı kalmamalı`);
}

const auth = read('screens/AuthScreen.tsx');
assert.ok(!/onay mailindeki bağlantıya tıklayarak/.test(auth), 'alt bilgi notu silindi');
assert.ok(!/VIP durumu da Supabase/.test(auth), 'VIP notu silindi');
assert.match(auth, /placeholder=\{PASSWORD_HINT\}/, 'giriş/üye ol parola alanı "en az 8 karakter"');
assert.match(auth, /Hesabın yok mu\? Üye ol/, 'şifremi unuttum ekranında üye ol');
assert.match(read('lib/authClient.ts'), /at least \\d\+ characters/, 'Supabase mesajı sayıdan bağımsız eşleşir');

// Giriş butonu olan her yerde üye ol seçeneği de olmalı (yönetici paneli kapısı hariç).
const signInPlaces = sources.filter(f => f !== 'screens/AuthScreen.tsx' && f !== 'components/admin/AdminGate.tsx' && /navigate\('Auth', \{ mode: 'giris' \}\)|onRequestSignIn|>Giriş yap</.test(read(f)));
for (const f of signInPlaces) {
  const s = read(f);
  assert.ok(/uye-ol|onRequestSignUp|Üye ol/.test(s), `${f}: giriş yanında üye ol seçeneği olmalı`);
}
assert.match(read('components/ReportQuestionModal.tsx'), /onPress=\{onRequestSignUp\}/);
assert.match(read('screens/QuizScreen.tsx'), /onRequestSignUp=\{\(\) => \{[\s\S]{0,120}mode: 'uye-ol'/);
assert.match(read('components/admin/MaintenanceGate.tsx'), /mode: 'uye-ol'/);

console.log('✓ Parola en az 8 karakter; giriş olan her yerde üye ol; eski bilgi notu kaldırıldı');
