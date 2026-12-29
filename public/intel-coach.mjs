export function sampleConfidence(sample) {
  if (sample < 3) return "INSUFFICIENT";
  if (sample < 8) return "LOW";
  if (sample < 20) return "MEDIUM";
  return "HIGH";
}

function caveat(confidence) {
  return confidence === "LOW" ? " Small sample: read as directional." : "";
}

function isRate(block) {
  return Boolean(block) && typeof block.rate === "number";
}

export function sideGapTakeaway(record) {
  const blue = record?.bySide?.blue;
  const red = record?.bySide?.red;
  const sample = Math.min(blue?.total ?? 0, red?.total ?? 0);
  const confidence = sampleConfidence(sample);
  if (!isRate(blue) || !isRate(red)) {
    return { text: "A side gap needs at least 3 games on each side before it is shown.", sample, confidence };
  }
  const gap = Math.round(Math.abs(blue.rate - red.rate) * 100);
  if (gap === 0) return { text: "Blue and red win rates are level.", sample, confidence };
  const leader = blue.rate > red.rate ? "Blue" : "Red";
  return { text: `${leader} side leads by ${gap} points.${caveat(confidence)}`, sample, confidence };
}

export function draftPressureTakeaway(draft) {
  const top = draft?.banPressureAgainst?.[0];
  if (!top) {
    return { text: "No ban-pressure rows in this sample yet.", sample: 0, confidence: "INSUFFICIENT", label: "HEURISTIC" };
  }
  const sample = Number(top.games) || 0;
  const confidence = sampleConfidence(sample);
  if (sample < 3) {
    return { text: "Ban pressure needs at least 3 games before a top target is named.", sample, confidence, label: "HEURISTIC" };
  }
  return {
    text: `Ban pressure against this team is highest on ${top.champion} (${sample} games). Heuristic proxy, not a measured rate.${caveat(confidence)}`,
    sample,
    confidence,
    label: "HEURISTIC",
  };
}

