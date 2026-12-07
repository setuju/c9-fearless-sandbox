const guideOutput = document.querySelector("#story-guide-output");
const guideStatus = document.querySelector("#story-guide-status");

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

void loadRepositoryGuide();