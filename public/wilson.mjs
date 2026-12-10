export function wilsonInterval(wins, total, z = 1.96) {
  if (wins === null || wins === undefined || total === null || total === undefined) return null;
  const successes = Number(wins);
  const sampleSize = Number(total);
  const zScore = Number(z);
  if (!Number.isInteger(successes) || !Number.isInteger(sampleSize) || sampleSize <= 0
    || successes < 0 || successes > sampleSize || !Number.isFinite(zScore) || zScore < 0) return null;

  const proportion = successes / sampleSize;
  const zSquared = zScore ** 2;
  const denominator = 1 + zSquared / sampleSize;
  const center = (proportion + zSquared / (2 * sampleSize)) / denominator;
  const margin = (zScore * Math.sqrt((proportion * (1 - proportion) + zSquared / (4 * sampleSize)) / sampleSize))
    / denominator;
  return {
    lower: Math.max(0, center - margin),
    upper: Math.min(1, center + margin),
  };
}

export function formatWilsonRate(wins, total, z = 1.96) {
  const interval = wilsonInterval(wins, total, z);
  if (!interval) return "Win rate unavailable (95% CI unavailable)";
  const percentage = Math.round((Number(wins) / Number(total)) * 100);
  return `${percentage}% (95% CI: ${Math.round(interval.lower * 100)}% - ${Math.round(interval.upper * 100)}%)`;
}