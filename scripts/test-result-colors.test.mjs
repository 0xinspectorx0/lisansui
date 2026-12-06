import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

execFileSync('npx', ['esbuild', 'lib/testResultColors.ts', '--bundle', '--format=esm', '--platform=neutral', '--outfile=/tmp/testResultColors.mjs', '--log-level=error']);
const { testResultDistribution, resultLabelPositions, resultSkewDegrees } = await import(`/tmp/testResultColors.mjs?${Date.now()}`);
const dist = testResultDistribution(13, 5, 2);
assert.deepEqual(dist.counts, [13, 5, 2]);
assert.equal(dist.total, 20);
assert.deepEqual(dist.segments.map(s => s.start), [0, 0.65, 0.9]);
assert.deepEqual(dist.segments.map(s => s.end), [0.65, 0.9, 1]);
for (const counts of [[20,0,0], [0,20,0], [0,0,20], [0,0,0], [1,18,1], [0,1,19], [-1,NaN,2]]) {
  const { segments, total } = testResultDistribution(...counts);
  assert.ok(segments.every(s => s.start >= 0 && s.end <= 1 && s.start <= s.end));
  if (total) assert.equal(segments[2].end, 1);
  for (const width of [100, 130, 200]) {
    const pos = resultLabelPositions(width, segments);
    const labelWidth = Math.min(38, Math.floor(width / 3));
    assert.equal(pos.length, 3);
    assert.ok(pos[0] >= 0 && pos[2] + labelWidth <= width + 1e-8);
    assert.ok(pos[1] + 1e-8 >= pos[0] + labelWidth && pos[2] + 1e-8 >= pos[1] + labelWidth);
    const angle = resultSkewDegrees(width, 80, segments);
    assert.ok(angle >= 0 && angle <= 14);
    const nonzero = segments.filter(s => s.end > s.start);
    if (nonzero.length > 1) {
      const smallest = Math.min(...nonzero.map(s => (s.end - s.start) * width));
      assert.ok(Math.tan(angle * Math.PI / 180) * 40 <= smallest + 1e-8, 'small slice stays visible at both edges');
    }
  }
}
const sheet = readFileSync('components/TopicTestSheet.tsx', 'utf8');
assert.match(sheet, /\{res && <TestResultDecoration result=\{res\} colors=\{colors\} \/>\}/);
assert.match(sheet, /stored && \(stored\.memberId \?\? 'device:guest'\) === owner/);
assert.match(sheet, /res\.correct.*doğru.*res\.wrong.*yanlış.*res\.blank.*boş/);
const decor = readFileSync('components/TestResultDecoration.tsx', 'utf8');
assert.match(decor, /skewX/);
assert.match(decor, /\['D', 'Y', 'B'\]/);
assert.match(decor, /pointerEvents="none"/);
console.log('✓ Solved test cards: proportional slanted colors, zero/tiny slices, readable labels and ownership');
