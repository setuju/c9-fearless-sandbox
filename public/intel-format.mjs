export function isCount(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function countText(value) {
  return isCount(value) ? String(value) : "Unavailable";
}

export function countRate(count, denominator) {
  if (!isCount(count) || !isCount(denominator) || denominator === 0) return "Insufficient data";
  if (count > denominator) return `Basis error (${count} exceeds ${denominator})`;
  return `${count} of ${denominator} (${((count / denominator) * 100).toFixed(1)}%)`;
}
