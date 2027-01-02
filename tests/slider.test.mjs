import assert from "node:assert/strict";
import { test } from "node:test";
import { enhanceSliders } from "../public/slider.js";

class FakeElement {
  constructor(tagName = "div", attributes = {}) {
    this.tagName = tagName.toUpperCase();
    this.attributes = new Map(Object.entries(attributes));
    this.children = [];
    this.parentNode = null;
    this.dataset = {};
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.tabIndex = -1;
    this.offsetLeft = 0;
    this.offsetWidth = 100;
    this.clientWidth = 100;
    this.scrollLeft = 0;
    this.className = "";
    for (const [name, value] of Object.entries(attributes)) {
      if (name.startsWith("data-")) this.dataset[name.slice(5).replaceAll(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = value;
    }
  }

  append(...children) {
    for (const child of children) {
      child.parentNode = this;
      this.children.push(child);
    }
  }

  prepend(child) {
    child.parentNode = this;
    this.children.unshift(child);
  }

  remove() {
    this.parentNode?.children.splice(this.parentNode.children.indexOf(this), 1);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name.startsWith("data-")) this.dataset[name.slice(5).replaceAll(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value);
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  toggleAttribute(name, force) {
    if (force) this.setAttribute(name, "");
    else this.attributes.delete(name);
  }

  matches(selector) {
    return selector === "[data-slider]" && this.attributes.has("data-slider");
  }

  querySelectorAll(selector) {
    const matches = [];
    const visit = (element) => {
      for (const child of element.children) {
        if (selector === "[data-slider]" && child.attributes.has("data-slider")) matches.push(child);
        if (selector === "[data-slider-track]" && child.attributes.has("data-slider-track")) matches.push(child);
        if (selector === "[data-slider-item]" && child.attributes.has("data-slider-item")) matches.push(child);
        if (selector === "[data-slider-controls]" && child.attributes.has("data-slider-controls")) matches.push(child);
        if (selector === "[data-slider-prev]" && child.attributes.has("data-slider-prev")) matches.push(child);
        if (selector === "[data-slider-next]" && child.attributes.has("data-slider-next")) matches.push(child);
        if (selector === "[data-slider-dots]" && child.attributes.has("data-slider-dots")) matches.push(child);
        if (selector === "[data-slider-dot]" && child.attributes.has("data-slider-dot")) matches.push(child);
        visit(child);
      }
    };
    visit(this);
    return matches;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  addEventListener(type, listener) {
    this.listeners.set(type, listener);
  }

  dispatchEvent(event) {
    this.listeners.get(event.type)?.(event);
  }

  scrollTo({ left }) {
    this.scrollLeft = left;
  }

  focus() {
    this.focused = true;
  }
}

class FakeDocument {
  createElement(tagName) {
    return new FakeElement(tagName);
  }
}

function sliderWith(count) {
  const root = new FakeElement("section", { "data-slider": "" });
  root.ownerDocument = new FakeDocument();
  const track = new FakeElement("div", { "data-slider-track": "" });
  root.append(track);
  for (let index = 0; index < count; index += 1) {
    const item = new FakeElement("article", { "data-slider-item": "" });
    item.offsetLeft = index * 120;
    track.append(item);
  }
  return { root, track };
}

test("enhanceSliders creates accessible navigation and moves between cards", () => {
  const { root, track } = sliderWith(3);
  const [state] = enhanceSliders(root);
  const previous = root.querySelector("[data-slider-prev]");
  const next = root.querySelector("[data-slider-next]");
  const dots = root.querySelectorAll("[data-slider-dot]");

  assert.equal(state.items.length, 3);
  assert.equal(next.disabled, false);
  assert.equal(previous.disabled, true);
  assert.equal(dots.length, 3);
  assert.equal(dots[0].getAttribute("aria-current"), "true");

  next.dispatchEvent({ type: "click" });
  assert.equal(root.dataset.sliderIndex, "1");
  assert.equal(track.scrollLeft, 120);
  assert.equal(dots[1].getAttribute("aria-current"), "true");
  assert.equal(previous.disabled, false);
});

test("enhanceSliders is idempotent and supports keyboard navigation", () => {
  const { root } = sliderWith(2);
  root.setAttribute("data-slider-no-dots", "");
  const [first] = enhanceSliders(root);
  const [second] = enhanceSliders(root);
  const next = root.querySelector("[data-slider-next]");

  assert.equal(first, second);
  assert.equal(root.querySelectorAll("[data-slider-next]").length, 1);
  assert.ok(root.querySelector("[data-slider-prev]"));
  assert.equal(root.querySelector("[data-slider-dots]"), null);
  first.items[0].dispatchEvent({ type: "keydown", key: "ArrowRight", preventDefault() {} });
  assert.equal(root.dataset.sliderIndex, "1");
  next.dispatchEvent({ type: "click" });
  assert.equal(root.dataset.sliderIndex, "1");
});

test("enhanceSliders keeps empty and single-card strips readable without controls", () => {
  for (const count of [0, 1]) {
    const { root } = sliderWith(count);
    const [state] = enhanceSliders(root);
    assert.equal(state.items.length, count);
    assert.equal(root.querySelector("[data-slider-controls]"), null);
    if (count === 1) assert.equal(state.items[0].getAttribute("aria-current"), "true");
  }
});