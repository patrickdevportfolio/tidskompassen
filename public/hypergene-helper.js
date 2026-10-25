(function () {
  "use strict";
  const slot = "__tidskompassenHypergeneV1";
  const version = "1.1.0";
  const prefix = "TIDSKOMPASSEN-HYPERGENE/1\n";
  if (window[slot] && window[slot].version === version) { window[slot].show("Hjälpen är redan på. Välj första vardagscellen och klistra in veckan."); return; }
  if (window[slot]) window[slot].cleanup();
  let busy = false;
  let cancelled = false;
  let selectedCell = null;
  let panel;
  let message;
  const documents = [];
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const visible = (element) => element && element.isConnected && element.getClientRects().length > 0;

  function show(text) {
    if (!panel || !panel.isConnected) {
      panel = document.createElement("div");
      panel.setAttribute("role", "status");
      panel.setAttribute("aria-live", "polite");
      panel.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;max-width:410px;padding:18px;background:#142019;color:#edf4ee;border:1px solid #65d39a;border-radius:12px;box-shadow:0 8px 32px #0006;font:14px/1.5 system-ui,sans-serif;white-space:normal;text-align:left;";
      const title = document.createElement("strong");
      title.textContent = "Tidskompassen → Hypergene · " + version;
      message = document.createElement("p");
      message.style.cssText = "margin:8px 0 12px;";
      const close = document.createElement("button");
      close.textContent = "Stäng av hjälpen";
      close.style.cssText = "border:1px solid #65d39a;border-radius:6px;padding:6px 10px;background:#203c2d;color:#b7efcd;cursor:pointer;";
      close.onclick = cleanup;
      panel.append(title, message, close);
      document.body.append(panel);
    }
    message.textContent = text;
  }

  function cleanup() {
    cancelled = true;
    for (const doc of documents) {
      doc.removeEventListener("paste", onPaste, true);
      doc.removeEventListener("pointerdown", rememberCell, true);
      doc.removeEventListener("keydown", onKey, true);
    }
    if (panel) panel.remove();
    delete window[slot];
  }

  function cellOf(element) {
    return element && element.closest ? element.closest('.b-grid-cell[role="gridcell"]') : null;
  }

  function rememberCell(event) {
    const cell = cellOf(event.target);
    if (cell) selectedCell = cell;
  }

  function onKey(event) {
    if (event.key === "Escape" && busy) cancelled = true;
  }

  function parsePayload(text) {
    const data = JSON.parse(text.slice(prefix.length));
    if (data.version !== 1 || !/^\d{4}-\d{2}$/.test(data.month) || !Array.isArray(data.days) || data.days.length !== 5) throw new Error("Veckodatan är ogiltig. Kopiera veckan på nytt från Tidskompassen.");
    let previous = 0;
    data.days.forEach((day, index) => {
      const timestamp = Date.parse(day.date + "T00:00:00Z");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== day.date || new Date(timestamp).getUTCDay() !== index + 1 || (index && timestamp !== previous + 86400000)) throw new Error("Veckans datum stämmer inte. Kopiera veckan igen.");
      if (day.hours !== null && (typeof day.hours !== "number" || !Number.isFinite(day.hours) || day.hours <= 0 || day.hours > 7.5 || !Number.isInteger(day.hours * 2) || !day.date.startsWith(data.month))) throw new Error("Veckan innehåller ogiltiga timmar eller datum utanför vald månad.");
      previous = timestamp;
    });
    return data;
  }

  function headerInfo(grid, cell) {
    const column = cell.getAttribute("data-column");
    const header = Array.from(grid.querySelectorAll('[role="columnheader"], .b-grid-header')).find((element) => column && element.getAttribute("data-column") === column);
    if (!header) return {};
    const label = [header.textContent, header.getAttribute("aria-label"), header.getAttribute("title")].filter(Boolean).join(" ");
    const date = label.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (date) return { date: date[0], weekday: new Date(date[0] + "T00:00:00Z").getUTCDay() };
    const names = ["mån", "tis", "ons", "tor", "fre"];
    const index = names.findIndex((name) => label.toLocaleLowerCase("sv-SE").includes(name));
    return index < 0 ? {} : { weekday: index + 1 };
  }

  function makePlan(data, cell) {
    const grid = cell.closest('[role="grid"], .b-gridbase, .b-grid');
    const row = cell.closest('.b-grid-row[role="row"]');
    if (!grid || !row) throw new Error("Markera en timcell i Hypergenes tabell och klistra in igen.");
    const rowId = row.getAttribute("data-id");
    if (!rowId) throw new Error("Kunde inte identifiera aktivitetsraden. Inga timmar har fyllts i.");
    const cells = Array.from(row.querySelectorAll('.b-grid-cell[role="gridcell"]')).sort((a, b) => Number(a.getAttribute("aria-colindex")) - Number(b.getAttribute("aria-colindex")));
    const start = cells.indexOf(cell);
    const firstMonthIndex = data.days.findIndex((day) => day.date.startsWith(data.month));
    const firstHeader = headerInfo(grid, cell);
    const firstIndex = firstHeader.weekday ? firstHeader.weekday - 1 : firstMonthIndex;
    if (firstIndex < 0 || firstIndex > 4) throw new Error("Markera veckans första vardagscell.");
    const numericCells = cells.filter((item) => item.classList.contains("b-number-cell"));
    if (!firstHeader.weekday && (numericCells[0] !== cell)) throw new Error("Kunde inte läsa kolumnens datum. Markera första synliga timcellen i raden.");
    const plan = [];
    data.days.forEach((day, index) => {
      if (day.hours === null) return;
      const target = cells[start + index - firstIndex];
      if (index < firstIndex || !target || !target.classList.contains("b-number-cell")) throw new Error("Veckan ryms inte i tabellens synliga kolumner. Kontrollera vald vecka och första cell.");
      const info = headerInfo(grid, target);
      if ((info.date && info.date !== day.date) || (info.weekday && info.weekday !== index + 1)) throw new Error("Datumen i Hypergene matchar inte den kopierade veckan. Välj rätt vecka och klistra in igen.");
      const column = target.getAttribute("data-column");
      if (!column) throw new Error("Kunde inte identifiera dagskolumnen.");
      plan.push({ ...day, column, index });
    });
    return { grid, rowId, row, rowParent: row.parentElement, plan };
  }

  function liveCell(context, column) {
    // Frozen and scrolling sections can render separate rows with the same data-id.
    // Search for the requested column across all matching rows, not just the first.
    const rows = Array.from(context.grid.querySelectorAll('.b-grid-row[role="row"]')).filter((element) => element.getAttribute("data-id") === context.rowId);
    const cells = rows.flatMap((row) => Array.from(row.querySelectorAll('.b-grid-cell[role="gridcell"]')).filter((element) => element.getAttribute("data-column") === column && visible(element)));
    const original = cells.find((element) => element.closest('.b-grid-row[role="row"]') === context.row);
    if (original) return original;
    const sameSection = cells.filter((element) => element.closest('.b-grid-row[role="row"]').parentElement === context.rowParent);
    if (sameSection.length === 1) return sameSection[0];
    return cells.length === 1 ? cells[0] : null;
  }

  function key(target, name) {
    const View = target.ownerDocument.defaultView;
    const code = { Enter: 13, ArrowUp: 38, ArrowRight: 39 }[name];
    for (const type of ["keydown", "keyup"]) target.dispatchEvent(new View.KeyboardEvent(type, { key: name, code: name, keyCode: code, which: code, bubbles: true, cancelable: true }));
  }

  function editorFor(context, cell) {
    const doc = cell.ownerDocument;
    const focused = doc.activeElement;
    if (focused && focused.matches("input:not([readonly]):not([disabled])") && (cell.contains(focused) || context.grid.contains(focused) || focused.closest(".b-editor"))) return focused;
    return Array.from(context.grid.querySelectorAll('input:not([readonly]):not([disabled])')).find((input) => visible(input) && input.closest(".b-editor, .b-editing"));
  }

  async function waitFor(read, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (cancelled) throw new Error("Avbrutet.");
      const result = read();
      if (result) return result;
      await delay(50);
    }
    return null;
  }

  async function fill(context, item) {
    let cell = await waitFor(() => liveCell(context, item.column), 800);
    if (!cell) throw new Error("Kunde inte hitta en entydig synlig timcell på den valda aktivitetsraden. Markera första vardagen igen och klistra in.");
    cell.scrollIntoView({ block: "nearest", inline: "nearest" });
    cell.focus();
    cell.click();
    key(cell, "Enter");
    const input = await waitFor(() => editorFor(context, cell), 1000);
    if (!input) throw new Error("Hypergene öppnade inte cellens redigering. Den här versionen kan kräva riktiga tangenttryckningar.");
    if (cancelled) throw new Error("Avbrutet.");
    const View = cell.ownerDocument.defaultView;
    const setter = Object.getOwnPropertyDescriptor(View.HTMLInputElement.prototype, "value").set;
    setter.call(input, input.type === "number" ? String(item.hours) : String(item.hours).replace(".", ","));
    input.dispatchEvent(new View.Event("input", { bubbles: true }));
    input.dispatchEvent(new View.Event("change", { bubbles: true }));
    key(input, "Enter");
    const committed = await waitFor(() => {
      cell = liveCell(context, item.column);
      if (!cell || (visible(input) && (cell.contains(input) || cell.ownerDocument.activeElement === input))) return false;
      const value = Number(cell.textContent.replace(/[\s\u00a0]/g, "").replace(",", "."));
      return value === item.hours;
    }, 1500);
    if (!committed) throw new Error("Kunde inte bekräfta att Hypergene tog emot värdet. Kontrollera den senaste cellen innan du fortsätter.");
  }

  async function onPaste(event) {
    const text = event.clipboardData && event.clipboardData.getData("text/plain");
    if (!text || !text.startsWith(prefix)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (busy) { show("En vecka fylls redan i. Escape avbryter."); return; }
    let completed = 0;
    try {
      const data = parsePayload(text);
      const doc = event.target.ownerDocument || event.target;
      const canUseRemembered = event.target === doc || event.target === doc.body || event.target === doc.documentElement;
      const cell = cellOf(event.target) || cellOf(doc.activeElement) || (canUseRemembered && selectedCell && selectedCell.ownerDocument === doc && selectedCell.isConnected ? selectedCell : null);
      if (!cell) throw new Error("Enkelklicka på veckans första synliga vardagscell i aktivitetsraden och klistra in igen.");
      const context = makePlan(data, cell);
      if (!context.plan.length) { show("Veckan har inga timmar i vald månad. Inget ändrat."); return; }
      busy = true;
      cancelled = false;
      let previousIndex = null;
      for (const item of context.plan) {
        if (cancelled) throw new Error("Avbrutet.");
        if (previousIndex !== null) {
          const active = cell.ownerDocument.activeElement;
          if (active && context.grid.contains(active)) {
            key(active, "ArrowUp");
            for (let offset = previousIndex; offset < item.index; offset++) key(cell.ownerDocument.activeElement || active, "ArrowRight");
          }
        }
        show("Fyller " + String(data.project || "projektet") + ": " + item.date + " · " + String(item.hours).replace(".", ",") + " h. Escape avbryter.");
        await fill(context, item);
        completed++;
        previousIndex = item.index;
      }
      show("Klart: " + completed + " dagar ifyllda. Tomma dagar lämnades orörda. Kontrollera värdena och klicka Spara i Hypergene.");
    } catch (error) {
      if (window[slot]) show(error.message + (busy ? " " + completed + " dagar bekräftade. Kontrollera även senast markerade cellen. Hjälpen har inte klickat Spara." : ""));
    } finally { busy = false; }
  }

  function attach(doc) {
    if (documents.includes(doc)) return;
    documents.push(doc);
    doc.addEventListener("paste", onPaste, true);
    doc.addEventListener("pointerdown", rememberCell, true);
    doc.addEventListener("keydown", onKey, true);
    for (const frame of doc.querySelectorAll("iframe")) {
      try { if (frame.contentDocument) attach(frame.contentDocument); } catch { /* Cross-origin frames are not accessible. */ }
    }
  }

  window[slot] = { version, show, cleanup };
  attach(document);
  show("Hjälpen är på. Välj rätt projekt och vecka, enkelklicka på första synliga vardagscellen i aktivitetsraden och klistra in. Hjälpen klickar aldrig Spara.");
}());
