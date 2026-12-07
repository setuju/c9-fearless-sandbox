import assert from "node:assert/strict";
import { test } from "node:test";
import { createReplayPlayback } from "../public/replay-playback.mjs";

class FakeClassList {
  values = new Set();

  add(value) { this.values.add(value); }
  remove(...values) { for (const value of values) this.values.delete(value); }
  contains(value) { return this.values.has(value); }
  toggle(value, force) {
    const enabled = force ?? !this.values.has(value);
    if (enabled) this.values.add(value);
    else this.values.delete(value);
    return enabled;
  }
}

function makeCard(timeSec) {
  return {
    dataset: timeSec === undefined ? {} : { timeSec: String(timeSec) },
    classList: new FakeClassList(),
    scrollCalls: [],
    scrollIntoView(options) { this.scrollCalls.push(options); },
  };
}

function makeScheduler() {
  let nextId = 1;
  const intervals = new Map();
  return {
    intervals,
    setInterval(callback, delay) {
      const id = nextId++;
      intervals.set(id, { callback, delay });
      return id;
    },
    clearInterval(id) { intervals.delete(id); },
    tick() {
      for (const [id, interval] of [...intervals]) {
        if (intervals.has(id)) interval.callback();
      }
    },
  };
}

function makePlayback(times, options = {}) {
  const cards = times.map((timeSec) => makeCard(timeSec));
  const container = { classList: new FakeClassList() };
  const scheduler = makeScheduler();
  const activeChanges = [];
  const playback = createReplayPlayback({
    getCards: () => cards,
    container,
    intervalMs: 2000,
    timers: scheduler,
    onActiveChange: (change) => activeChanges.push(change),
    ...options,
  });
  return { cards, container, scheduler, activeChanges, playback };
}

test("mistakes match exact finite event times and retain multiple details", () => {
  const { cards, activeChanges, playback } = makePlayback([30, 60, undefined, "bad", 30]);
  playback.setMistakes([
    { timeSec: 30, type: "early_death" },
    { timeSec: "30", type: "objective_lost" },
    { timeSec: 60, type: "missed_setup" },
    { timeSec: null, type: "unknown_time" },
    { timeSec: Infinity, type: "invalid_time" },
  ]);

  assert.deepEqual(cards.map((card) => card.classList.contains("is-mistake")), [true, true, false, false, true]);
  playback.stepForward();
  assert.equal(activeChanges.at(-1).index, 1);
  assert.deepEqual(activeChanges.at(-1).mistakes.map(({ type }) => type), ["missed_setup"]);
  playback.stepForward();
  assert.deepEqual(activeChanges.at(-1).mistakes, []);
  playback.stepForward();
  assert.deepEqual(activeChanges.at(-1).mistakes, []);
  playback.stepForward();
  assert.deepEqual(activeChanges.at(-1).mistakes.map(({ type }) => type), ["early_death", "objective_lost"]);
});

test("playback speed changes timer cadence and stops at the last card", () => {
  const { cards, scheduler, playback } = makePlayback([0, 10, 20]);
  playback.playTimeline();
  assert.equal(scheduler.intervals.size, 1);
  assert.equal([...scheduler.intervals.values()][0].delay, 2000);

  playback.setSpeed(2);
  assert.equal([...scheduler.intervals.values()][0].delay, 1000);
  scheduler.tick();
  assert.equal(playback.getState().activeIndex, 1);
  scheduler.tick();
  assert.equal(playback.getState().activeIndex, 2);
  assert.equal(playback.getState().playing, false);
  assert.equal(scheduler.intervals.size, 0);
  assert.deepEqual(cards[2].scrollCalls.at(-1), { behavior: "smooth", block: "nearest", inline: "center" });

  playback.stepForward();
  assert.equal(playback.getState().activeIndex, 2);
  playback.stepBackward();
  assert.equal(playback.getState().activeIndex, 1);
});

test("mistake highlight toggle and replay reset clear old state", () => {
  const { cards, container, scheduler, playback } = makePlayback([15, 30]);
  playback.setMistakes([{ timeSec: 15, type: "early_death" }]);
  playback.setMistakesVisible(true);
  assert.equal(container.classList.contains("show-mistakes"), true);
  assert.equal(playback.getState().mistakesVisible, true);

  playback.playTimeline();
  playback.reset();
  assert.equal(scheduler.intervals.size, 0);
  assert.equal(playback.getState().activeIndex, 0);
  assert.equal(playback.getState().playing, false);
  assert.equal(playback.getState().mistakesVisible, false);
  assert.equal(container.classList.contains("show-mistakes"), false);
  assert.ok(cards.every((card) => !card.classList.contains("is-mistake") && !card.classList.contains("is-active")));
});

test("empty timelines and one-card playback stop without creating a timer", () => {
  const empty = makePlayback([]);
  empty.playback.playTimeline();
  empty.playback.stepForward();
  assert.equal(empty.playback.getState().playing, false);
  assert.equal(empty.scheduler.intervals.size, 0);

  const single = makePlayback([1]);
  single.playback.playTimeline();
  assert.equal(single.scheduler.intervals.size, 0);
  assert.equal(single.playback.getState().playing, false);
});