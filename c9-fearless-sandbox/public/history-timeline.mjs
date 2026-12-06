const MAP_SIZE = 14848;
const MAP_NS = "http://www.w3.org/2000/svg";

function normalizedName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function timestampLabel(event) {
  const parsed = Date.parse(String(event.occurredAt ?? ""));
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toLocaleTimeString("en-GB", {
      timeZone: "UTC",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  }
  if (event.timeSec === null || event.timeSec === undefined || event.timeSec === "") return "time unknown";
  const seconds = Number(event.timeSec);
  if (!Number.isFinite(seconds) || seconds < 0) return "time unknown";
  const wholeSeconds = Math.floor(seconds);
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, "0")}`;
}

function makeElement(document, tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = String(text);
  return element;
}

function itemInitials(name) {
  const words = String(name ?? "Item").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]).join("").toLocaleUpperCase("en-US") || "IT";
}

function findItem(item, itemCatalog, normalizeItemName) {
  const id = item?.id === null || item?.id === undefined ? "" : String(item.id);
  if (id && itemCatalog.has(id)) return { id, details: itemCatalog.get(id) };
  const name = normalizeItemName(item?.name);
  if (!name) return null;
  for (const [catalogId, details] of itemCatalog) {
    if (normalizeItemName(details?.name) === name) return { id: String(catalogId), details };
  }
  return null;
}

function createMinimap(document, position) {
  const minimap = makeElement(document, "div", "event-card-minimap");
  const svg = document.createElementNS(MAP_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${MAP_SIZE} ${MAP_SIZE}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Schematic Summoner's Rift position");

  const background = document.createElementNS(MAP_NS, "rect");
  background.setAttribute("width", String(MAP_SIZE));
  background.setAttribute("height", String(MAP_SIZE));
  background.setAttribute("fill", "#0B1C18");
  svg.append(background);

  const river = document.createElementNS(MAP_NS, "path");
  river.setAttribute("d", `M 0 ${MAP_SIZE * 0.61} Q ${MAP_SIZE * 0.42} ${MAP_SIZE * 0.59} ${MAP_SIZE} ${MAP_SIZE * 0.38}`);
  river.setAttribute("fill", "none");
  river.setAttribute("stroke", "#1c4960");
  river.setAttribute("stroke-width", String(MAP_SIZE * 0.11));
  svg.append(river);

  for (const lanePath of [
    `M 900 13800 L 13800 900`,
    `M 600 14200 L 600 500 L 14200 500`,
    `M 500 14200 L 14200 14200 L 14200 700`,
  ]) {
    const lane = document.createElementNS(MAP_NS, "path");
    lane.setAttribute("d", lanePath);
    lane.setAttribute("fill", "none");
    lane.setAttribute("stroke", "#54725f");
    lane.setAttribute("stroke-width", "280");
    lane.setAttribute("stroke-linecap", "round");
    svg.append(lane);
  }

  for (const [cx, cy, fill] of [[700, 14100, "#2563eb"], [14100, 700, "#dc2626"]]) {
    const base = document.createElementNS(MAP_NS, "circle");
    base.setAttribute("cx", String(cx));
    base.setAttribute("cy", String(cy));
    base.setAttribute("r", "470");
    base.setAttribute("fill", fill);
    svg.append(base);
  }
  for (const [cx, cy, objective] of [[5000, 10000, "baron"], [9800, 5000, "dragon"]]) {
    const marker = document.createElementNS(MAP_NS, "circle");
    marker.setAttribute("class", "event-card-minimap-objective");
    marker.setAttribute("data-objective", objective);
    marker.setAttribute("cx", String(cx));
    marker.setAttribute("cy", String(cy));
    marker.setAttribute("r", "260");
    marker.setAttribute("fill", "#C8AA6E");
    marker.setAttribute("stroke", "#fff");
    marker.setAttribute("stroke-width", "90");
    svg.append(marker);
  }
  minimap.append(svg);

  const x = Math.max(0, Math.min(MAP_SIZE, Number(position.x)));
  const y = Math.max(0, Math.min(MAP_SIZE, Number(position.y)));
  const marker = makeElement(document, "span", "event-card-minimap-marker");
  marker.style.left = `${(x / MAP_SIZE) * 100}%`;
  marker.style.top = `${(1 - y / MAP_SIZE) * 100}%`;
  marker.setAttribute("aria-hidden", "true");
  minimap.append(marker);

  const coordinates = makeElement(
    document,
    "span",
    "event-card-minimap-label",
    `(${Math.round(Number(position.x)).toLocaleString("en-US")}, ${Math.round(Number(position.y)).toLocaleString("en-US")})`,
  );
  minimap.append(coordinates);
  return minimap;
}

function renderStats(document, stats = {}) {
  const values = [
    ["Gold", stats.money],
    ["Net Worth", stats.netWorth],
    ["HP", stats.currentHealth],
  ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)));
  if (!values.length) return null;
  const row = makeElement(document, "div", "event-card-stats");
  for (const [label, rawValue] of values) {
    const pill = makeElement(document, "span", "event-card-stat");
    const statLabel = makeElement(document, "span", "event-card-stat-label", `${label}:`);
    const statValue = makeElement(document, "strong", "event-card-stat-value", Number(rawValue).toLocaleString("en-US"));
    pill.append(statLabel, statValue);
    row.append(pill);
  }
  return row;
}

function renderItems(document, inventory, itemCatalog, callbacks) {
  if (!Array.isArray(inventory)) return null;
  const section = makeElement(document, "section", "event-card-items");
  section.setAttribute("aria-label", "Recorded inventory");
  if (inventory.length === 0) {
    section.append(makeElement(document, "span", "event-card-items-empty", "No items recorded"));
    return section;
  }

  section.append(makeElement(document, "span", "event-card-items-count", `${inventory.length} items recorded`));
  const grid = makeElement(document, "div", "event-card-items-grid");
  for (const item of inventory) {
    const name = String(item?.name ?? "Item name unavailable");
    const entry = findItem(item, itemCatalog, callbacks.normalizeItemName ?? normalizedName);
    const button = makeElement(document, "button", "event-card-item");
    button.type = "button";
    button.title = entry?.details?.name ?? name;
    button.setAttribute("aria-label", entry?.details?.name ?? name);
    button.disabled = !entry;
    if (entry?.id) button.dataset.itemId = entry.id;

    if (entry?.details?.iconUrl) {
      const image = makeElement(document, "img");
      image.src = entry.details.iconUrl;
      image.alt = entry.details.name ?? name;
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.replaceWith(makeElement(document, "span", "event-card-item-placeholder", itemInitials(name)));
      }, { once: true });
      button.append(image);
    } else {
      button.append(makeElement(document, "span", "event-card-item-placeholder", itemInitials(name)));
    }
    if (Number(item?.quantity) > 1) {
      button.append(makeElement(document, "span", "event-card-item-qty", `×${Number(item.quantity)}`));
    }
    if (entry && callbacks.openItemDetails) {
      button.addEventListener("click", () => callbacks.openItemDetails(entry.id, null, { source: "history" }, button));
    }
    grid.append(button);
  }
  section.append(grid);
  return section;
}

export function renderEventCard(event, options = {}) {
  const document = options.document ?? globalThis.document;
  const card = makeElement(document, "article", "event-card");
  card.setAttribute("data-kind", String(event.kind ?? "result"));
  card.setAttribute("aria-label", `Timeline event ${event.sequenceNumber ?? ""}: ${event.label ?? "Event observed"}`);
  const championKey = String(event.championKey ?? "").replace(/[^a-zA-Z0-9]/g, "");
  if (championKey) {
    card.style.backgroundImage = `url("https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championKey}_0.jpg")`;
  } else {
    card.style.backgroundImage = "none";
    card.style.backgroundColor = "var(--panel)";
  }

  const heading = makeElement(document, "header", "event-card-header");
  const sequenceText = `#${event.sequenceNumber ?? "—"}${event.draftSlot ? ` · draft ${event.draftSlot}` : ""}`;
  heading.append(makeElement(document, "span", "event-card-seq", sequenceText));
  if (event.side) {
    const side = String(event.side).toLocaleLowerCase("en-US");
    const badge = makeElement(document, "span", "event-card-side", side.toLocaleUpperCase("en-US"));
    badge.setAttribute("data-side", side);
    heading.append(badge);
  }
  const time = makeElement(document, "time", "event-card-time", timestampLabel(event));
  const parsedDate = Date.parse(String(event.occurredAt ?? ""));
  if (Number.isFinite(parsedDate)) time.setAttribute("datetime", new Date(parsedDate).toISOString());
  heading.append(time);
  card.append(heading);

  card.append(makeElement(document, "h3", "event-card-title", event.label ?? "Event observed"));
  const body = makeElement(document, "div", "event-card-body");
  const championName = event.character ?? (event.kind === "draft" ? event.target : null);
  if (championName) {
    const championButton = makeElement(document, "button", "event-card-champion-button");
    championButton.type = "button";
    championButton.setAttribute("aria-label", `Open champion details for ${championName}`);
    const icon = options.renderChampionIcon
      ? options.renderChampionIcon(championName, "event-card-champion-icon")
      : makeElement(document, "span", "event-card-champion-icon champion-icon-placeholder", String(championName).charAt(0));
    championButton.append(icon);
    if (options.openChampionDetails) {
      championButton.addEventListener("click", () => options.openChampionDetails(championName, championButton));
    }
    body.append(championButton);
  }
  const stats = renderStats(document, event.stats);
  if (stats) body.append(stats);
  const items = renderItems(document, event.stats?.inventory, options.itemCatalog ?? new Map(), options);
  if (items) body.append(items);
  const rawX = event.position?.x;
  const rawY = event.position?.y;
  const x = Number(rawX);
  const y = Number(rawY);
  if (rawX !== null && rawX !== undefined && rawX !== ""
    && rawY !== null && rawY !== undefined && rawY !== ""
    && Number.isFinite(x) && Number.isFinite(y)) {
    body.append(createMinimap(document, { x, y }));
  }
  card.append(body);

  const cue = String(event.coachCue ?? "").trim() || "Event observed";
  card.append(makeElement(document, "p", "event-card-cue", cue));
  return card;
}