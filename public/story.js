const guideOutput = document.querySelector("#story-guide-output");
const guideStatus = document.querySelector("#story-guide-status");
const playbackOutput = document.querySelector("#story-playback-source");
const playbackStatus = document.querySelector("#story-playback-status");

function renderSourceLine(line) {
  const lineElement = document.createElement("span");
  lineElement.className = "story-source-line";
  const tokenPattern = /(`[^`]*`|^#{1,6}(?=\s)|^\s*[-*+](?=\s)|\*\*|\|)/g;
  let cursor = 0;

  for (const match of line.matchAll(tokenPattern)) {
    if (match.index > cursor) {
      lineElement.append(document.createTextNode(line.slice(cursor, match.index)));
    }
    const token = document.createElement("span");
    token.className = match[0].startsWith("`") ? "story-code-token" : "story-markdown-token";
    token.textContent = match[0];
    lineElement.append(token);
    cursor = match.index + match[0].length;
  }

  if (cursor < line.length) lineElement.append(document.createTextNode(line.slice(cursor)));
  return lineElement;
}

async function loadRepositoryGuide() {
  try {
    const response = await fetch("/story-guidelines.txt");
    if (!response.ok) throw new Error("The repository guide is unavailable.");
    const source = await response.text();
    guideOutput.replaceChildren();
    const lines = source.split("\n");
    lines.forEach((line, index) => {
      guideOutput.append(renderSourceLine(line));
      if (index < lines.length - 1) guideOutput.append(document.createTextNode("\n"));
    });
    guideStatus.textContent = `Loaded ${lines.length - (lines.at(-1) === "" ? 1 : 0)} source lines from .junie/AGENTS.md`;
  } catch {
    guideOutput.textContent = "The synchronized repository guide could not be loaded. Use the plain-text source link above.";
    guideStatus.textContent = "Guide unavailable";
  }
}

async function loadPlaybackExcerpt() {
  if (!playbackOutput || !playbackStatus) return;
  try {
    const response = await fetch("/replay-playback.mjs");
    if (!response.ok) throw new Error("The playback source is unavailable.");
    const source = await response.text();
    const excerpt = source.match(/  function playTimeline\(\) \{[\s\S]*?\n  \}/)?.[0];
    if (!excerpt) throw new Error("The playback function could not be located.");
    playbackOutput.textContent = excerpt.trim();
    playbackStatus.textContent = "Excerpt loaded from replay-playback.mjs";
  } catch {
    playbackOutput.textContent = "The playback source excerpt could not be loaded. Visit /replay to use the timeline.";
    playbackStatus.textContent = "Source excerpt unavailable";
  }
}

void loadRepositoryGuide();
void loadPlaybackExcerpt();