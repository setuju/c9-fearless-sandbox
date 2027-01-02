const sliderStateKey = "__c9SliderState";

function getDocument(root) {
  return root?.ownerDocument ?? (typeof document === "undefined" ? null : document);
}

function queryAll(root, selector) {
  return Array.from(root?.querySelectorAll?.(selector) ?? []);
}

function getSliderRoots(root) {
  const roots = [];
  if (root?.matches?.("[data-slider]")) roots.push(root);
  roots.push(...queryAll(root, "[data-slider]"));
  return [...new Set(roots)];
}

function isReducedMotion() {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function setHidden(element, hidden) {
  if (!element) return;
  element.hidden = hidden;
  element.setAttribute?.("aria-hidden", String(hidden));
}

function createButton(doc, className, attribute, label) {
  const button = doc.createElement("button");
  button.type = "button";
  button.className = className;
  button.setAttribute(attribute, "");
  button.setAttribute("aria-label", label);
  return button;
}

function suppressDots(root) {
  const noDots = root.getAttribute?.("data-slider-no-dots");
  return (noDots !== null && noDots !== undefined)
    || root.getAttribute?.("data-slider-dots") === "none";
}

function ensureControls(state) {
  const { root, doc, items } = state;
  const controlHost = root.matches?.("[data-slider-track]") ? (root.parentNode ?? root) : root;
  const hideDots = suppressDots(root);
  let controls = state.controls ?? root.querySelector?.("[data-slider-controls]");
  if (!controls && items.length > 1 && doc?.createElement) {
    controls = doc.createElement("div");
    controls.className = "slider-controls";
    controls.setAttribute("data-slider-controls", "");
    controlHost.append(controls);
  }

  if (!controls) return;
  state.controls = controls;

  let previous = controls.querySelector?.("[data-slider-prev]");
  let next = controls.querySelector?.("[data-slider-next]");
  let dots = controls.querySelector?.("[data-slider-dots]");
  if (!doc?.createElement) return;

  if (!previous) {
    previous = createButton(doc, "slider-control slider-control-prev", "data-slider-prev", "Previous card");
    previous.textContent = "‹";
    controls.prepend(previous);
  }
  if (!next) {
    next = createButton(doc, "slider-control slider-control-next", "data-slider-next", "Next card");
    next.textContent = "›";
    controls.append(next);
  }
  if (!dots && !hideDots) {
    dots = doc.createElement("div");
    dots.className = "slider-dots";
    dots.setAttribute("data-slider-dots", "");
    dots.setAttribute("role", "tablist");
    dots.setAttribute("aria-label", "Choose card");
    controls.append(dots);
  }
  if (hideDots && dots?.dataset?.sliderGenerated === "true") dots.remove();

  state.previous = previous;
  state.next = next;
  state.dots = hideDots ? null : dots;
}

function bindOnce(element, type, key, handler) {
  if (!element?.addEventListener) return;
  const bound = element[key];
  if (bound) return;
  element[key] = handler;
  element.addEventListener(type, handler);
}

function itemOffset(item, index) {
  return Number.isFinite(item?.offsetLeft) ? item.offsetLeft : index * (item?.offsetWidth || 1);
}

function scrollToItem(state, requestedIndex, focus = false) {
  if (!state.items.length) return;
  const index = Math.max(0, Math.min(requestedIndex, state.items.length - 1));
  const item = state.items[index];
  const behavior = isReducedMotion() ? "auto" : "smooth";
  const trackWidth = Number(state.track.clientWidth) || 0;
  const itemWidth = Number(item.offsetWidth) || 0;
  const left = Math.max(0, itemOffset(item, index) - Math.max(0, (trackWidth - itemWidth) / 2));

  if (typeof state.track.scrollTo === "function") {
    state.track.scrollTo({ left, behavior });
  } else {
    state.track.scrollLeft = left;
  }
  if (focus && typeof item.focus === "function") item.focus({ preventScroll: true });
  setActive(state, index);
}

function closestVisibleIndex(state) {
  if (!state.items.length) return 0;
  const trackRect = state.track.getBoundingClientRect?.();
  if (trackRect && Number.isFinite(trackRect.left) && Number.isFinite(trackRect.width) && trackRect.width > 0) {
    const center = trackRect.left + trackRect.width / 2;
    let bestIndex = 0;
    let bestDistance = Infinity;
    state.items.forEach((item, index) => {
      const rect = item.getBoundingClientRect?.();
      if (!rect || !Number.isFinite(rect.left) || !Number.isFinite(rect.width)) return;
      const distance = Math.abs(rect.left + rect.width / 2 - center);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    return bestIndex;
  }

  const width = Number(state.items[0]?.offsetWidth) || 0;
  if (!width || !Number.isFinite(state.track.scrollLeft)) return state.index;
  return Math.max(0, Math.min(state.items.length - 1, Math.round(state.track.scrollLeft / width)));
}

function setActive(state, index) {
  if (!state.items.length) {
    state.index = 0;
    return;
  }
  state.index = Math.max(0, Math.min(index, state.items.length - 1));
  state.root.dataset.sliderIndex = String(state.index);
  state.items.forEach((item, itemIndex) => {
    const active = itemIndex === state.index;
    item.setAttribute?.("aria-current", String(active));
    item.toggleAttribute?.("data-slider-active", active);
    if (item.tabIndex == null || item.tabIndex < 0) item.tabIndex = 0;
  });

  if (state.previous) {
    state.previous.disabled = state.index === 0;
    state.previous.setAttribute?.("aria-disabled", String(state.previous.disabled));
  }
  if (state.next) {
    state.next.disabled = state.index === state.items.length - 1;
    state.next.setAttribute?.("aria-disabled", String(state.next.disabled));
  }
  queryAll(state.dots, "[data-slider-dot]").forEach((dot, dotIndex) => {
    const active = dotIndex === state.index;
    dot.setAttribute?.("aria-current", String(active));
    dot.setAttribute?.("aria-label", `Go to card ${dotIndex + 1}`);
  });
}

function renderDots(state) {
  if (!state.dots) return;
  const dots = queryAll(state.dots, "[data-slider-dot]");
  for (let index = dots.length; index < state.items.length; index += 1) {
    const dot = createButton(state.doc, "slider-dot", "data-slider-dot", `Go to card ${index + 1}`);
    dot.dataset.sliderGenerated = "true";
    state.dots.append(dot);
  }
  queryAll(state.dots, "[data-slider-dot]").forEach((dot, index) => {
    if (index >= state.items.length && dot.dataset.sliderGenerated === "true") dot.remove();
  });
  queryAll(state.dots, "[data-slider-dot]").forEach((dot) => {
    bindOnce(dot, "click", "__c9SliderDotHandler", () => scrollToItem(state, queryAll(state.dots, "[data-slider-dot]").indexOf(dot), true));
  });
}

function bindState(state) {
  bindOnce(state.previous, "click", "__c9SliderPrevHandler", () => scrollToItem(state, state.index - 1, true));
  bindOnce(state.next, "click", "__c9SliderNextHandler", () => scrollToItem(state, state.index + 1, true));
  bindOnce(state.track, "scrollend", "__c9SliderScrollEndHandler", () => setActive(state, closestVisibleIndex(state)));
  bindOnce(state.track, "scroll", "__c9SliderScrollHandler", () => {
    clearTimeout(state.scrollTimer);
    state.scrollTimer = setTimeout(() => setActive(state, closestVisibleIndex(state)), 80);
  });
  state.items.forEach((item) => {
    bindOnce(item, "keydown", "__c9SliderKeyHandler", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        scrollToItem(state, state.index - 1, true);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        scrollToItem(state, state.index + 1, true);
      } else if (event.key === "Home") {
        event.preventDefault();
        scrollToItem(state, 0, true);
      } else if (event.key === "End") {
        event.preventDefault();
        scrollToItem(state, state.items.length - 1, true);
      }
    });
  });
}

function enhanceSlider(root) {
  const track = root.matches?.("[data-slider-track]")
    ? root
    : root.querySelector?.("[data-slider-track]");
  if (!track) return null;
  const state = root[sliderStateKey] ?? { root, doc: getDocument(root), track, index: 0 };
  state.track = track;
  state.doc = getDocument(root);
  state.items = queryAll(track, "[data-slider-item]");
  ensureControls(state);
  renderDots(state);
  bindState(state);
  root[sliderStateKey] = state;

  const hasNavigation = state.items.length > 1;
  setHidden(state.previous, !hasNavigation);
  setHidden(state.next, !hasNavigation);
  setHidden(state.dots, !hasNavigation);
  setActive(state, Math.min(state.index, Math.max(0, state.items.length - 1)));
  return state;
}

export function enhanceSliders(root) {
  const scope = root ?? (typeof document === "undefined" ? null : document);
  return getSliderRoots(scope).map(enhanceSlider).filter(Boolean);
}