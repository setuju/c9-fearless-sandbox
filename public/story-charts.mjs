import {
  appendReplayChart,
  buildGoldDeltaPoints,
  buildObjectiveTradeData,
  renderGoldDeltaSvg,
  renderObjectiveTradeSvg,
} from "./replay-charts.mjs";

export async function renderStoryCharts({
  fetchImpl = globalThis.fetch,
  documentRef = globalThis.document,
  appendChart = appendReplayChart,
} = {}) {
  const status = documentRef?.querySelector("#story-chart-status");
  const goldChart = documentRef?.querySelector("#story-gold-chart");
  const goldEmpty = documentRef?.querySelector("#story-gold-empty");
  const objectiveChart = documentRef?.querySelector("#story-objective-chart");
  const objectiveEmpty = documentRef?.querySelector("#story-objective-empty");
  if (!status || !goldChart || !goldEmpty || !objectiveChart || !objectiveEmpty) return false;

  try {
    const response = await fetchImpl("/sample-replay.json");
    if (!response.ok) throw new Error("Synthetic sample data is unavailable.");
    const payload = await response.json();
    if (!payload?.game || !Array.isArray(payload.timeline) || !Array.isArray(payload.goldSnapshots)) {
      throw new Error("Synthetic sample data has an invalid format.");
    }

    const goldPoints = buildGoldDeltaPoints(payload.goldSnapshots, payload.timeline);
    const objectiveData = buildObjectiveTradeData(payload.timeline);
    const goldRendered = appendChart(goldChart, renderGoldDeltaSvg(goldPoints, payload.timeline), documentRef);
    const objectivesRendered = appendChart(objectiveChart, renderObjectiveTradeSvg(objectiveData), documentRef);
    goldEmpty.hidden = goldRendered;
    goldEmpty.textContent = goldRendered ? "" : "Insufficient sample snapshots for the gold chart.";
    objectiveEmpty.hidden = objectivesRendered;
    objectiveEmpty.textContent = objectivesRendered ? "" : "No side-attributed objective events in this sample.";
    status.textContent = "Synthetic sample loaded · not measured match data";
    return true;
  } catch {
    goldChart.replaceChildren();
    objectiveChart.replaceChildren();
    goldEmpty.hidden = false;
    goldEmpty.textContent = "The synthetic sample chart could not be loaded.";
    objectiveEmpty.hidden = false;
    objectiveEmpty.textContent = "The synthetic sample chart could not be loaded.";
    status.textContent = "Sample unavailable";
    return false;
  }
}

if (globalThis.document?.querySelector("#story-chart-status")) void renderStoryCharts();