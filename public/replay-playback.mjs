function timeKey(value) {
  if (value === null || value === undefined || value === "") return null;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds >= 0 ? String(seconds) : null;
}

export function createReplayPlayback({
  getCards,
  container,
  onActiveChange = () => {},
  onStateChange = () => {},
  intervalMs = 2000,
  timers = globalThis,
}) {
  let activeIndex = 0;
  let speed = 1;
  let timer = null;
  let mistakesVisible = false;
  let matchedMistakeCount = 0;
  let mistakesByTime = new Map();

  function cards() {
    return Array.from(getCards?.() ?? []);
  }

  function mistakesForCard(card) {
    const key = timeKey(card?.dataset?.timeSec);
    return key === null ? [] : mistakesByTime.get(key) ?? [];
  }

  function getState() {
    return {
      activeIndex,
      count: cards().length,
      playing: timer !== null,
      speed,
      mistakesVisible,
      matchedMistakeCount,
    };
  }

  function notifyState() {
    onStateChange(getState());
  }

  function stopTimer() {
    if (timer === null) return false;
    timers.clearInterval(timer);
    timer = null;
    return true;
  }

  function activate(index, shouldScroll = true, scrollBehavior = "smooth") {
    const timelineCards = cards();
    if (!timelineCards.length) {
      activeIndex = 0;
      onActiveChange({ index: 0, card: null, mistakes: [] });
      notifyState();
      return false;
    }

    activeIndex = Math.max(0, Math.min(index, timelineCards.length - 1));
    const card = timelineCards[activeIndex];
    for (const [cardIndex, candidate] of timelineCards.entries()) {
      candidate.classList?.toggle("is-active", cardIndex === activeIndex);
      candidate.classList?.toggle("is-mistake-active", cardIndex === activeIndex && mistakesForCard(candidate).length > 0);
    }
    if (shouldScroll) card.scrollIntoView?.({ behavior: scrollBehavior, block: "nearest", inline: "center" });
    onActiveChange({ index: activeIndex, card, mistakes: mistakesForCard(card) });
    notifyState();
    return true;
  }

  function advance() {
    const timelineCards = cards();
    if (!timelineCards.length || activeIndex >= timelineCards.length - 1) {
      stopTimer();
      notifyState();
      return false;
    }
    activate(activeIndex + 1);
    if (activeIndex >= timelineCards.length - 1) {
      stopTimer();
      notifyState();
    }
    return true;
  }

  function playTimeline() {
    const timelineCards = cards();
    if (timer !== null || timelineCards.length < 2 || activeIndex >= timelineCards.length - 1) {
      notifyState();
      return false;
    }
    activate(activeIndex, true);
    timer = timers.setInterval(advance, intervalMs / speed);
    notifyState();
    return true;
  }

  function pauseTimeline() {
    const wasPlaying = stopTimer();
    notifyState();
    return wasPlaying;
  }

  function stepForward() {
    pauseTimeline();
    const timelineCards = cards();
    if (!timelineCards.length || activeIndex >= timelineCards.length - 1) return false;
    return activate(activeIndex + 1);
  }

  function stepBackward() {
    pauseTimeline();
    if (!cards().length || activeIndex <= 0) return false;
    return activate(activeIndex - 1);
  }

  function seekTo(index) {
    pauseTimeline();
    const target = Number(index);
    if (!cards().length || !Number.isFinite(target)) return false;
    return activate(Math.round(target), true, "instant");
  }

  function setSpeed(value) {
    speed = Number(value) === 2 ? 2 : 1;
    if (timer !== null) {
      stopTimer();
      timer = timers.setInterval(advance, intervalMs / speed);
    }
    notifyState();
    return speed;
  }

  function setMistakes(mistakes) {
    pauseTimeline();
    const timelineCards = cards();
    const eventTimes = new Set(timelineCards.map((card) => timeKey(card?.dataset?.timeSec)).filter((key) => key !== null));
    mistakesByTime = new Map();
    matchedMistakeCount = 0;
    for (const mistake of Array.isArray(mistakes) ? mistakes : []) {
      const key = timeKey(mistake?.timeSec);
      if (key === null || !eventTimes.has(key)) continue;
      const matched = mistakesByTime.get(key) ?? [];
      matched.push(mistake);
      mistakesByTime.set(key, matched);
      matchedMistakeCount += 1;
    }
    for (const card of timelineCards) {
      card.classList?.toggle("is-mistake", mistakesForCard(card).length > 0);
    }
    activate(activeIndex, false);
    return matchedMistakeCount;
  }

  function setMistakesVisible(visible) {
    mistakesVisible = Boolean(visible);
    container?.classList?.toggle("show-mistakes", mistakesVisible);
    notifyState();
    return mistakesVisible;
  }

  function reset() {
    pauseTimeline();
    activeIndex = 0;
    mistakesByTime = new Map();
    matchedMistakeCount = 0;
    mistakesVisible = false;
    container?.classList?.remove("show-mistakes");
    for (const card of cards()) {
      card.classList?.remove("is-active", "is-mistake", "is-mistake-active");
    }
    onActiveChange({ index: 0, card: cards()[0] ?? null, mistakes: [] });
    notifyState();
  }

  return Object.freeze({
    getState,
    playTimeline,
    pauseTimeline,
    stepForward,
    stepBackward,
    seekTo,
    setSpeed,
    setMistakes,
    setMistakesVisible,
    reset,
  });
}