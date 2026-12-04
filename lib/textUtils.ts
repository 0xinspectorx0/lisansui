import { Question } from './types';

function capitalizeTurkish(text: string): string {
  if (!text) return '';
  const first = text.charAt(0);
  return first.toLocaleUpperCase('tr-TR') + text.slice(1);
}

/**
 * Cleans AI/source-material artifacts found in kpssasistani.com question & explanation texts
 * (e.g. "Kaynak metne göre", "Metinde geçen", etc.) so questions read like clean ÖSYM items.
 */
export function cleanKpssText(raw: string | undefined | null): string {
  if (!raw) return '';
  const lines = raw
    .split('\n')
    .map(line => {
      const stripped = line
        .replace(
          /^[\s""«»\u201c\u201d]*(Kaynak metinde geçen|Kaynak metinde belirtilen|Kaynak metne göre|Kaynak metin'de|Kaynak metinde|Kaynak metin\s*,?|Metinde yer alan bilgilere göre|Metinde bahsedilen|Metinde geçen|Metne göre|Kaynağa göre)[\s""«»\u201c\u201d,:]*/i,
          ''
        )
        .replace(
          /\s*(kaynak metne göre|kaynak metinde belirtilen|kaynak metinde geçen|metne göre|kaynağa göre)\s*/gi,
          ' '
        )
        .replace(/\s{2,}/g, ' ')
        .trim();
      return stripped ? capitalizeTurkish(stripped) : '';
    })
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return lines.join('\n').trim();
}

export function cleanOptionText(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .replace(/^[A-Ea-e][\)\.\-]\s*/, '')
    .replace(/\*\*$/g, '')
    .trim();
}

/**
 * KPSS Standard Net Formula: Doğru - (Yanlış / 4)
 */
export function calcKpssNet(correct: number, wrong: number): number {
  const raw = correct - wrong * 0.25;
  return Math.round(raw * 100) / 100;
}

export function formatNet(net: number): string {
  if (Number.isInteger(net)) return String(net);
  return net.toFixed(2).replace(/\.?0+$/, '');
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Fisher–Yates: her sıralama EŞİT olasılıklı. (`sort(() => Math.random() - 0.5)`
 * taraflıdır — V8'de ilk soru ~%12 ihtimalle yine başta kalır.)
 */
export function shuffleArray<T>(list: readonly T[], random: () => number = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Aynı soru kümesinin son verilen sırası (kümeye göre), yalnız bu oturum için. */
const lastOrderBySet = new Map<string, string>();
const LAST_ORDER_LIMIT = 200;

const questionKeyOf = (q: Question, i: number) => `${q.courseId ?? ''}:${q.topicDocId ?? ''}:${q.id ?? i}`;

/**
 * Soru sırasını karıştırır ve aynı teste tekrar girildiğinde sıranın bir öncekiyle
 * (ve kaynak sırayla) AYNI gelmemesini garanti eder (2+ soruda).
 */
export function shuffleQuestionOrder<T extends Question>(
  questions: readonly T[],
  random: () => number = Math.random
): T[] {
  if (questions.length < 2) return [...questions];
  const keys = questions.map(questionKeyOf);
  const setKey = [...keys].sort().join('|');
  const source = keys.join('|');
  const previous = lastOrderBySet.get(setKey);
  let out: T[] = [...questions];
  for (let attempt = 0; attempt < 8; attempt++) {
    out = shuffleArray(questions, random);
    const sig = out.map(questionKeyOf).join('|');
    // Kimlikleri aynı olan sorular (kopya kayıt) varsa imza değişmeyebilir; o zaman zorlamayız.
    // Önceki giriş varsa ondan farklı olsun; ilk girişte kaynak (havuz) sırasından.
    const avoid = previous ?? source;
    if (sig !== avoid || new Set(keys).size < keys.length) break;
    if (attempt === 7) {
      // Rastgele denemeler hep aynı sırayı verdiyse (2 soruda 1/256) bir kaydır:
      // kimlikler benzersizken kaydırılmış sıra kesinlikle farklıdır.
      out = [...out.slice(1), out[0]];
    }
  }
  if (lastOrderBySet.size >= LAST_ORDER_LIMIT) {
    const oldest = lastOrderBySet.keys().next().value;
    if (oldest !== undefined) lastOrderBySet.delete(oldest);
  }
  lastOrderBySet.set(setKey, out.map(questionKeyOf).join('|'));
  return out;
}

export function shuffleQuestionOptions(q: Question): Question {
  if (!q.options || q.options.length === 0) return q;
  const cleanedOptions = q.options.map(cleanOptionText).filter(Boolean);
  if (cleanedOptions.length === 0) return q;
  const safeAnswerIdx =
    q.answer >= 0 && q.answer < cleanedOptions.length ? q.answer : 0;
  const correctText = cleanedOptions[safeAnswerIdx];
  const shuffled = shuffleArray(cleanedOptions);
  const newAnswer = shuffled.indexOf(correctText);
  return {
    ...q,
    question: cleanKpssText(q.question),
    explanation: cleanKpssText(q.explanation),
    options: shuffled,
    answer: newAnswer >= 0 ? newAnswer : 0,
  };
}

export function prepareQuizQuestions(
  questions: Question[],
  shuffleOrder = true,
  shuffleOpts = true
): Question[] {
  const valid = questions.filter(
    q => q && q.question && Array.isArray(q.options) && q.options.filter(Boolean).length >= 2
  );
  const ordered = shuffleOrder ? shuffleQuestionOrder(valid) : [...valid];
  return ordered.map(q =>
    shuffleOpts
      ? shuffleQuestionOptions(q)
      : {
          ...q,
          question: cleanKpssText(q.question),
          explanation: cleanKpssText(q.explanation),
          options: q.options.map(cleanOptionText),
        }
  );
}

/* ------------------------------------------------ öncüllü soru gösterimi */

const ROMAN_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
/** Satır başındaki öncül numarası (`I. …`, `II) …`, `3. …`); değilse null. */
function linePremise(line: string): { kind: 'roman' | 'digit'; n: number } | null {
  const roman = /^\s*([IVX]{1,4})\s*[.)]\s+\S/.exec(line);
  if (roman) {
    const n = ROMAN_NUMERALS.indexOf(roman[1]) + 1;
    return n > 0 ? { kind: 'roman', n } : null;
  }
  const digit = /^\s*(\d{1,2})\s*[.)]\s+\S/.exec(line);
  return digit ? { kind: 'digit', n: Number(digit[1]) } : null;
}
const SENTENCE_END = /[.!?…;:]$/;

/**
 * Tek satıra birleşmiş öncülleri ayırır:
 *   "…şunlardır: I. Birinci. II. İkinci. III. Üçüncü. Yukarıdakilerden hangileri?"
 *   → "…şunlardır:\n\nI. Birinci.\nII. İkinci.\nIII. Üçüncü.\n\nYukarıdakilerden hangileri?"
 *
 * "I. ve II. Meşrutiyet", "I. Dünya Savaşı … II. Dünya Savaşı" gibi metinleri
 * BÖLMEMEK için şartlar katı: zincir I, II, III… sırasıyla gider; I'den önceki
 * metin boş ya da `: . ? !` ile biter; sonuncusu hariç her öncül cümle sonu
 * işaretiyle biter ve en az iki kelimedir. Şart sağlanmazsa satır aynen kalır.
 */
function splitInlinePremises(line: string): string {
  const hits: { num: number; at: number }[] = [];
  for (const m of line.matchAll(/(^|\s)([IVX]{1,4})[.)]\s+(?=\S)/g)) {
    const num = ROMAN_NUMERALS.indexOf(m[2]) + 1;
    if (num > 0) hits.push({ num, at: (m.index ?? 0) + m[1].length });
  }
  const firstTwo = hits.findIndex(h => h.num === 2);
  if (firstTwo < 0) return line;
  let start = -1;
  for (let i = firstTwo - 1; i >= 0; i--) {
    if (hits[i].num === 1) {
      start = i;
      break;
    }
  }
  if (start < 0) return line;
  const chain = [hits[start]];
  for (let i = start + 1, expect = 2; i < hits.length; i++) {
    if (hits[i].num === expect) {
      chain.push(hits[i]);
      expect++;
    }
  }
  const head = line.slice(0, chain[0].at).trim();
  if (head && !/[:.?!…)]$/.test(head)) return line;
  const premises = chain.map((h, i) =>
    line.slice(h.at, i + 1 < chain.length ? chain[i + 1].at : line.length).trim()
  );
  const wordy = (p: string) => p.split(/\s+/).length >= 3; // numara + en az 2 kelime
  if (!premises.every(wordy)) return line;
  if (!premises.slice(0, -1).every(p => SENTENCE_END.test(p))) return line;

  // Son öncüle yapışmış soru cümlesi ("… Yukarıdakilerden hangileri doğrudur?")
  let tail = '';
  const lastIdx = premises.length - 1;
  const q = /^(.*[.!…])\s+([A-ZÇĞİÖŞÜ][^.!?]*\?)$/.exec(premises[lastIdx]);
  if (q && !/^[IVX]{1,4}[.)]$/.test(q[1].trim())) {
    premises[lastIdx] = q[1].trim();
    tail = q[2].trim();
  }
  return [head, premises.join('\n'), tail].filter(Boolean).join('\n\n');
}

/**
 * Soru metnini test ekranında gösterilecek biçime getirir: öncüller (I., II., …
 * ya da satır başındaki 1., 2. maddeleri) ALT ALTA ve aralarında BOŞ SATIR
 * OLMADAN. Hem tek satıra birleşmiş eski kayıtları hem öncülleri boş satırla
 * ayrılmış kayıtları düzeltir; veriyi değiştirmez, yalnız gösterimi.
 */
export function formatQuestionLayout(raw: string | undefined | null): string {
  if (!raw) return '';
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .flatMap(l => splitInlinePremises(l).split('\n'));
  const out: string[] = [];
  let pendingBlank = false;
  let prevPremise: { kind: 'roman' | 'digit'; n: number } | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      if (out.length) pendingBlank = true;
      continue;
    }
    // Boşluk yalnız bir önceki öncülün SIRADAKİ öncülünden önce silinir (I → II → III);
    // "IV. Mehmet …" / "I. Murat …" diye başlayan giriş cümlesi öncül sayılmaz.
    const pm = linePremise(line);
    const continuesRun: boolean =
      !!pm && !!prevPremise && pm.kind === prevPremise.kind && pm.n === prevPremise.n + 1;
    if (pendingBlank && !continuesRun) out.push('');
    out.push(line);
    pendingBlank = false;
    prevPremise = pm && (pm.n === 1 || continuesRun) ? pm : null;
  }
  return out.join('\n');
}
