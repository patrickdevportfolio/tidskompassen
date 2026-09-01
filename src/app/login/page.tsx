"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, Clock3, LockKeyhole } from "lucide-react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
    });
    setBusy(false);
    if (response.ok) { router.replace("/"); router.refresh(); }
    else setError("Fel användarnamn eller lösenord.");
  }

  return (
    <main className="min-h-screen grid lg:grid-cols-[1.1fr_.9fr]">
      <section className="hidden lg:flex flex-col justify-between bg-[#173f2d] text-white p-12 xl:p-20">
        <div className="flex items-center gap-3 font-semibold tracking-tight">
          <span className="grid size-10 place-items-center rounded-2xl bg-[#c9f270] text-[#173f2d]"><Clock3 size={21} /></span>
          Tidskompassen
        </div>
        <div className="max-w-xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[.2em] text-[#c9f270]">Prata. Kontrollera. Klart.</p>
          <h1 className="text-5xl xl:text-6xl font-semibold leading-[1.05] tracking-[-.045em]">Tidrapportering som inte känns som tidrapportering.</h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-white/70">Din data stannar i webbläsaren. AI:n hjälper bara till att förstå det du skriver eller säger.</p>
        </div>
        <p className="text-sm text-white/45">Personlig och lokal från början.</p>
      </section>
      <section className="flex min-h-screen items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md animate-rise">
          <div className="mb-9 lg:hidden flex items-center gap-3 font-semibold">
            <span className="grid size-10 place-items-center rounded-2xl bg-[#173f2d] text-[#c9f270]"><Clock3 size={21} /></span>
            Tidskompassen
          </div>
          <div className="mb-8 grid size-12 place-items-center rounded-2xl border border-[#dfe7dc] bg-white shadow-sm"><LockKeyhole size={21} /></div>
          <h2 className="text-3xl font-semibold tracking-[-.035em]">Välkommen tillbaka</h2>
          <p className="mt-2 text-[#66746d]">Logga in för att öppna din arbetsyta.</p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <label className="block text-sm font-medium">Användarnamn
              <input name="username" autoComplete="username" required className="focus-ring mt-2 h-12 w-full rounded-xl border border-[#ccd8ce] bg-white px-4 outline-none" />
            </label>
            <label className="block text-sm font-medium">Lösenord
              <input name="password" type="password" autoComplete="current-password" required className="focus-ring mt-2 h-12 w-full rounded-xl border border-[#ccd8ce] bg-white px-4 outline-none" />
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
            <button disabled={busy} className="focus-ring flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#176f4c] px-5 font-semibold text-white transition hover:bg-[#0d5136] disabled:opacity-60">
              {busy ? "Loggar in…" : "Logga in"}<ArrowRight size={18} />
            </button>
          </form>
        </div>
      </section>
    </main>
  );
}
