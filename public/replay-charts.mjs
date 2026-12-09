const IMPACTFUL_GOLD_SWING = 1500;
const SVG_NS = "http://www.w3.org/2000/svg";

function finiteNonNegative(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function formatGold(value) {
  const rounded = Math.round(value);
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toLocaleString("en-US")}`;
}

function formatGoldAxis(value) {
  const thousands = value / 1000;
  const sign = thousands > 0 ? "+" : "";
  return `${sign}${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
}

export function winProbabilityFromGoldDiff(goldDiff) {
  if (goldDiff === null || goldDiff === undefined || goldDiff === "") return null;
  const difference = Number(goldDiff);
  if (!Number.isFinite(difference)) return null;
  return 100 / (1 + Math.exp(-difference / 4000));
}

export function buildWinProbabilityPoints(goldPoints) {
  if (!Array.isArray(goldPoints) || goldPoints.length < 2) return [];
  const points = goldPoints.map((point) => ({
    timeSec: finiteNonNegative(point?.timeSec),
    goldDelta: point?.goldDelta === null || point?.goldDelta === undefined || point?.goldDelta === ""
      ? Number.NaN
      : Number(point.goldDelta),
  }));
  if (points.some((point) => point.timeSec === null || !Number.isFinite(point.goldDelta))) return [];

  const samplesPerSegment = 8;
  const curve = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    for (let sample = 0; sample < samplesPerSegment; sample += 1) {
      const progress = sample / samplesPerSegment;
      const goldDelta = start.goldDelta + (end.goldDelta - start.goldDelta) * progress;
      curve.push({
        timeSec: start.timeSec + (end.timeSec - start.timeSec) * progress,
        goldDelta,
        probability: winProbabilityFromGoldDiff(goldDelta),
      });
    }
  }
  const lastPoint = points.at(-1);
  curve.push({ ...lastPoint, probability: winProbabilityFromGoldDiff(lastPoint.goldDelta) });
  return curve;
}

function objectiveCategory(type) {
  const name = String(type ?? "").toLocaleLowerCase("en-US");
  if (/void.?grub|grub/.test(name)) return "grubs";
  if (/rift.?herald|herald/.test(name)) return "heralds";
  if (/dragon|drake/.test(name)) return "drakes";
  return null;
}

function majorObjectiveLabel(event) {
  const type = String(event?.type ?? "").toLocaleLowerCase("en-US");
  if (event?.kind !== "objective" && !/slay/.test(type)) return null;
  if (/baron/.test(type)) return "Baron";
  if (/dragon|drake/.test(type)) return "Drake";
  return null;
}

export function buildMajorObjectiveTimings(events) {
  return (Array.isArray(events) ? events : [])
    .map((event) => ({
      label: majorObjectiveLabel(event),
      timeSec: finiteNonNegative(event?.timeSec),
    }))
    .filter((event) => event.label && event.timeSec !== null)
    .sort((left, right) => left.timeSec - right.timeSec);
}

export function buildGoldDeltaPoints(snapshots, objectiveEvents = []) {
  const byTime = new Map();
  for (const snapshot of Array.isArray(snapshots) ? snapshots : []) {
    const timeSec = finiteNonNegative(snapshot?.timeSec);
    const blueGold = finiteNonNegative(snapshot?.blueGold);
    const redGold = finiteNonNegative(snapshot?.redGold);
    if (timeSec === null || blueGold === null || redGold === null) continue;
    byTime.set(timeSec, { timeSec, blueGold, redGold, goldDelta: blueGold - redGold });
  }
  const points = [...byTime.values()].sort((left, right) => left.timeSec - right.timeSec);
  if (points.length < 2) return [];

  const objectiveTimes = new Set((Array.isArray(objectiveEvents) ? objectiveEvents : [])
    .filter((event) => event?.kind === "objective" || /slay/i.test(String(event?.type ?? "")))
    .map((event) => finiteNonNegative(event?.timeSec))
    .filter((timeSec) => timeSec !== null));

  return points.filter((point, index) => index === 0
    || index === points.length - 1
    || Math.abs(point.goldDelta - points[index - 1].goldDelta) > IMPACTFUL_GOLD_SWING
    || objectiveTimes.has(point.timeSec));
}

export function buildObjectiveTradeData(timeline) {
  const categories = [
    { key: "drakes", label: "Drakes", blue: 0, red: 0 },
    { key: "grubs", label: "Grubs", blue: 0, red: 0 },
    { key: "heralds", label: "Heralds", blue: 0, red: 0 },
  ];
  const categoryByKey = new Map(categories.map((category) => [category.key, category]));
  let observedObjectiveCount = 0;
  let unattributedObjectiveCount = 0;
  let attributedObjectiveCount = 0;

  for (const event of Array.isArray(timeline) ? timeline : []) {
    if (event?.kind !== "objective" && !/slay/i.test(String(event?.type ?? ""))) continue;
    const category = categoryByKey.get(objectiveCategory(event.type));
    if (!category) continue;
    observedObjectiveCount += 1;
    const side = String(event.side ?? "").toLocaleLowerCase("en-US");
    if (side !== "blue" && side !== "red") {
      unattributedObjectiveCount += 1;
      continue;
    }
    category[side] += 1;
    attributedObjectiveCount += 1;
  }

  return { categories, observedObjectiveCount, unattributedObjectiveCount, attributedObjectiveCount };
}

export function renderGoldDeltaSvg(points, objectiveEvents = []) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const safePoints = points.map((point) => ({
    timeSec: finiteNonNegative(point?.timeSec),
    goldDelta: Number(point?.goldDelta),
  }));
  if (safePoints.some((point) => point.timeSec === null
    || !Number.isFinite(point.goldDelta))
    || new Set(safePoints.map((point) => point.timeSec)).size < 2) return null;
  const objectiveMarkers = buildMajorObjectiveTimings(objectiveEvents);
  const probabilityPoints = buildWinProbabilityPoints(safePoints);
  const width = 720;
  const height = 320;
  const left = 168;
  const right = 72;
  const top = 56;
  const bottom = 82;
  const plotWidth = width - left - right;
  const plotHeight = height - top - bottom;
  const maxTime = Math.max(...safePoints.map((point) => point.timeSec), ...objectiveMarkers.map((event) => event.timeSec));
  const deltas = safePoints.map((point) => point.goldDelta);
  const rawMin = Math.min(0, ...deltas);
  const rawMax = Math.max(0, ...deltas);
  const range = Math.max(1000, rawMax - rawMin);
  const minGold = rawMin - range * 0.08;
  const maxGold = rawMax + range * 0.08;
  const x = (timeSec) => left + (timeSec / maxTime) * plotWidth;
  const y = (gold) => top + ((maxGold - gold) / (maxGold - minGold)) * plotHeight;
  const yProbability = (percentage) => top + ((100 - percentage) / 100) * plotHeight;
  const polyline = safePoints.map((point) => `${x(point.timeSec).toFixed(2)},${y(point.goldDelta).toFixed(2)}`).join(" ");
  const probabilityPolyline = probabilityPoints
    .map((point) => `${x(point.timeSec).toFixed(2)},${yProbability(point.probability).toFixed(2)}`)
    .join(" ");
  const ticks = [0, 1, 2, 3].map((index) => minGold + ((maxGold - minGold) * index) / 3);
  const grid = ticks.map((tick) => `<g class="chart-grid-line"><line x1="${left}" y1="${y(tick).toFixed(2)}" x2="${width - right}" y2="${y(tick).toFixed(2)}"/><text x="${left - 10}" y="${(y(tick) + 5).toFixed(2)}" text-anchor="end">${formatGoldAxis(tick)}</text></g>`).join("");
  const timeTicks = [0, 0.5, 1].map((fraction) => {
    const timeSec = maxTime * fraction;
    const minute = (timeSec / 60).toFixed(timeSec % 60 === 0 ? 0 : 1).replace(/\.0$/, "");
    return `<g class="chart-time-tick"><line x1="${x(timeSec).toFixed(2)}" y1="${height - bottom}" x2="${x(timeSec).toFixed(2)}" y2="${height - bottom + 6}"/><text x="${x(timeSec).toFixed(2)}" y="${height - bottom + 23}" text-anchor="middle">${minute}</text></g>`;
  }).join("");
  const markers = safePoints.map((point) => {
    const minute = (point.timeSec / 60).toFixed(1).replace(/\.0$/, "");
    return `<circle class="gold-chart-point" cx="${x(point.timeSec).toFixed(2)}" cy="${y(point.goldDelta).toFixed(2)}" r="5"><title>${minute} min: ${formatGold(point.goldDelta)} gold</title></circle>`;
  }).join("");
  const probabilityTicks = [0, 25, 50, 75, 100].map((percentage) => {
    const tickY = yProbability(percentage).toFixed(2);
    return `<g class="chart-probability-tick"><line x1="${width - right}" y1="${tickY}" x2="${width - right + 5}" y2="${tickY}"/><text x="${width - right + 9}" y="${(Number(tickY) + 4).toFixed(2)}">${percentage}%</text></g>`;
  }).join("");
  const objectiveMarkerSvg = objectiveMarkers.map(({ label, timeSec }) => {
    const minute = (timeSec / 60).toFixed(1).replace(/\.0$/, "");
    const markerX = x(timeSec).toFixed(2);
    const markerY = height - bottom;
    return `<path class="gold-chart-objective-marker" d="M ${(x(timeSec) - 4).toFixed(2)} ${(markerY - 7).toFixed(2)} L ${(x(timeSec) + 4).toFixed(2)} ${(markerY - 7).toFixed(2)} L ${markerX} ${(markerY + 1).toFixed(2)} Z"><title>${label} objective · ${minute} min</title></path>`;
  }).join("");

  return `<svg class="replay-chart-svg" xmlns="${SVG_NS}" viewBox="0 0 720 320" role="img" aria-label="Full-game gold delta with logistic win probability (heuristic) and timed Drake and Baron markers" preserveAspectRatio="xMidYMid meet"><title>Full-Game Gold Delta</title>${grid}<text class="chart-axis-label" x="${left}" y="${top - 10}">Gold Δ</text><line class="chart-axis" x1="${left}" y1="${top}" x2="${left}" y2="${height - bottom}"/><line class="chart-axis" x1="${left}" y1="${height - bottom}" x2="${width - right}" y2="${height - bottom}"/><line class="chart-axis" x1="${width - right}" y1="${top}" x2="${width - right}" y2="${height - bottom}"/><line class="chart-zero-line" x1="${left}" y1="${y(0).toFixed(2)}" x2="${width - right}" y2="${y(0).toFixed(2)}"/><polyline class="gold-chart-line" points="${polyline}"/>${timeTicks}${markers}${objectiveMarkerSvg}<polyline class="win-probability-line" points="${probabilityPolyline}"><title>Win Probability (heuristic) · P(win) = 1 / (1 + exp(-GoldDiff / 4000))</title></polyline>${probabilityTicks}<text class="chart-axis-label" x="${width - 11}" y="${top + plotHeight / 2}" text-anchor="middle" transform="rotate(90 ${width - 11} ${top + plotHeight / 2})">Win Probability (heuristic)</text><text class="chart-axis-label" x="${left + plotWidth / 2}" y="${height - 12}" text-anchor="middle">Game time (minutes)</text></svg>`;
}

export function renderObjectiveTradeSvg(data) {
  if (!Array.isArray(data?.categories)) return null;
  const categoryDefinitions = [
    { key: "drakes", label: "Drakes" },
    { key: "grubs", label: "Grubs" },
    { key: "heralds", label: "Heralds" },
  ];
  const categories = categoryDefinitions.map(({ key, label }) => {
    const source = data.categories.find((category) => category?.key === key);
    const blue = Number(source?.blue);
    const red = Number(source?.red);
    if (!Number.isSafeInteger(blue) || blue < 0 || !Number.isSafeInteger(red) || red < 0) return null;
    return { key, label, blue, red };
  });
  if (categories.some((category) => category === null)
    || categories.every((category) => category.blue === 0 && category.red === 0)) return null;
  const width = 720;
  const height = 320;
  const top = 74;
  const bottom = 55;
  const chartHeight = height - top - bottom;
  const maxCount = Math.max(1, ...categories.flatMap(({ blue, red }) => [blue, red]));
  const barWidth = 48;
  const groups = categories.map((category, index) => {
    const center = 142 + index * 218;
    const blueHeight = (category.blue / maxCount) * chartHeight;
    const redHeight = (category.red / maxCount) * chartHeight;
    const baseY = height - bottom;
    return `<g class="objective-chart-group"><rect class="objective-bar objective-bar-blue" x="${center - barWidth - 5}" y="${(baseY - blueHeight).toFixed(2)}" width="${barWidth}" height="${blueHeight.toFixed(2)}" rx="4"><title>Blue ${category.label}: ${category.blue} observed</title></rect><rect class="objective-bar objective-bar-red" x="${center + 5}" y="${(baseY - redHeight).toFixed(2)}" width="${barWidth}" height="${redHeight.toFixed(2)}" rx="4"><title>Red ${category.label}: ${category.red} observed</title></rect><text class="objective-bar-count" x="${center - barWidth / 2 - 5}" y="${(baseY - blueHeight - 8).toFixed(2)}" text-anchor="middle">${category.blue}</text><text class="objective-bar-count" x="${center + barWidth / 2 + 5}" y="${(baseY - redHeight - 8).toFixed(2)}" text-anchor="middle">${category.red}</text><text class="objective-category-label" x="${center}" y="${height - 20}" text-anchor="middle">${category.label}</text></g>`;
  }).join("");

  return `<svg class="replay-chart-svg" xmlns="${SVG_NS}" viewBox="0 0 720 320" role="img" aria-label="Observed Drake, Grub, and Herald objective kills by Blue and Red side" preserveAspectRatio="xMidYMid meet"><title>Observed Objective Trades</title><line class="chart-axis" x1="64" y1="${top}" x2="64" y2="${height - bottom}"/><line class="chart-axis" x1="64" y1="${height - bottom}" x2="698" y2="${height - bottom}"/>${groups}<g class="objective-chart-legend"><rect class="objective-bar objective-bar-blue" x="244" y="28" width="14" height="14" rx="2"/><text x="264" y="46">Blue</text><rect class="objective-bar objective-bar-red" x="332" y="28" width="14" height="14" rx="2"/><text x="352" y="46">Red</text></g><text class="chart-axis-label" x="18" y="${top + chartHeight / 2}" text-anchor="middle" transform="rotate(-90 18 ${top + chartHeight / 2})">Kills</text></svg>`;
}

export function appendReplayChart(container, svgMarkup, documentRef = globalThis.document) {
  container.replaceChildren();
  if (!svgMarkup || !documentRef?.createElementNS) return false;
  const parser = new DOMParser();
  const parsed = parser.parseFromString(svgMarkup, "image/svg+xml");
  if (parsed.querySelector("parsererror") || parsed.documentElement.localName !== "svg") return false;
  container.append(documentRef.importNode(parsed.documentElement, true));
  return true;
}