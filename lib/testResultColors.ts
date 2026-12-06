/** Percent boundaries are based on the three actual counts, not a stale total. */
export function testResultDistribution(correct: number, wrong: number, blank: number) {
  const counts = [correct, wrong, blank].map(value =>
    Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
  );
  const total = counts.reduce((sum, value) => sum + value, 0);
  const segments = counts.map((count, index) => ({
    count,
    start: total ? counts.slice(0, index).reduce((sum, value) => sum + value, 0) / total : 0,
    end: total ? counts.slice(0, index + 1).reduce((sum, value) => sum + value, 0) / total : 0,
  }));
  return { counts, total, segments };
}

/** Keep each label near its segment, but readable even for zero/tiny slices. */
export function resultLabelPositions(width: number, segments: { start: number; end: number }[]): number[] {
  if (width <= 0 || !segments.length) return [];
  const labelWidth = Math.min(38, Math.floor(width / segments.length));
  const maxLeft = Math.max(0, width - labelWidth);
  const positions = segments.map(segment =>
    Math.max(0, Math.min(maxLeft, ((segment.start + segment.end) / 2) * width - labelWidth / 2))
  );
  for (let i = 1; i < positions.length; i++) positions[i] = Math.max(positions[i], positions[i - 1] + labelWidth);
  positions[positions.length - 1] = Math.min(positions[positions.length - 1], maxLeft);
  for (let i = positions.length - 2; i >= 0; i--) positions[i] = Math.min(positions[i], positions[i + 1] - labelWidth);
  return positions;
}

/** A narrow slice must still reach both edges of the card after skewing. */
export function resultSkewDegrees(width: number, height: number, segments: { start: number; end: number }[]): number {
  const sizes = segments.map(segment => segment.end - segment.start).filter(size => size > 0);
  if (width <= 0 || height <= 0 || sizes.length < 2) return 0;
  const smallest = Math.min(...sizes) * width;
  return Math.min(14, Math.atan((smallest * 2 * 0.8) / height) * 180 / Math.PI);
}
