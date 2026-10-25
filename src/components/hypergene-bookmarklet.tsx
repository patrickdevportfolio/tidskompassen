"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Copy } from "lucide-react";
import { HYPERGENE_HELPER_VERSION as version, hypergeneBookmarkletUrl } from "@/lib/hypergene-bookmarklet";

export function HypergeneBookmarklet() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open || code) return;
    const controller = new AbortController();
    fetch(`/hypergene-helper.js?v=${version}`, { signal: controller.signal, cache: "no-store" })
      .then((response) => { if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("javascript")) throw new Error(); return response.text(); })
      .then((script) => { setCode(hypergeneBookmarkletUrl(script)); setError(""); })
      .catch((failure) => { if (failure.name !== "AbortError") setError(failure.message || "Kunde inte hämta bokmärket. Stäng och öppna hjälpen för att försöka igen."); });
    return () => controller.abort();
  }, [open, code]);

  useEffect(() => {
    // This intentional javascript: URL is a self-contained, user-installed bookmarklet.
    // Set it directly: React sanitizes javascript: hrefs on ordinary navigation links.
    if (code && linkRef.current) linkRef.current.setAttribute("href", code);
  }, [code, open]);

  async function copyCode() {
    try { await navigator.clipboard.writeText(code); setCopied(true); }
    catch { setError("Kunde inte kopiera. Dra bokmärket till bokmärkesfältet i stället."); }
  }

  return <div className="mt-4 rounded-xl border border-[#34443a] bg-[#142019] p-4 text-sm text-[#c4d0c7]">
    <button onClick={() => setOpen(!open)} aria-expanded={open} className="focus-ring flex items-center gap-2 rounded-lg font-semibold text-[#65d39a]"><Bookmark size={16} /> Hypergene-hjälp · {version} · {open ? "Dölj instruktioner" : "Visa instruktioner och bokmärke"}</button>
    {open && <div className="mt-4 space-y-4 leading-6">
      <p className="font-semibold text-[#edf4ee]">Steg 1: lägg till bokmärket {version}</p>
      <p>Dra länken nedan till webbläsarens bokmärkesfält. Ersätt äldre Hypergene-bokmärken med detta.</p>
      {code ? <div className="flex flex-wrap items-center gap-3">
        <a ref={linkRef} draggable onDragStart={(event) => { event.dataTransfer.setData("text/uri-list", code); event.dataTransfer.setData("text/plain", code); event.dataTransfer.setData("text/x-moz-url", `${code}\nHypergene ${version} – klistra in vecka`); }} onClick={(event) => event.preventDefault()} className="focus-ring cursor-grab rounded-lg border border-[#65d39a] bg-[#203c2d] px-4 py-2 font-semibold text-[#b7efcd]" title={`Dra Hypergene ${version} till bokmärkesfältet`}>Hypergene {version} – dra till bokmärkesfältet</a>
      </div> : <p role="status">{error || "Förbereder bokmärket…"}</p>}
      {code && error && <p role="alert" className="text-amber-200">{error}</p>}
      {code && <details><summary className="cursor-pointer text-[#aab8ae]">Kan du inte dra länken? Visa alternativ</summary><p className="mt-2">Skapa ett vanligt bokmärke, välj Redigera och klistra in bokmärkeskoden i adressfältet för bokmärket. Namnge det Hypergene {version}.</p><button onClick={copyCode} className="focus-ring mt-2 flex items-center gap-2 rounded-lg px-2 py-2 text-[#65d39a]">{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? `Bokmärkeskoden ${version} kopierad` : `Kopiera bokmärkeskod ${version}`}</button></details>}
      <p className="font-semibold text-[#edf4ee]">Steg 2: kopiera och klistra in veckan</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Klicka på <strong>Kopiera veckan</strong> vid rätt projekt här.</li>
        <li>Öppna Hypergene och välj rätt projekt, aktivitet och vecka.</li>
        <li>Klicka på <strong>Hypergene {version}</strong> i webbläsarens bokmärkesfält medan du är inne i Hypergene. Rutan <strong>Tidskompassen → Hypergene · {version}</strong> ska synas. Aktivera igen efter omladdning.</li>
        <li>Enkelklicka på veckans första synliga vardagscell i rätt aktivitetsrad och tryck Ctrl+V eller Cmd+V.</li>
        <li>Kontrollera timmarna och spara i Hypergene.</li>
      </ol>
      <p>Tomma dagar och dagar utanför vald månad lämnas orörda. Escape avbryter. Hjälpen sparar aldrig åt dig.</p>
      <p>Nästa vecka: välj och kopiera den nya veckan här, byt vecka i Hypergene och markera första vardagscellen igen. Hjälpen återansluter automatiskt när en tabellram laddas om. Klicka på bokmärket igen om den behöver återanslutas manuellt.</p>
      <p className="text-amber-200">Syns ingen {version}-ruta inne i Hypergene? Då är hjälpen inte igång och inklistringen kan inte börja. Kontrollera att du klickat på det nya bokmärket i bokmärkesfältet. Om rutan fortfarande saknas kan webbläsaren eller Hypergene blockera bokmärket.</p>
      <p className="text-[#aab8ae]">Hjälpen körs bara i den öppna fliken och skickar ingen data vidare. Den behöver provas i din Hypergene-version.</p>
    </div>}
  </div>;
}
