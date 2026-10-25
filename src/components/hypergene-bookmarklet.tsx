"use client";

import { useEffect, useRef, useState } from "react";
import { Bookmark, Check, Copy } from "lucide-react";

export function HypergeneBookmarklet() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const linkRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open || code) return;
    const controller = new AbortController();
    fetch("/hypergene-helper.js", { signal: controller.signal, cache: "no-store" })
      .then((response) => { if (!response.ok || response.redirected || !response.headers.get("content-type")?.includes("javascript")) throw new Error(); return response.text(); })
      .then((script) => { setCode(`javascript:${encodeURIComponent(script)}`); setError(""); })
      .catch((failure) => { if (failure.name !== "AbortError") setError("Kunde inte hämta bokmärket. Stäng och öppna hjälpen för att försöka igen."); });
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
    <button onClick={() => setOpen(!open)} aria-expanded={open} className="focus-ring flex items-center gap-2 rounded-lg font-semibold text-[#65d39a]"><Bookmark size={16} /> {open ? "Dölj bokmärkeshjälpen" : "Installera bokmärke för Hypergene"}</button>
    {open && <div className="mt-4 space-y-4 leading-6">
      <p>Dra länken till webbläsarens bokmärkesfält. Detta gör du bara en gång.</p>
      {code ? <div className="flex flex-wrap items-center gap-3">
        <a ref={linkRef} draggable onClick={(event) => event.preventDefault()} className="focus-ring cursor-grab rounded-lg border border-[#65d39a] bg-[#203c2d] px-4 py-2 font-semibold text-[#b7efcd]" title="Dra till bokmärkesfältet">Hypergene – klistra in vecka</a>
        <button onClick={copyCode} className="focus-ring flex items-center gap-2 rounded-lg px-2 py-2 text-[#65d39a]">{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? "Bokmärkeskoden kopierad" : "Kopiera bokmärkeskod"}</button>
      </div> : <p role="status">{error || "Förbereder bokmärket…"}</p>}
      {code && error && <p role="alert" className="text-amber-200">{error}</p>}
      <p>Alternativt: skapa ett vanligt bokmärke, välj Redigera och klistra in bokmärkeskoden i adressfältet för bokmärket.</p>
      <p>Har du redan ett äldre bokmärke? Ersätt det med länken här. Bokmärken innehåller en kopia av hjälpen och uppdateras inte automatiskt.</p>
      <ol className="list-decimal space-y-2 pl-5">
        <li>Klicka på <strong>Kopiera veckan</strong> vid rätt projekt här.</li>
        <li>Öppna Hypergene och välj rätt projekt, aktivitet och vecka.</li>
        <li>Klicka på bokmärket. Ett meddelande visar att hjälpen är på. Aktivera igen efter omladdning av Hypergene.</li>
        <li>Enkelklicka på veckans första synliga vardagscell i rätt aktivitetsrad och tryck Ctrl+V eller Cmd+V.</li>
        <li>Kontrollera timmarna och spara i Hypergene.</li>
      </ol>
      <p>Tomma dagar och dagar utanför vald månad lämnas orörda. Escape avbryter. Hjälpen sparar aldrig åt dig.</p>
      <p className="text-[#aab8ae]">Hjälpen körs bara i den öppna fliken och skickar ingen data vidare. Den behöver provas i din Hypergene-version. Om inget aktiveringsmeddelande syns kan bokmärket vara blockerat av webbläsaren eller Hypergene.</p>
    </div>}
  </div>;
}
