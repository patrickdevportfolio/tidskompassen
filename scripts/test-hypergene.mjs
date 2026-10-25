import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const source = fs.readFileSync("public/hypergene-helper.js", "utf8");
const clipboardModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/hypergene-clipboard.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: clipboardModule.exports });
const { hypergeneClipboardText } = clipboardModule.exports;
const bookmarkletModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/hypergene-bookmarklet.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: bookmarkletModule.exports });
const { hypergeneBookmarkletUrl, HYPERGENE_HELPER_VERSION } = bookmarkletModule.exports;

// A small grid fixture reproduces the photographed row/column attributes and
// Enter -> editor -> Enter -> next-row behavior without requiring Hypergene access.
class Element {
  constructor(doc, tag = "div", attrs = {}) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.attrs = attrs;
    this.children = [];
    this.parentElement = null;
    this.isConnected = true;
    this.style = {};
    this.nodeType = 1;
    this.listeners = {};
    this._text = "";
    this.classList = { contains: (name) => (this.attrs.class || "").split(" ").includes(name) };
  }
  setAttribute(key, value) { this.attrs[key] = value; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  removeEventListener(name) { delete this.listeners[name]; }
  getAttribute(key) { return this.attrs[key] ?? null; }
  append(...children) { for (const child of children) { if (child.parentElement) child.parentElement.children = child.parentElement.children.filter((item) => item !== child); child.parentElement = this; this.children.push(child); } }
  remove() { this.isConnected = false; if (this.parentElement) this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
  contains(element) { return element === this || this.children.some((child) => child.contains(element)); }
  matches(selector) {
    if (selector.includes(",")) return selector.split(",").some((part) => this.matches(part.trim()));
    if (selector.startsWith("input")) return this.tagName === "INPUT";
    if (selector === "iframe") return this.tagName === "IFRAME";
    const className = selector.match(/^\.([\w-]+)/)?.[1];
    const role = selector.match(/\[role="(.*?)"\]/)?.[1];
    return Boolean(className || role) && (!className || this.classList.contains(className)) && (!role || this.attrs.role === role);
  }
  querySelectorAll(selector) { return this.children.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]); }
  closest(selector) { return this.matches(selector) ? this : this.parentElement?.closest(selector) || null; }
  get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); }
  set textContent(value) { this._text = value; this.children = []; }
  getClientRects() { return this.isConnected && !this.hidden ? [{}] : []; }
  scrollIntoView() {}
  focus() { this.ownerDocument.activeElement = this; }
  click() { this.focus(); }
  dispatchEvent(event) { this.ownerDocument.handle(this, event); return true; }
}
class Input extends Element {
  constructor(doc) { super(doc, "input"); this.type = "text"; }
  get value() { return this._value || ""; }
  set value(value) { this._value = value; }
}

function fixture(dates, { rejectEditor = false, rejectArrows = false, activate = true } = {}) {
  const listeners = {};
  const keys = [];
  const writes = [];
  const doc = {
    listeners,
    observers: [],
    createElement: (tag) => new Element(doc, tag),
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: (name) => { delete listeners[name]; },
  };
  doc.body = new Element(doc, "body");
  doc.documentElement = doc.body;
  doc.querySelectorAll = (selector) => doc.body.querySelectorAll(selector);
  const grid = new Element(doc, "div", { class: "b-grid", role: "grid" });
  doc.body.append(grid);
  dates.forEach((date, index) => {
    const header = new Element(doc, "div", { class: "b-grid-header", role: "columnheader", "data-column": `day-${index}` });
    header.textContent = date;
    grid.append(header);
  });
  const makeRow = (id, hours) => {
    const row = new Element(doc, "div", { class: "b-grid-row", role: "row", "data-id": id });
    const name = new Element(doc, "div", { class: "b-grid-cell", role: "gridcell", "aria-colindex": "1", "data-column": "name" });
    name.textContent = id;
    row.append(name);
    dates.forEach((date, index) => {
      const cell = new Element(doc, "div", { class: "b-grid-cell b-number-cell", role: "gridcell", "aria-colindex": String(index + 2), "data-column": `day-${index}` });
      cell.textContent = String(hours);
      row.append(cell);
    });
    grid.append(row);
    return row;
  };
  const row = makeRow("activity-1", 6);
  const nextRow = makeRow("activity-2", 5);
  doc.handle = (target, event) => {
    if (event.type !== "keydown") return;
    keys.push(event.key);
    if (event.key === "ArrowUp" && !rejectArrows) {
      row.children[Number(target.getAttribute("aria-colindex")) - 1].focus();
    } else if (event.key === "ArrowRight" && !rejectArrows) {
      const cells = target.parentElement.children;
      cells[cells.indexOf(target) + 1]?.focus();
    }
    if (event.key === "Enter" && target.tagName === "INPUT") {
      const cell = target.parentElement;
      const hours = target.value;
      target.remove();
      cell.textContent = hours;
      writes.push({ column: cell.getAttribute("data-column"), hours, row: cell.parentElement.getAttribute("data-id") });
      nextRow.children[Number(cell.getAttribute("aria-colindex")) - 1].focus();
    } else if (event.key === "Enter" && !rejectEditor && target.classList.contains("b-number-cell")) {
      target._text = "";
      const input = new Input(doc);
      target.append(input);
      input.focus();
    }
  };
  class Event { constructor(type, options = {}) { this.type = type; Object.assign(this, options); } }
  class MutationObserver {
    constructor(callback) { this.callback = callback; this.active = true; doc.observers.push(this); }
    observe() {}
    disconnect() { this.active = false; }
  }
  doc.defaultView = { Event, KeyboardEvent: Event, HTMLInputElement: Input, MutationObserver };
  const window = { document: doc };
  if (activate) vm.runInNewContext(source, { window, document: doc, setTimeout, clearTimeout, Date, console });
  const paste = async (text, target = row.children[1]) => {
    target.focus();
    const event = { target, clipboardData: { getData: () => text }, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() {} };
    await listeners.paste(event);
    return event;
  };
  return { doc, grid, row, nextRow, paste, writes, keys, status: () => doc.body.children.find((element) => element.getAttribute("role") === "status").children[1].textContent, window };
}

const dates = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23"];
const payload = (values, weekDates = dates, month = "2026-10") => hypergeneClipboardText("Designsystem", month, weekDates.map((date, i) => ({ date, hours: values[i] })));

test("installed bookmarklet uses the displayed V-number and reports startup errors", () => {
  assert.equal(HYPERGENE_HELPER_VERSION, "V5");
  assert.doesNotThrow(() => new vm.Script(decodeURIComponent(hypergeneBookmarkletUrl(source).slice("javascript:".length))));
  assert.throws(() => hypergeneBookmarkletUrl(source.replace('const version = "V5";', 'const version = "V4";')), /Fel version/);
  const errors = [];
  const code = decodeURIComponent(hypergeneBookmarkletUrl('(function () { const version = "V5"; throw new Error("Kunde inte läsa tabellen"); }());').slice("javascript:".length));
  const result = vm.runInNewContext(code, { alert: (message) => errors.push(message) });
  assert.equal(result, undefined);
  assert.match(errors[0], /Hypergene V5 kunde inte starta: Kunde inte läsa tabellen/);
});

test("activation panel moves into a fullscreen grid so it remains visible", () => {
  const f = fixture(dates);
  f.doc.fullscreenElement = f.grid;
  f.window.__tidskompassenHypergeneV1.show("Hjälpen är på");
  const panel = f.grid.children.find((element) => element.getAttribute("role") === "status");
  assert.ok(panel);
  assert.match(panel.children[0].textContent, /V5/);
});

test("two successive week pastes use fresh dates and leave no completed-run state", async () => {
  const f = fixture(dates);
  await f.paste(payload([1, 2, 0, 0, 0]));
  const nextDates = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"];
  f.grid.querySelectorAll('[role="columnheader"]').forEach((header, index) => { header.textContent = nextDates[index]; });
  await f.paste(payload([3, 0, 4, 0, 0], nextDates));
  assert.deepEqual(f.writes.map((item) => item.hours), ["1", "2", "3", "4"]);
  assert.match(f.status(), /Klart: 2/);
});

test("week reload inside an iframe attaches the replacement document and detaches the old one", async () => {
  const host = fixture(dates);
  const first = fixture(dates, { activate: false });
  const frame = new Element(host.doc, "iframe");
  frame.contentDocument = first.doc;
  host.doc.body.append(frame);
  host.window.__tidskompassenHypergeneV1.refresh();
  await first.paste(payload([1, 0, 0, 0, 0]));
  assert.equal(first.writes.length, 1);
  const nextDates = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30"];
  const second = fixture(nextDates, { activate: false });
  frame.contentDocument = second.doc;
  frame.listeners.load();
  assert.equal(first.doc.listeners.paste, undefined);
  assert.equal(first.doc.observers[0].active, false);
  await second.paste(payload([2, 0, 0, 0, 0], nextDates));
  assert.equal(second.writes[0].hours, "2");
  host.window.__tidskompassenHypergeneV1.cleanup();
  assert.equal(second.doc.listeners.paste, undefined);
  assert.equal(frame.listeners.load, undefined);
});

test("a newly inserted week iframe is discovered automatically", async () => {
  const host = fixture(dates);
  const child = fixture(dates, { activate: false });
  const frame = new Element(host.doc, "iframe");
  frame.contentDocument = child.doc;
  host.doc.body.append(frame);
  host.doc.observers[0].callback([{ addedNodes: [frame], removedNodes: [] }]);
  await new Promise((resolve) => setTimeout(resolve, 80));
  assert.equal(typeof child.doc.listeners.paste, "function");
  await child.paste(payload([2.5, 0, 0, 0, 0]));
  assert.equal(child.writes[0].hours, "2,5");
});

test("hidden headers left over from a previous week do not reject the current week", async () => {
  const f = fixture(dates);
  const oldHeader = new Element(f.doc, "div", { class: "b-grid-header", role: "columnheader", "data-column": "day-0" });
  oldHeader.textContent = "2026-10-12";
  oldHeader.hidden = true;
  oldHeader.parentElement = f.grid;
  f.grid.children.unshift(oldHeader);
  await f.paste(payload([2, 0, 0, 0, 0]));
  assert.equal(f.writes[0].hours, "2");
});

test("bookmark re-activation restores listeners if navigation cleared them on the same document", async () => {
  const f = fixture(dates);
  delete f.doc.listeners.paste;
  vm.runInNewContext(source, { window: f.window });
  assert.equal(typeof f.doc.listeners.paste, "function");
  await f.paste(payload([3, 0, 0, 0, 0]));
  assert.equal(f.writes[0].hours, "3");
});

test("copying bookmark code by mistake gives instructions instead of putting code in a time cell", async () => {
  const f = fixture(dates);
  const event = await f.paste("javascript:void(0)");
  assert.equal(event.prevented, true);
  assert.match(f.status(), /Du har kopierat bokmärkeskoden/);
  assert.equal(f.writes.length, 0);
});

test("one paste fills only nonempty days on the original activity row", async () => {
  const f = fixture(dates);
  const event = await f.paste(payload([2, 0, 3.5, 0, 1]));
  assert.equal(event.prevented, true);
  assert.equal(f.keys[0], "Enter");
  assert.deepEqual(f.writes, [
    { column: "day-0", hours: "2", row: "activity-1" },
    { column: "day-2", hours: "3,5", row: "activity-1" },
    { column: "day-4", hours: "1", row: "activity-1" },
  ]);
  assert.equal(f.row.children[2].textContent, "6");
  assert.equal(f.row.children[4].textContent, "6");
  assert.ok(f.nextRow.children.slice(1).every((cell) => cell.textContent === "5"));
  assert.equal(f.keys.filter((key) => key === "ArrowUp").length, 2);
  assert.equal(f.keys.filter((key) => key === "ArrowRight").length, 4);
  assert.match(f.status(), /Klart: 3/);
});

test("leading empty days move right before the first Enter", async () => {
  const f = fixture(dates);
  await f.paste(payload([0, 0, 2, 0, 0]));
  assert.deepEqual(f.keys.slice(0, 3), ["ArrowRight", "ArrowRight", "Enter"]);
  assert.deepEqual(f.writes.map((item) => item.column), ["day-2"]);
});

test("unhandled arrow keys stop before writing into another day's or activity's cell", async () => {
  const f = fixture(dates, { rejectArrows: true });
  await f.paste(payload([1, 2, 0, 0, 0]));
  assert.deepEqual(f.writes.map((item) => item.column), ["day-0"]);
  assert.ok(f.nextRow.children.slice(1).every((cell) => cell.textContent === "5"));
  assert.match(f.status(), /flyttade inte/);
});

test("a frozen row with the same data-id cannot hide the selected scrolling row", async () => {
  const f = fixture(dates);
  const frozen = new Element(f.doc, "div", { class: "b-grid-row", role: "row", "data-id": "activity-1" });
  const label = new Element(f.doc, "div", { class: "b-grid-cell", role: "gridcell", "data-column": "name" });
  label.textContent = "Designsystem";
  frozen.append(label);
  frozen.parentElement = f.grid;
  f.grid.children.unshift(frozen);
  await f.paste(payload([2, 0, 3, 0, 0]));
  assert.deepEqual(f.writes.map((item) => item.hours), ["2", "3"]);
  assert.match(f.status(), /Klart: 2/);
});

test("a hidden duplicate grid row cannot hide the selected visible cell", async () => {
  const f = fixture(dates);
  const hiddenRow = new Element(f.doc, "div", { class: "b-grid-row", role: "row", "data-id": "activity-1" });
  const hiddenCell = new Element(f.doc, "div", { class: "b-grid-cell b-number-cell", role: "gridcell", "data-column": "day-0" });
  hiddenCell.hidden = true;
  hiddenRow.append(hiddenCell);
  hiddenRow.parentElement = f.grid;
  f.grid.children.unshift(hiddenRow);
  await f.paste(payload([1.5, 0, 0, 0, 0]));
  assert.deepEqual(f.writes.map((item) => item.hours), ["1,5"]);
  assert.match(f.status(), /Klart: 1/);
});

test("month boundary: first visible Thursday maps to Thursday and September is excluded", async () => {
  const weekDates = ["2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"];
  const f = fixture(weekDates.slice(3));
  await f.paste(payload([2, 3, 4, 2.5, 1], weekDates));
  assert.deepEqual(f.writes.map((item) => item.hours), ["2,5", "1"]);
  assert.match(f.status(), /Klart: 2/);
});

test("month boundary with the entire week visible preserves the other month's cells", async () => {
  const weekDates = ["2026-09-28", "2026-09-29", "2026-09-30", "2026-10-01", "2026-10-02"];
  const f = fixture(weekDates);
  await f.paste(payload([2, 3, 4, 2.5, 0], weekDates));
  assert.deepEqual(f.writes.map((item) => item.column), ["day-3"]);
  assert.ok(f.row.children.slice(1, 4).every((cell) => cell.textContent === "6"));
  assert.equal(f.row.children[5].textContent, "6");
});

test("wrong Hypergene week is rejected before any cell is changed", async () => {
  const f = fixture(["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16"]);
  await f.paste(payload([2, 0, 3, 0, 1]));
  assert.equal(f.writes.length, 0);
  assert.match(f.status(), /matchar inte/);
});

test("ordinary clipboard text passes through; all-empty and quarter-hour payloads cannot edit", async () => {
  const f = fixture(dates);
  assert.equal((await f.paste("vanlig text")).prevented, false);
  await f.paste(payload([0, 0, 0, 0, 0]));
  assert.match(f.status(), /Inget ändrat/);
  await f.paste(payload([0.75, 0, 0, 0, 0]));
  assert.match(f.status(), /ogiltiga timmar/);
  assert.equal(f.writes.length, 0);
});

test("helper stops when synthetic Enter cannot open an editor", async () => {
  const f = fixture(dates, { rejectEditor: true });
  await f.paste(payload([1, 2, 3, 0, 0]));
  assert.equal(f.writes.length, 0);
  assert.match(f.status(), /öppnade inte/);
});

test("Escape stops in-progress filling before an editor receives a value", async () => {
  const f = fixture(dates);
  const pending = f.paste(payload([1, 2, 3, 0, 0]));
  f.doc.listeners.keydown({ key: "Escape" });
  await pending;
  assert.equal(f.writes.length, 0);
  assert.match(f.status(), /Avbrutet/);
});

test("pasting into an unrelated input never reuses a previously selected cell", async () => {
  const f = fixture(dates);
  f.doc.listeners.pointerdown({ target: f.row.children[1] });
  const unrelated = new Input(f.doc);
  f.doc.body.append(unrelated);
  await f.paste(payload([1, 2, 3, 0, 0]), unrelated);
  assert.equal(f.writes.length, 0);
  assert.match(f.status(), /Enkelklicka/);
});

test("re-activation never installs duplicate paste handlers and cleanup removes them", () => {
  const f = fixture(dates);
  const handler = f.doc.listeners.paste;
  vm.runInNewContext(source, { window: f.window });
  assert.equal(f.doc.listeners.paste, handler);
  f.window.__tidskompassenHypergeneV1.cleanup();
  assert.equal(f.doc.listeners.paste, undefined);
});
