const MAP_SIZE = 14848;
const MAP_NS = "http://www.w3.org/2000/svg";

function normalizedName(name) {
  return String(name ?? "").toLocaleLowerCase("en-US").replace(/[^a-z0-9]/g, "");
}

function provenanceToken(value, fallback = "unknown") {
  return String(value ?? fallback).toLocaleLowerCase("en-US")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || fallback;
}

export function buildEventProvenanceId(event = {}) {
  const hasGameTime = event.timeSec !== null && event.timeSec !== undefined && String(event.timeSec).trim() !== "";
  const gameTime = hasGameTime ? Number(event.timeSec) : Number.NaN;
  const occurredAt = Date.parse(String(event.occurredAt ?? ""));
  const timestamp = Number.isFinite(gameTime) && gameTime >= 0
    ? String(Math.round(gameTime * 1000))
    : Number.isFinite(occurredAt) ? String(occurredAt) : "unknown";
  const eventType = provenanceToken(event.type ?? event.kind, "event");
  const sourceIndex = event.eventIndex !== null && event.eventIndex !== undefined
    ? `i${provenanceToken(event.eventIndex)}`
    : `s${provenanceToken(event.sequenceNumber, "0")}`;
  return `EV-${timestamp}-${eventType}-${sourceIndex}`;
}

export function resolveEventProvenanceId(provenance, events) {
  if (provenance?.kind !== "event" || !Array.isArray(events)) return null;
  const hasEventIndex = provenance.eventIndex !== null && provenance.eventIndex !== undefined;
  if (!hasEventIndex && (provenance.sequenceNumber === null || provenance.sequenceNumber === undefined
    || !provenance.eventType)) return null;
  const matches = events.filter((event) => {
    if (hasEventIndex && String(event.eventIndex) !== String(provenance.eventIndex)) return false;
    if (provenance.sequenceNumber !== null && provenance.sequenceNumber !== undefined
      && String(event.sequenceNumber) !== String(provenance.sequenceNumber)) return false;
    if (provenance.eventType && String(event.type) !== String(provenance.eventType)) return false;
    if (provenance.timeSec !== null && provenance.timeSec !== undefined
      && Math.round(Number(event.timeSec) * 1000) !== Math.round(Number(provenance.timeSec) * 1000)) return false;
    return true;
  });
  return matches.length === 1 ? buildEventProvenanceId(matches[0]) : null;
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

export function itemInitials(name) {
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
  background.setAttribute("fill", "#10241d");
  svg.append(background);

  for (const points of ["0,0 6200,0 2400,3800 0,6200", "14848,14848 8648,14848 12448,11048 14848,8648"]) {
    const jungle = document.createElementNS(MAP_NS, "polygon");
    jungle.setAttribute("points", points);
    jungle.setAttribute("fill", "#163228");
    svg.append(jungle);
  }

  for (const [x1, y1, x2, y2, stroke, width, opacity] of [
    [1500, 13348, 13348, 1500, "#1d6fa5", 1150, "0.72"],
    [1500, 13348, 13348, 1500, "#38bdf8", 260, "0.35"],
    [1500, 13348, 13348, 1500, "#4a4335", 760, "0.55"],
  ]) {
    const river = document.createElementNS(MAP_NS, "line");
    river.setAttribute("x1", String(x1));
    river.setAttribute("y1", String(y1));
    river.setAttribute("x2", String(x2));
    river.setAttribute("y2", String(y2));
    river.setAttribute("stroke", stroke);
    river.setAttribute("stroke-width", String(width));
    river.setAttribute("opacity", opacity);
    svg.append(river);
  }

  for (const path of [
    "M 1100 13700 L 1100 1100 L 13700 1100",
    "M 1100 13700 L 13700 13700 L 13700 1100",
  ]) {
    const lane = document.createElementNS(MAP_NS, "path");
    lane.setAttribute("d", path);
    lane.setAttribute("fill", "none");
    lane.setAttribute("stroke", "#3b362b");
    lane.setAttribute("stroke-width", "950");
    lane.setAttribute("stroke-linejoin", "round");
    svg.append(lane);
  }

  for (const [cx, cy, fill, stroke] of [[1450, 13398, "#0284c7", "#7dd3fc"], [13398, 1450, "#dc2626", "#fca5a5"]]) {
    const base = document.createElementNS(MAP_NS, "circle");
    base.setAttribute("cx", String(cx));
    base.setAttribute("cy", String(cy));
    base.setAttribute("r", "720");
    base.setAttribute("fill", fill);
    base.setAttribute("fill-opacity", "0.45");
    base.setAttribute("stroke", stroke);
    base.setAttribute("stroke-width", "180");
    svg.append(base);
  }
  for (const [cx, cy, objective, fill] of [[5000, 10400, "baron", "#a855f7"], [9850, 4450, "dragon", "#f59e0b"]]) {
    const marker = document.createElementNS(MAP_NS, "circle");
    marker.setAttribute("class", "event-card-minimap-objective");
    marker.setAttribute("data-objective", objective);
    marker.setAttribute("cx", String(cx));
    marker.setAttribute("cy", String(cy));
    marker.setAttribute("r", "320");
    marker.setAttribute("fill", fill);
    marker.setAttribute("opacity", "0.8");
    svg.append(marker);
  }
  minimap.append(svg);

  const x = Math.max(0, Math.min(MAP_SIZE, Number(position.x)));
  const y = Math.max(0, Math.min(MAP_SIZE, Number(position.y)));
  const marker = makeElement(document, "span", "event-card-minimap-marker");
  marker.style.left = `${(x / MAP_SIZE) * 100}%`;
  marker.style.top = `${(1 - y / MAP_SIZE) * 100}%`;
  marker.setAttribute("aria-hidden", "true");
  marker.append(makeElement(document, "span", "event-card-minimap-marker-core"));
  minimap.append(marker);
  return minimap;
}

function renderGoldStats(document, stats = {}) {
  const values = [
    ["Gold", stats.money],
    ["Total Earned", stats.totalMoneyEarned],
  ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)));
  if (!values.length) return null;
  const row = makeElement(document, "section", "event-card-stats event-card-gold-box");
  row.setAttribute("aria-label", "Player gold telemetry");
  for (const [label, rawValue] of values) {
    const stat = makeElement(document, "div", "event-card-gold-row");
    const statLabel = makeElement(document, "span", "event-card-stat-label", label);
    const statValue = makeElement(document, "strong", `event-card-stat-value is-${normalizedName(label)}`, Number(rawValue).toLocaleString("en-US"));
    stat.append(statLabel, statValue);
    row.append(stat);
  }
  return row;
}

function renderVitals(document, stats = {}) {
  const values = [
    ["HP", stats.currentHealth],
    ["Net Worth", stats.netWorth],
  ].filter(([, value]) => value !== null && value !== undefined && Number.isFinite(Number(value)));
  if (!values.length) return null;
  const row = makeElement(document, "div", "event-card-vitals");
  for (const [label, rawValue] of values) {
    const stat = makeElement(document, "div", "event-card-vital");
    stat.append(
      makeElement(document, "span", "event-card-vital-label", label),
      makeElement(document, "strong", "event-card-vital-value", Number(rawValue).toLocaleString("en-US")),
    );
    row.append(stat);
  }
  return row;
}

function renderPlayerCard(document, event) {
  const hasPlayerData = event.player || event.character || event.stats?.alive !== undefined
    || (event.stats?.currentHealth !== null && event.stats?.currentHealth !== undefined)
    || (event.stats?.netWorth !== null && event.stats?.netWorth !== undefined)
    || event.playerContext === "unavailable";
  if (!hasPlayerData) return null;
  const panel = makeElement(document, "section", "event-card-player-card");
  panel.setAttribute("aria-label", "Player status telemetry");
  const heading = makeElement(document, "div", "event-card-player-heading");
  const playerName = makeElement(document, "span", "event-card-player-name", event.player || "Player data unavailable (context missing)");
  const championName = event.character ? makeElement(document, "span", "event-card-player-champion", event.character) : null;
  const identity = makeElement(document, "div", "event-card-player-identity");
  identity.append(playerName);
  if (championName) {
    identity.append(makeElement(document, "span", "event-card-player-divider", "·"), championName);
  }
  heading.append(identity);
  if (event.playerContext === "inferred") {
    heading.append(makeElement(document, "span", "event-card-player-context", "Inferred from prior kill"));
  }
  if (typeof event.stats?.alive === "boolean") {
    heading.append(makeElement(document, "span", `event-card-alive ${event.stats.alive ? "is-alive" : "is-dead"}`, event.stats.alive ? "ALIVE" : "DEAD"));
  }
  panel.append(heading);
  const vitals = renderVitals(document, event.stats);
  if (vitals) panel.append(vitals);
  return panel;
}

function renderPositionCard(document, position, loadoutValue) {
  const panel = makeElement(document, "section", "event-card-position-card");
  panel.setAttribute("aria-label", "Player map position");
  panel.append(createMinimap(document, position));
  const details = makeElement(document, "div", "event-card-position-details");
  details.append(
    makeElement(document, "span", "event-card-position-heading", "Position Telemetry"),
    makeElement(
      document,
      "strong",
      "event-card-coordinates",
      `(${Math.round(Number(position.x)).toLocaleString("en-US")}, ${Math.round(Number(position.y)).toLocaleString("en-US")})`,
    ),
  );
  if (loadoutValue !== null && loadoutValue !== undefined && Number.isFinite(Number(loadoutValue))) {
    const loadout = makeElement(document, "p", "event-card-loadout");
    loadout.append(
      makeElement(document, "span", "event-card-stat-label", "Loadout"),
      makeElement(document, "strong", "event-card-stat-value", `${Number(loadoutValue).toLocaleString("en-US")}g`),
    );
    details.append(loadout);
  }
  panel.append(details);
  return panel;
}

function renderItems(document, inventory, itemCatalog, callbacks) {
  if (!Array.isArray(inventory)) return null;
  const section = makeElement(document, "section", `event-card-items${inventory.length > 18 ? " is-dense" : ""}`);
  section.setAttribute("aria-label", "Recorded inventory");
  if (inventory.length === 0) {
    section.append(makeElement(document, "span", "event-card-items-empty", "No items recorded"));
    return section;
  }

  const knownQuantities = inventory.map((item) => item?.quantity);
  const hasCompleteQuantities = knownQuantities.every((quantity) => quantity !== null && quantity !== undefined && Number.isFinite(Number(quantity)));
  const summary = hasCompleteQuantities
    ? `${inventory.length} Slots · ${knownQuantities.reduce((total, quantity) => total + Number(quantity), 0).toLocaleString("en-US")} Total Qty`
    : `${inventory.length} items recorded`;
  section.append(makeElement(document, "span", "event-card-items-count", "Inventory & equipped items"));
  section.append(makeElement(document, "span", "event-card-items-summary", summary));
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
    button.append(makeElement(document, "span", "event-card-item-name", entry?.details?.name ?? name));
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
  const provenanceId = buildEventProvenanceId(event);
  card.setAttribute("data-provenance-id", provenanceId);
  card.setAttribute("data-kind", String(event.kind ?? "result"));
  card.setAttribute("aria-label", `Timeline event ${event.sequenceNumber ?? ""}: ${event.label ?? "Event observed"}`);
  const championKey = String(event.championKey ?? "").replace(/[^a-zA-Z0-9]/g, "");
  card.style.backgroundImage = "none";
  card.style.backgroundColor = "var(--panel)";
  if (championKey) {
    const splash = makeElement(document, "img", "event-card-splash");
    splash.addEventListener("error", () => card.classList.add("is-splash-missing"), { once: true });
    splash.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championKey}_0.jpg`;
    splash.alt = "";
    splash.loading = "lazy";
    splash.setAttribute("aria-hidden", "true");
    card.append(splash);
  }

  const content = makeElement(document, "div", "event-card-content");
  const top = makeElement(document, "div", "event-card-top");
  const headingGroup = makeElement(document, "div", "event-card-heading-group");
  const heading = makeElement(document, "header", "event-card-header");
  const sequenceText = `#${event.sequenceNumber ?? "—"}${event.draftSlot ? ` · draft ${event.draftSlot}` : ""}`;
  heading.append(makeElement(document, "span", "event-card-seq", sequenceText));
  const provenanceBadge = makeElement(document, "span", "event-card-provenance", provenanceId);
  provenanceBadge.title = "Forensic trace · provenance identifier for this source event";
  provenanceBadge.setAttribute("aria-label", `Provenance ID ${provenanceId}`);
  heading.append(provenanceBadge);
  if (event.side) {
    const side = String(event.side).toLocaleLowerCase("en-US");
    const badge = makeElement(document, "span", "event-card-side", side.toLocaleUpperCase("en-US"));
    badge.setAttribute("data-side", side);
    badge.dataset.side = side;
    heading.append(badge);
  }
  const role = event.role ?? event.targetRole;
  if (role) {
    const roleBadge = makeElement(document, "span", "event-card-role", String(role).toLocaleUpperCase("en-US"));
    roleBadge.dataset.role = normalizedName(role);
    heading.append(roleBadge);
  }
  const parsedDate = Date.parse(String(event.occurredAt ?? ""));
  const timeLabel = options.formatTime
    ? options.formatTime(event.timeSec)
    : Number.isFinite(parsedDate) ? String(event.occurredAt) : timestampLabel(event);
  const time = makeElement(document, "time", "event-card-time", timeLabel);
  if (Number.isFinite(parsedDate)) {
    time.setAttribute("datetime", new Date(parsedDate).toISOString());
    if (options.formatTime) time.title = `Recorded ${event.occurredAt}`;
  }
  heading.append(time);
  const championName = event.character ?? (event.kind === "draft" ? event.target : null);
  headingGroup.append(heading, makeElement(document, "h3", "event-card-title", event.label ?? "Event observed"));
  top.append(headingGroup);
  const gold = renderGoldStats(document, event.stats);
  if (gold) top.append(gold);
  content.append(top, makeElement(document, "div", "event-card-divider"));

  const items = renderItems(document, event.stats?.inventory, options.itemCatalog ?? new Map(), options);
  const body = makeElement(document, "div", `event-card-body${items ? " has-inventory" : ""}`);
  const leftColumn = makeElement(document, "div", "event-card-player-column");
  const playerPanel = renderPlayerCard(document, { ...event, character: championName });
  if (playerPanel && championName) {
    const iconButton = makeElement(document, "button", "event-card-champion-button");
    iconButton.type = "button";
    iconButton.setAttribute("aria-label", `Open champion details for ${championName}`);
    const icon = options.renderChampionIcon
      ? options.renderChampionIcon(championName, "event-card-champion-icon")
      : makeElement(document, "span", "event-card-champion-icon champion-icon-placeholder", String(championName).charAt(0));
    iconButton.append(icon);
    if (options.openChampionDetails) {
      iconButton.addEventListener("click", () => options.openChampionDetails(championName, iconButton));
    }
    const identity = findByClassForRenderer(playerPanel, "event-card-player-identity");
    if (identity) identity.append(iconButton);
  }
  if (playerPanel) leftColumn.append(playerPanel);
  const rawX = event.position?.x;
  const rawY = event.position?.y;
  const x = Number(rawX);
  const y = Number(rawY);
  if (rawX !== null && rawX !== undefined && rawX !== ""
    && rawY !== null && rawY !== undefined && rawY !== ""
    && Number.isFinite(x) && Number.isFinite(y)) {
    leftColumn.append(renderPositionCard(document, { x, y }, event.stats?.loadoutValue));
  }
  body.append(leftColumn);
  if (items) body.append(items);
  content.append(body);

  const cue = String(event.coachCue ?? "").trim() || "Event observed";
  content.append(makeElement(document, "p", "event-card-cue", cue));
  card.append(content);
  return card;
}

function findByClassForRenderer(root, className) {
  if (root.className?.split(/\s+/).includes(className)) return root;
  for (const child of root.children ?? []) {
    const found = findByClassForRenderer(child, className);
    if (found) return found;
  }
  return null;
}