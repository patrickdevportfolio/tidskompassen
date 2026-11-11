"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, Brain, CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, Copy, Download,
  FileDown, FileText, LayoutDashboard, LogOut, Mic, Pencil, Plus, RotateCcw, Settings2, Sparkles, Square, Trash2,
} from "lucide-react";
import { defaultProjects, type InterpretedEntry, type LearningExample, type MonthlyTexts, type Project, type WorkEntry } from "@/lib/types";
import { hypergeneClipboardText } from "@/lib/hypergene-clipboard";
import { HypergeneBookmarklet } from "@/components/hypergene-bookmarklet";

const DEFAULT_RUN_LIMIT = 19;
const HOURS_PER_WEEKDAY = 7.5;
type Tab = "overview" | "history" | "projects";
type DayGroup = [string, WorkEntry[]];
type WeekGroup = { key: string; label: string; days: DayGroup[]; hours: number };
type AiUsage = { model: string; calls: number; inputTokens: number; outputTokens: number; estimatedCostUsd: number | null };
type PreviewEntry = InterpretedEntry & { suggestedProjectId?: string };
type AppSettings = { runLimit: number };
type AppStatePayload = { entries: WorkEntry[]; projects: Project[]; learningExamples: LearningExample[]; learningModeVersion: 2; monthlyTexts: MonthlyTexts; settings: AppSettings };

const todayIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
const monthKey = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
const monthLabel = (value: string) => {
  const [year, month] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("sv-SE", { month: "long", year: "numeric" }).format(new Date(year, month - 1, 1));
};
const dayLabel = (value: string) => new Intl.DateTimeFormat("sv-SE", { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${value}T12:00:00`));
const round = (value: number) => Math.round(value * 10) / 10;
const roundToHalfHour = (value: number) => Math.max(0.5, Math.round(value * 2) / 2);
const isHalfHourIncrement = (value: number) => Number.isFinite(value) && Math.abs(value * 2 - Math.round(value * 2)) < 0.001;
const formatUsd = (value: number) => `$${value.toFixed(value < 0.01 ? 6 : 4)}`;
const uid = () => crypto.randomUUID();
const normalizedWords = (text: string) => new Set(text.toLocaleLowerCase("sv-SE").split(/[^a-zåäö0-9]+/).filter((word) => word.length > 2));
const textSimilarity = (first: string, second: string) => {
  const firstWords = normalizedWords(first);
  const secondWords = normalizedWords(second);
  const shared = [...firstWords].filter((word) => secondWords.has(word)).length;
  return { shared, score: shared / Math.max(firstWords.size, secondWords.size, 1) };
};

function weekdaysInMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  let weekdays = 0;
  for (let day = 1; day <= daysInMonth; day += 1) {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    if (weekday !== 0 && weekday !== 6) weekdays += 1;
  }
  return weekdays;
}

function isoWeek(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  const weekday = (date.getUTCDay() + 6) % 7;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - weekday);
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const weekYear = thursday.getUTCFullYear();
  const januaryFourth = new Date(Date.UTC(weekYear, 0, 4));
  const firstMonday = new Date(januaryFourth);
  firstMonday.setUTCDate(januaryFourth.getUTCDate() - ((januaryFourth.getUTCDay() + 6) % 7));
  const week = 1 + Math.round((monday.getTime() - firstMonday.getTime()) / 604_800_000);
  return { key: `${weekYear}-${String(week).padStart(2, "0")}`, label: `Vecka ${week}` };
}

function groupDaysByWeek(days: DayGroup[]) {
  const grouped = new Map<string, WeekGroup>();
  for (const day of days) {
    const week = isoWeek(day[0]);
    const existing = grouped.get(week.key) || { ...week, days: [], hours: 0 };
    existing.days.push(day);
    existing.hours += day[1].reduce((sum, entry) => sum + entry.hours, 0);
    grouped.set(week.key, existing);
  }
  return [...grouped.values()];
}

function groupEntriesByDay(entries: WorkEntry[]) {
  const grouped = new Map<string, WorkEntry[]>();
  [...entries]
    .sort((a, b) => b.date.localeCompare(a.date))
    .forEach((entry) => grouped.set(entry.date, [...(grouped.get(entry.date) || []), entry]));
  return [...grouped.entries()] as DayGroup[];
}

function standupDateRange(today: string) {
  const date = new Date(`${today}T00:00:00Z`);
  const weekday = date.getUTCDay();
  if (weekday !== 1) {
    date.setUTCDate(date.getUTCDate() - 1);
    return [date.toISOString().slice(0, 10)];
  }
  date.setUTCDate(date.getUTCDate() - 7);
  return Array.from({ length: 5 }, (_, index) => {
    const day = new Date(date);
    day.setUTCDate(date.getUTCDate() + index);
    return day.toISOString().slice(0, 10);
  });
}

function weekKeysInMonth(value: string) {
  const [year, month] = value.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const keys = new Set<string>();
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    keys.add(isoWeek(date).key);
  }
  return keys;
}

function weeklyReportText(week: WeekGroup, projects: Project[]) {
  const weekDays = week.days.map(([date, entries]) => {
    const rows = entries.map((entry) => {
      const project = projects.find((item) => item.id === entry.projectId)?.name || entry.projectId;
      return `${project} – ${round(entry.hours)} h\n  Kort: ${entry.description}`;
    }).join("\n");
    const label = dayLabel(date);
    return `${label.charAt(0).toLocaleUpperCase("sv-SE")}${label.slice(1)} – ${round(entries.reduce((sum, entry) => sum + entry.hours, 0))} h\n${rows}`;
  }).join("\n\n");
  return `${week.label} – ${round(week.hours)} h\n${weekDays}`;
}

function weekdaysForWeek(week: WeekGroup) {
  const firstDate = [...week.days].map(([date]) => date).sort()[0];
  if (!firstDate) return [];
  const date = new Date(`${firstDate}T12:00:00Z`);
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return Array.from({ length: 5 }, (_, index) => {
    const weekday = new Date(monday);
    weekday.setUTCDate(monday.getUTCDate() + index);
    return weekday.toISOString().slice(0, 10);
  });
}

function shortDayLabel(value: string) {
  const label = new Intl.DateTimeFormat("sv-SE", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${value}T12:00:00Z`));
  return label.charAt(0).toLocaleUpperCase("sv-SE") + label.slice(1);
}

const hypergeneHours = (hours: number) => String(round(hours)).replace(".", ",");

async function copyHypergeneWeek(week: WeekGroup, projectId: string, selectedMonth: string, projectName: string) {
  const entries = week.days.flatMap(([, dayEntries]) => dayEntries);
  const days = weekdaysForWeek(week).map((date) => ({
    date,
    hours: entries.filter((entry) => entry.projectId === projectId && entry.date === date).reduce((sum, entry) => sum + entry.hours, 0),
  }));
  await navigator.clipboard.writeText(hypergeneClipboardText(projectName, selectedMonth, days));
}

function learnedProject(text: string, examples: LearningExample[]) {
  let best: { projectId: string; score: number } | null = null;
  for (const example of examples) {
    const { shared, score } = textSimilarity(text, example.text);
    if (shared >= 2 && score >= 0.6 && (!best || score > best.score)) best = { projectId: example.projectId, score };
  }
  return best?.projectId;
}

function downloadFile(filename: string, content: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function persistAppState(payload: AppStatePayload) {
  const response = await fetch("/api/data", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Databassparningen misslyckades.");
  }
}

type SpeechRecognitionEventLike = { results: ArrayLike<{ 0: { transcript: string } }> };
type SpeechRecognitionLike = {
  lang: string; interimResults: boolean; continuous: boolean;
  start: () => void; stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null; onerror: (() => void) | null;
};

export function WorklogApp({ developmentMode = false }: { developmentMode?: boolean }) {
  const [entries, setEntries] = useState<WorkEntry[]>([]);
  const [projects, setProjects] = useState<Project[]>(defaultProjects);
  const [runLimit, setRunLimit] = useState(DEFAULT_RUN_LIMIT);
  const [learningExamples, setLearningExamples] = useState<LearningExample[]>([]);
  const [monthlyTexts, setMonthlyTexts] = useState<MonthlyTexts>({});
  const [loaded] = useState(true);
  const [tab, setTab] = useState<Tab>("overview");
  const [selectedMonth, setSelectedMonth] = useState(monthKey());
  const [input, setInput] = useState("");
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [preview, setPreview] = useState<PreviewEntry[] | null>(null);
  const [aiUsage, setAiUsage] = useState<AiUsage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [interpreting, setInterpreting] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewSaving, setPreviewSaving] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [notice, setNotice] = useState("");
  const [listening, setListening] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [monthDeleteArmed, setMonthDeleteArmed] = useState(false);
  const [remoteReady, setRemoteReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(true);
  const [reportPromptOpen, setReportPromptOpen] = useState(false);
  const [standupCopied, setStandupCopied] = useState(false);
  const [standupSummary, setStandupSummary] = useState<{ key: string; text: string } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    fetch("/api/data").then((response) => response.ok ? response.json() : null).then((data: { entries?: WorkEntry[]; projects?: Project[]; learningExamples?: LearningExample[]; learningModeVersion?: number; monthlyTexts?: MonthlyTexts; settings?: Partial<AppSettings> } | null) => {
      if (cancelled) return;
      if (data) {
        setEntries(data.entries || []);
        setProjects(data.projects || defaultProjects);
        setRunLimit(typeof data.settings?.runLimit === "number" ? Math.min(100, Math.max(0, data.settings.runLimit)) : DEFAULT_RUN_LIMIT);
        setLearningExamples(data.learningModeVersion === 2 && data.learningExamples ? data.learningExamples : []);
        setMonthlyTexts(data.monthlyTexts || {});
      }
    }).catch(() => undefined).finally(() => {
      if (cancelled) return;
      setRemoteReady(true);
      setDataLoading(false);
    });
    return () => { cancelled = true; };
  }, [loaded]);

  useEffect(() => {
    if (!remoteReady) return;
    const timer = window.setTimeout(() => {
      persistAppState({ entries, projects, learningExamples, learningModeVersion: 2, monthlyTexts, settings: { runLimit } })
        .catch((error) => setNotice(error instanceof Error ? error.message : "Databassparningen misslyckades."));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [entries, projects, learningExamples, monthlyTexts, runLimit, remoteReady]);
  const monthEntries = useMemo(() => entries.filter((entry) => entry.date.startsWith(selectedMonth)), [entries, selectedMonth]);
  const totalHours = useMemo(() => monthEntries.reduce((sum, entry) => sum + entry.hours, 0), [monthEntries]);
  const stats = useMemo(() => projects.map((project) => {
    const hours = monthEntries.filter((entry) => entry.projectId === project.id).reduce((sum, entry) => sum + entry.hours, 0);
    return { ...project, hours, share: totalHours ? (hours / totalHours) * 100 : 0 };
  }), [monthEntries, projects, totalHours]);
  const days = useMemo(() => groupEntriesByDay(monthEntries), [monthEntries]);
  const historyDays = useMemo(() => {
    const visibleWeekKeys = weekKeysInMonth(selectedMonth);
    return groupEntriesByDay(entries.filter((entry) => visibleWeekKeys.has(isoWeek(entry.date).key)));
  }, [entries, selectedMonth]);
  const today = todayIso();
  const standupDays = useMemo(() => {
    const dates = new Set(standupDateRange(today));
    return groupEntriesByDay(entries.filter((entry) => dates.has(entry.date))).sort(([a], [b]) => a.localeCompare(b));
  }, [entries, today]);
  const standupKey = JSON.stringify(standupDays);
  const currentStandupSummary = standupSummary?.key === standupKey ? standupSummary.text : null;
  const todayHours = entries.filter((entry) => entry.date === today).reduce((sum, entry) => sum + entry.hours, 0);
  const incompleteWeekdays = useMemo(() => {
    if (selectedMonth !== monthKey()) return [];
    const [year, month] = selectedMonth.split("-").map(Number);
    const incomplete: { date: string; hours: number; percent: number }[] = [];
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const weekday = new Date(`${date}T12:00:00`).getDay();
      const hours = monthEntries.filter((entry) => entry.date === date).reduce((sum, entry) => sum + entry.hours, 0);
      if (weekday > 0 && weekday < 6 && date <= today && hours < HOURS_PER_WEEKDAY) incomplete.push({ date, hours, percent: Math.round((hours / HOURS_PER_WEEKDAY) * 100) });
    }
    return incomplete;
  }, [monthEntries, selectedMonth, today]);
  useEffect(() => {
    if (!loaded || !monthEntries.length || selectedMonth !== monthKey()) return;
    const today = new Date();
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    while (lastDay.getDay() === 0 || lastDay.getDay() === 6) lastDay.setDate(lastDay.getDate() - 1);
    const promptKey = `tidskompassen.report-prompt.${selectedMonth}`;
    if (todayIso() === lastDay.toLocaleDateString("sv-SE") && !sessionStorage.getItem(promptKey)) {
      sessionStorage.setItem(promptKey, "shown");
      window.setTimeout(() => setReportPromptOpen(true), 0);
    }
  }, [loaded, monthEntries.length, selectedMonth]);
  const runProjectIds = useMemo(() => new Set(projects.filter((project) => project.countsAsRun).map((project) => project.id)), [projects]);
  const runHours = stats.filter((item) => item.countsAsRun).reduce((sum, item) => sum + item.hours, 0);
  const monthWeekdays = weekdaysInMonth(selectedMonth);
  const plannedMonthHours = monthWeekdays * HOURS_PER_WEEKDAY;
  const remainingMonthHours = Math.max(0, plannedMonthHours - totalHours);
  const runBudgetHours = plannedMonthHours * (runLimit / 100);
  const remainingRunHours = runBudgetHours - runHours;
  const runShareOfMonth = plannedMonthHours ? (runHours / plannedMonthHours) * 100 : 0;
  const runOverLimit = remainingRunHours < 0;
  const runAdvice = runOverLimit
    ? `Run är över din riktlinje på ${runLimit} %. Du kan fortfarande rapportera tiden, men kontrollera gärna om rätt projekt är valt.`
    : runShareOfMonth >= Math.max(0, runLimit - 4)
      ? "Du har loggat mycket i Core Run nu och det kan bli för mycket. Kan du kanske logga i något annat istället?"
      : null;
  const previewMonth = preview?.[0]?.date.slice(0, 7) || selectedMonth;
  const previewMonthHours = weekdaysInMonth(previewMonth) * HOURS_PER_WEEKDAY;
  const currentRunHoursWithoutEditing = entries.filter((entry) => entry.id !== editingId && entry.date.startsWith(previewMonth) && runProjectIds.has(entry.projectId)).reduce((sum, entry) => sum + entry.hours, 0);
  const previewRunHours = preview?.filter((entry) => runProjectIds.has(entry.projectId)).reduce((sum, entry) => sum + Number(entry.hours || 0), 0) || 0;
  const projectedRunHours = currentRunHoursWithoutEditing + previewRunHours;
  const projectedRunShare = previewMonthHours ? (projectedRunHours / previewMonthHours) * 100 : 0;
  const previewRunWarning = preview && previewRunHours > 0 && projectedRunShare >= Math.max(0, runLimit - 4)
    ? projectedRunShare >= runLimit
      ? `Run blir cirka ${round(projectedRunShare)} %, över din riktlinje på ${runLimit} %. Kontrollera projektet – du kan fortfarande bekräfta och spara.`
      : "Du har loggat mycket i Core Run nu och det kan bli för mycket. Kan du kanske logga i något annat istället?"
    : null;
  const currentMonthlyText = monthlyTexts[selectedMonth] || {};
  const hasData = useMemo(() => entries.length > 0 || learningExamples.length > 0 || Object.keys(monthlyTexts).length > 0 || JSON.stringify(projects) !== JSON.stringify(defaultProjects) || runLimit !== DEFAULT_RUN_LIMIT, [entries.length, learningExamples.length, monthlyTexts, projects, runLimit]);
  const hasSelectedMonthData = monthEntries.length > 0 || Boolean(monthlyTexts[selectedMonth]);

  function shiftMonth(delta: number) {
    const [year, month] = selectedMonth.split("-").map(Number);
    setSelectedMonth(monthKey(new Date(year, month - 1 + delta, 1)));
    setMonthDeleteArmed(false);
  }

  async function interpret() {
    const prompt = input.trim();
    if (!prompt) return;
    const conversation = [...promptHistory, prompt];
    setPromptHistory(conversation);
    setInput("");
    setBusy(true); setInterpreting(true); setPreviewModalOpen(true); setPreviewError(""); setNotice("");
    try {
      const response = await fetch("/api/interpret", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: conversation.map((message, index) => `Meddelande ${index + 1}: ${message}`).join("\n\n"), today: todayIso(), projects: projects.map(({ id, name, description, countsAsRun }) => ({ id, name, description, countsAsRun: Boolean(countsAsRun) })) }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Tolkningen misslyckades.");
      setPreview(data.entries.map((entry: InterpretedEntry) => {
        const projectId = learnedProject(entry.description, learningExamples) || entry.projectId;
        return { ...entry, projectId, suggestedProjectId: projectId };
      }));
      if (data.usage) setAiUsage((current) => ({
        model: data.usage.model,
        calls: (current?.calls || 0) + 1,
        inputTokens: (current?.inputTokens || 0) + data.usage.inputTokens,
        outputTokens: (current?.outputTokens || 0) + data.usage.outputTokens,
        estimatedCostUsd: current?.estimatedCostUsd === null || data.usage.estimatedCostUsd === null ? null : (current?.estimatedCostUsd || 0) + data.usage.estimatedCostUsd,
      }));
    } catch (error) {
      setPreviewModalOpen(Boolean(preview));
      setNotice(error instanceof Error ? error.message : "Tolkningen misslyckades.");
    }
    finally { setBusy(false); setInterpreting(false); }
  }

  function manualEntry() {
    setEditingId(null);
    setPromptHistory([]);
    setAiUsage(null);
    setPreviewError("");
    setPreview([{ date: todayIso(), projectId: projects[0]?.id || "app-core-run-lifecycle", hours: 1, description: "" }]);
    setPreviewModalOpen(true);
    setTab("overview");
  }

  function editEntry(entry: WorkEntry) {
    setEditingId(entry.id);
    setPromptHistory([]);
    setAiUsage(null);
    setPreviewError("");
    setPreview([{ date: entry.date, projectId: entry.projectId, hours: entry.hours, description: entry.description }]);
    setPreviewModalOpen(true);
    setTab("overview");
  }

  async function savePreview() {
    if (!preview || preview.length === 0 || preview.some((entry) => !entry.description.trim() || entry.hours <= 0)) {
      setPreviewError("Fyll i beskrivning och ett positivt antal timmar."); return;
    }
    if (preview.some((entry) => !isHalfHourIncrement(entry.hours))) {
      setPreviewError("Tiden måste anges i halvtimmar, till exempel 0,5, 1, 1,5 eller 2 timmar."); return;
    }
    const dailyTotals = new Map<string, number>();
    entries.filter((entry) => entry.id !== editingId).forEach((entry) => dailyTotals.set(entry.date, (dailyTotals.get(entry.date) || 0) + entry.hours));
    preview.forEach((entry) => dailyTotals.set(entry.date, (dailyTotals.get(entry.date) || 0) + entry.hours));
    const previewDates = new Set(preview.map((entry) => entry.date));
    const overfullDay = [...dailyTotals.entries()].find(([date, hours]) => previewDates.has(date) && hours > HOURS_PER_WEEKDAY + 0.001);
    if (overfullDay) {
      setPreviewError(`${dayLabel(overfullDay[0])} blir ${round(overfullDay[1])} timmar. En arbetsdag får högst vara ${HOURS_PER_WEEKDAY} timmar.`); return;
    }

    const confirmedEntries = preview.map((entry) => ({ date: entry.date, projectId: entry.projectId, hours: entry.hours, description: entry.description }));
    const corrections = preview.filter((entry) => entry.suggestedProjectId && entry.suggestedProjectId !== entry.projectId);
    const nextEntries = editingId && preview.length === 1
      ? entries.map((entry) => entry.id === editingId ? { ...confirmedEntries[0], id: editingId } : entry)
      : [...entries, ...confirmedEntries.map((entry) => ({ ...entry, id: uid() }))];
    let nextLearningExamples = learningExamples;
    if (corrections.length > 0) {
      const confirmedAt = new Date().toISOString();
      const next = [...learningExamples];
      for (const item of corrections) {
        const normalized = item.description.trim().toLocaleLowerCase("sv-SE");
        const existing = next.findIndex((example) => example.text.trim().toLocaleLowerCase("sv-SE") === normalized);
        if (existing >= 0 && next[existing].projectId === item.projectId) continue;
        const alreadyLearned = next.some((example) => {
          const similarity = textSimilarity(item.description, example.text);
          return example.projectId === item.projectId && similarity.shared >= 2 && similarity.score >= 0.6;
        });
        if (alreadyLearned) continue;
        const example = { id: existing >= 0 ? next[existing].id : uid(), text: item.description.trim(), projectId: item.projectId, confirmedAt };
        if (existing >= 0) next.splice(existing, 1);
        next.unshift(example);
      }
      nextLearningExamples = next.slice(0, 50);
    }

    setPreviewSaving(true); setPreviewError("");
    try {
      await persistAppState({ entries: nextEntries, projects, learningExamples: nextLearningExamples, learningModeVersion: 2, monthlyTexts, settings: { runLimit } });
      setEntries(nextEntries);
      setLearningExamples(nextLearningExamples);
      setSelectedMonth(preview[0].date.slice(0, 7)); setPreview(null); setPreviewModalOpen(false); setEditingId(null); setInput(""); setPromptHistory([]); setAiUsage(null);
      setNotice(corrections.length > 0 ? "Bekräftat och sparat i databasen. Din projektkorrigering är sparad till nästa gång." : "Bekräftat och sparat i databasen.");
    } catch (error) {
      setPreviewError(error instanceof Error ? error.message : "Kunde inte spara i databasen. Försök igen.");
    } finally {
      setPreviewSaving(false);
    }
  }

  function startVoice() {
    if (listening) { recognitionRef.current?.stop(); return; }
    const Speech = (window as typeof window & { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
      || (window as typeof window & { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!Speech) { setNotice("Taligenkänning stöds inte här. Använd tangentbordets mikrofon eller skriv texten."); return; }
    const recognition = new Speech(); recognition.lang = "sv-SE"; recognition.interimResults = false; recognition.continuous = true;
    recognition.onresult = (event) => setInput((current) => `${current}${current ? " " : ""}${event.results[event.results.length - 1][0].transcript}`);
    recognition.onend = () => setListening(false); recognition.onerror = () => { setListening(false); setNotice("Mikrofonen kunde inte startas."); };
    recognitionRef.current = recognition; recognition.start(); setListening(true);
  }

  function exportLearning() {
    if (!learningExamples.length) return;
    const corrections = learningExamples.map((example) => ({
      text: example.text,
      projectId: example.projectId,
      projectName: projects.find((project) => project.id === example.projectId)?.name || example.projectId,
      confirmedAt: example.confirmedAt,
    }));
    const projectRules = projects.map(({ id, name, description, countsAsRun }) => ({ id, name, description, countsAsRun: Boolean(countsAsRun) }));
    downloadFile(`tidskompassen-korrigeringar-${todayIso()}.json`, JSON.stringify({
      format: "tidskompassen-corrections",
      version: 2,
      exportedAt: new Date().toISOString(),
      purpose: "Bifoga filen till Codex för att granska korrigeringarna och föreslå hårdkodade projektregler.",
      projectRules,
      corrections,
    }, null, 2), "application/json");
  }

  function monthlyReportText(summaryOverride?: string) {
    const allocation = stats.filter((item) => item.hours > 0).map((item) => `${item.name}: ${round(item.hours)} h (${round(item.share)} %)`).join("\n");
    const details = groupDaysByWeek([...days].reverse()).map((week) => weeklyReportText(week, projects)).join("\n\n");
    const runExplanation = currentMonthlyText.runExplanation ? `\n\nFÖRKLARING – APP CORE RUN\n${currentMonthlyText.runExplanation}` : "";
    return `TIDSRAPPORT – ${monthLabel(selectedMonth).toLocaleUpperCase("sv-SE")}\n\nTotalt: ${round(totalHours)} timmar\n\nMÅNADSSAMMANFATTNING\n${summaryOverride || currentMonthlyText.summary || ""}\n\nFÖRDELNING PER PROJEKT\n${allocation}${runExplanation}\n\nVECKOVIS REDOGÖRELSE\n${details}\n`;
  }

  function downloadMonthlyReport() {
    if (!monthEntries.length || !currentMonthlyText.summary) return;
    downloadFile("Månad tidrapport.txt", monthlyReportText(), "text/plain;charset=utf-8");
  }

  async function confirmMonthReportDownload() {
    setReportPromptOpen(false);
    const summary = currentMonthlyText.summary || await generate("summary");
    if (summary) downloadFile("Månad tidrapport.txt", monthlyReportText(summary), "text/plain;charset=utf-8");
  }

  async function copyMonthlyReport() {
    if (!monthEntries.length || !currentMonthlyText.summary) return;
    try {
      await navigator.clipboard.writeText(monthlyReportText());
      setNotice("Rapporten är kopierad och kan klistras in direkt i Slack.");
    } catch {
      setNotice("Kunde inte kopiera rapporten. Försök igen eller ladda ner textfilen.");
    }
  }

  function clearAndRestart() {
    fetch("/api/data", { method: "DELETE" }).catch(() => undefined);
    setEntries([]);
    setProjects(defaultProjects);
    setRunLimit(DEFAULT_RUN_LIMIT);
    setLearningExamples([]);
    setMonthlyTexts({});
    setPreview(null);
    setEditingId(null);
    setInput("");
    setPromptHistory([]);
    setAiUsage(null);
    setSelectedMonth(monthKey());
    setResetArmed(false);
    setMonthDeleteArmed(false);
    setNotice("All användardata är raderad från databasen. Du kan börja om från början.");
  }

  function deleteSelectedMonth() {
    const deletedMonth = monthLabel(selectedMonth);
    setEntries((current) => current.filter((entry) => !entry.date.startsWith(selectedMonth)));
    setMonthlyTexts((current) => {
      const next = { ...current };
      delete next[selectedMonth];
      return next;
    });
    if (preview?.some((entry) => entry.date.startsWith(selectedMonth))) {
      setPreview(null);
      setEditingId(null);
      setAiUsage(null);
    }
    setMonthDeleteArmed(false);
    setNotice(`${deletedMonth.charAt(0).toLocaleUpperCase("sv-SE")}${deletedMonth.slice(1)} är raderad. Inlärningen och övriga månader finns kvar.`);
  }

  async function generate(kind: "summary" | "run-explanation"): Promise<string | null> {
    const runProjectIds = new Set(projects.filter((project) => project.countsAsRun).map((project) => project.id));
    const source = kind === "run-explanation" ? monthEntries.filter((entry) => runProjectIds.has(entry.projectId)) : monthEntries;
    if (!source.length) { setNotice("Det finns inga poster att sammanfatta."); return null; }
    setBusy(true); setNotice("");
    try {
      const response = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        kind, month: monthLabel(selectedMonth), runShareOfMonth, runOverLimit, runLimit, entries: source.map((entry) => ({ ...entry, project: projects.find((project) => project.id === entry.projectId)?.name || entry.projectId })),
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      const field = kind === "summary" ? "summary" : "runExplanation";
      setMonthlyTexts((current) => ({ ...current, [selectedMonth]: { ...current[selectedMonth], [field]: data.text, generatedAt: new Date().toISOString() } }));
      return data.text;
    } catch (error) { setNotice(error instanceof Error ? error.message : "Kunde inte generera texten."); return null; }
    finally { setBusy(false); }
  }

  async function generateStandup() {
    const source = standupDays.flatMap(([, dayEntries]) => dayEntries);
    if (!source.length) return;
      setBusy(true); setNotice(""); setStandupSummary(null);
    try {
      const monday = new Date(`${today}T00:00:00Z`).getUTCDay() === 1;
      const period = monday ? `Förra veckan, ${isoWeek(standupDateRange(today)[0]).label}` : `Igår, ${dayLabel(standupDateRange(today)[0])}`;
      const response = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        kind: "standup", month: period, entries: source.map((entry) => ({ ...entry, project: projects.find((project) => project.id === entry.projectId)?.name || entry.projectId })),
      }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setStandupSummary({ key: standupKey, text: data.text });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Kunde inte generera standup-redogörelsen."); }
    finally { setBusy(false); }
  }

  if (!loaded) return <div className="min-h-screen grid place-items-center text-[#66746d]">Öppnar din arbetsyta…</div>;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="hidden lg:flex sticky top-0 h-screen flex-col border-r border-[#dfe7dc] bg-white/85 p-5 backdrop-blur-xl">
        <Brand />
        <nav className="mt-10 space-y-1">
          <NavButton active={tab === "overview"} onClick={() => setTab("overview")} icon={<LayoutDashboard size={18} />}>Översikt</NavButton>
          <NavButton active={tab === "history"} onClick={() => setTab("history")} icon={<CalendarDays size={18} />}>Historik</NavButton>
          <NavButton active={tab === "projects"} onClick={() => setTab("projects")} icon={<Settings2 size={18} />}>Projekt</NavButton>
        </nav>
        <div className="mt-auto space-y-2">
          {developmentMode
            ? <div className="rounded-xl border border-[#34443a] bg-[#142019] px-3 py-2.5"><div className="flex items-center gap-3 text-sm font-medium text-[#c4d0c7]"><span className="size-2 rounded-full bg-[#65d39a]" /> Utvecklingsläge</div><p className="mt-1 pl-5 text-[11px] text-[#84948a]">Isolerad testdata</p></div>
            : <form action="/api/auth/logout" method="post"><button className="focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[#66746d] hover:bg-[#f1f5ef]"><LogOut size={17} /> Logga ut</button></form>}
        </div>
      </aside>

      <main className="min-w-0 pb-24 lg:pb-10">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#dfe7dc] bg-[#f4f7f1]/90 px-4 backdrop-blur-xl sm:px-8 lg:px-10">
          <div className="lg:hidden"><Brand compact /></div>
          <p className="hidden lg:block text-sm text-[#66746d]">Din personliga arbetsyta</p>
          <MonthPicker value={selectedMonth} onChange={shiftMonth} />
        </header>

        <div className="mx-auto max-w-6xl px-4 py-7 sm:px-8 lg:px-10 lg:py-10">
          {notice && <div role="status" className="mb-5 flex items-start justify-between gap-4 rounded-xl border border-[#dfe7dc] bg-white px-4 py-3 text-sm shadow-sm"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Stäng">×</button></div>}
          {dataLoading ? <DashboardSkeleton /> : <>
          {tab === "overview" && <>
            <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
              <div className="flex min-w-0 flex-col rounded-[1.75rem] bg-[#173f2d] p-6 text-white shadow-[0_18px_50px_rgba(23,63,45,.13)] sm:p-8">
                <div className="flex items-center justify-between"><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/75">AI-assistent</span><Sparkles size={20} className="text-[#c9f270]" /></div>
                <h1 className="mt-6 text-3xl font-semibold tracking-[-.04em] sm:text-4xl">Vad har du jobbat med?</h1>
                <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === "Enter") { event.preventDefault(); if (!busy && input.trim()) interpret(); } }} rows={4} placeholder="Exempel: Idag jobbade jag två timmar med loginbuggen och tre timmar med New Markets…" className="focus-ring mt-5 min-h-32 w-full flex-1 resize-none rounded-2xl border border-white/15 bg-white/10 p-4 text-base leading-7 text-white outline-none placeholder:text-white/40" />
                {promptHistory.length > 0 && <div className="mt-5 max-w-full space-y-2 overflow-hidden border-t border-white/10 pt-4"><p className="text-xs font-medium uppercase tracking-[.12em] text-white/45">Pågående konversation</p>{promptHistory.map((message, index) => <div key={`${index}-${message}`} className="flex min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-xl bg-white/10 px-3 py-2.5"><p className="min-w-0 flex-1 truncate text-sm text-white/75" title={message}>{message}</p><button onClick={() => { setInput(message); setPromptHistory((current) => current.filter((_, itemIndex) => itemIndex !== index)); }} className="focus-ring flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-[#c9f270]"><RotateCcw size={13} /> Ta tillbaka</button></div>)}</div>}
                <div className="mt-4 flex flex-wrap gap-3">
                  <button onClick={startVoice} className={`focus-ring flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold transition ${listening ? "bg-red-100 text-red-800" : "bg-white/10 hover:bg-white/15"}`}>{listening ? <Square size={16} fill="currentColor" /> : <Mic size={17} />}{listening ? "Stoppa" : "Prata"}</button>
                  <button onClick={interpret} disabled={busy || !input.trim()} className="focus-ring flex items-center gap-2 rounded-xl bg-[#c9f270] px-5 py-3 text-sm font-semibold text-[#173f2d] transition hover:bg-[#d9ff8c] disabled:opacity-45"><Sparkles size={17} />{busy ? "Arbetar…" : "Tolka med AI"}</button>
                  {preview && !previewModalOpen && <button onClick={() => { setPreviewError(""); setPreviewModalOpen(true); }} className="focus-ring flex items-center gap-2 rounded-xl border border-white/20 px-4 py-3 text-sm font-semibold text-white"><Check size={17} /> Visa bekräftelsen</button>}
                  <button onClick={manualEntry} className="focus-ring ml-auto flex items-center gap-2 rounded-xl px-3 py-3 text-sm text-white/70 hover:text-white"><Plus size={17} /> Lägg till manuellt</button>
                </div>
              </div>

              <div className="min-w-0 rounded-[1.75rem] border border-[#dfe7dc] bg-white p-6 shadow-sm sm:p-8 xl:col-start-2 xl:row-start-1">
                <p className="text-sm font-medium text-[#66746d] capitalize">{monthLabel(selectedMonth)}</p>
                <div className="mt-4 flex items-center justify-between border-b border-[#dfe7dc] pb-4"><span className="text-sm font-medium">Dagens rapportering</span><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${todayHours >= HOURS_PER_WEEKDAY ? "bg-emerald-100 text-emerald-800" : "bg-amber-50 text-amber-900"}`}>{todayHours >= HOURS_PER_WEEKDAY ? "Klart" : `${round(todayHours)} / ${HOURS_PER_WEEKDAY} h`}</span></div>
                <div className="mt-2 flex items-end gap-2"><strong className="text-5xl font-semibold tracking-[-.05em]">{round(totalHours)}</strong><span className="pb-1 text-[#66746d]">av {round(plannedMonthHours)} timmar</span></div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-[#edf2eb]"><div className="h-full rounded-full bg-[#176f4c]" style={{ width: `${Math.min(100, plannedMonthHours ? (totalHours / plannedMonthHours) * 100 : 0)}%` }} /></div>
                <p className="mt-2 text-xs text-[#66746d]">{monthWeekdays} vardagar × {HOURS_PER_WEEKDAY} h · {round(remainingMonthHours)} h kvar att logga</p>
                <div className="mt-7 space-y-4">
                  {stats.filter((item) => item.hours > 0).map((item) => <StatBar key={item.id} item={item} />)}
                </div>
              </div>
            </section>

            {standupDays.length > 0 && <section className="mt-5 rounded-[1.5rem] border border-[#364b70] bg-[#141d2b] p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4"><div><p className="flex items-center gap-2 text-sm font-semibold text-[#9abaff]"><Sparkles size={16} /> AI · INFÖR STANDUP</p><h2 className="mt-1 text-xl font-semibold">{new Date(`${today}T00:00:00Z`).getUTCDay() === 1 ? "Förra veckan" : "Gårdagens arbete"}</h2><p className="mt-1 text-sm text-[#aab8c8]">Skapa en kort redogörelse utifrån dina loggade poster.</p></div><button onClick={generateStandup} disabled={busy} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[#7ca8ff] px-3 py-2 text-sm font-semibold text-[#111a29] hover:bg-[#a0c0ff] disabled:cursor-wait disabled:opacity-60"><Sparkles size={15} />{busy ? "AI sammanfattar…" : currentStandupSummary ? "Generera igen" : "Generera standup-redogörelse"}</button></div>
              {currentStandupSummary && <div className="mt-4 rounded-xl border border-[#364b70] bg-[#1b2739] p-4"><p className="whitespace-pre-line text-sm leading-6 text-[#e4ecfa]">{currentStandupSummary}</p><button onClick={async () => { try { await navigator.clipboard.writeText(currentStandupSummary); setStandupCopied(true); window.setTimeout(() => setStandupCopied(false), 1800); } catch { setNotice("Kunde inte kopiera standup-redogörelsen. Tillåt urklipp i webbläsaren och försök igen."); } }} className="focus-ring mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#9abaff]">{standupCopied ? <Check size={15} /> : <Copy size={15} />}{standupCopied ? "Kopierad" : "Kopiera redogörelsen"}</button></div>}
            </section>}

            <section className="mt-5">
              {selectedMonth === monthKey() && <div className="rounded-[1.5rem] border border-[#dfe7dc] bg-white p-5 shadow-sm"><div className="flex items-center justify-between"><div><p className="text-sm text-[#66746d]">Att rapportera</p><h2 className="mt-1 text-xl font-semibold">Ej färdigrapporterade vardagar</h2></div><CalendarDays className="text-[#65d39a]" size={20} /></div>{incompleteWeekdays.length === 0 ? <p className="mt-4 text-sm text-[#65d39a]">Alla vardagar hittills är rapporterade till 100 %.</p> : <div className="mt-4 flex flex-wrap gap-2">{incompleteWeekdays.map((item) => <span key={item.date} className="rounded-lg bg-[#f7f9f5] px-2.5 py-1.5 text-xs text-[#66746d]">{dayLabel(item.date)} · {isoWeek(item.date).label} · <strong className={item.hours > 0 ? "text-amber-300" : "text-[#aab8ae]"}>{item.percent} % rapporterat</strong></span>)}</div>}</div>}
            </section>

            <section className="mt-7">
              <div className={`rounded-[1.5rem] border p-6 shadow-sm ${runOverLimit ? "border-red-200 bg-red-50" : "border-[#dfe7dc] bg-white"}`}>
                <div className="flex items-start justify-between gap-3"><div><p className="text-sm text-[#66746d]">App Core – Run av hela månaden</p><h2 className="mt-1 text-3xl font-semibold">{round(runShareOfMonth)} %</h2><p className="mt-1 text-xs text-[#66746d]">{round(runHours)} av maximalt {round(runBudgetHours)} h</p></div><span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${runOverLimit ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-800"}`}>{runOverLimit ? "Över budget" : "Inom budget"}</span></div>
                <div className="mt-5 h-2 overflow-hidden rounded-full bg-black/5"><div className={`h-full rounded-full ${runOverLimit ? "bg-red-600" : "bg-[#176f4c]"}`} style={{ width: `${Math.min(100, runBudgetHours ? (runHours / runBudgetHours) * 100 : 0)}%` }} /></div>
                <div className="mt-3 rounded-xl bg-black/[.035] p-3 text-sm"><strong className={runOverLimit ? "text-red-700" : "text-[#176f4c]"}>{runOverLimit ? `${round(Math.abs(remainingRunHours))} h över Run-riktlinjen` : `${round(remainingRunHours)} h Run kvar till riktlinjen`}</strong><p className="mt-1 text-xs leading-5 text-[#66746d]">Totalt återstår {round(remainingMonthHours)} h att logga i månaden. Run-riktlinjen är {runLimit} % av {round(plannedMonthHours)} h och blockerar aldrig rapportering.</p></div>
                {runAdvice && <div className={`mt-4 rounded-xl p-4 text-sm leading-6 ${runOverLimit ? "bg-red-100 text-red-800" : "bg-amber-50 text-amber-900"}`}><p className="font-semibold">Run-varning</p><p className="mt-1">{runAdvice}</p></div>}
                <button onClick={() => generate("run-explanation")} disabled={busy || !runHours} className="focus-ring mt-5 flex items-center gap-2 text-sm font-semibold text-[#176f4c] disabled:opacity-40"><Sparkles size={16} /> Generera förklaring</button>
                {currentMonthlyText.runExplanation && <div className="mt-4 rounded-xl bg-white/70 p-4 text-sm leading-6"><p className="whitespace-pre-line">{currentMonthlyText.runExplanation}</p><button onClick={() => navigator.clipboard.writeText(currentMonthlyText.runExplanation || "")} className="focus-ring mt-3 flex items-center gap-2 font-semibold text-[#176f4c]"><Copy size={14} /> Kopiera</button></div>}
              </div>
            </section>

            <section className="mt-5 rounded-[1.5rem] border border-[#dfe7dc] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm text-[#66746d]">Redogörelse för månaden</p><h2 className="mt-1 text-xl font-semibold">Månadssammanfattning</h2></div><div className="flex flex-wrap gap-2"><button onClick={() => generate("summary")} disabled={busy || !monthEntries.length} className="focus-ring flex items-center gap-2 rounded-xl border border-[#ccd8ce] px-4 py-2.5 text-sm font-semibold hover:bg-[#f4f7f1] disabled:opacity-40"><FileText size={16} /> {currentMonthlyText.summary ? "Generera om" : "Generera"}</button><button onClick={copyMonthlyReport} disabled={!monthEntries.length || !currentMonthlyText.summary} className="focus-ring flex items-center gap-2 rounded-xl border border-[#ccd8ce] px-4 py-2.5 text-sm font-semibold text-[#176f4c] disabled:cursor-not-allowed disabled:opacity-35"><Copy size={16} /> Kopiera för Slack</button><button onClick={downloadMonthlyReport} disabled={!monthEntries.length || !currentMonthlyText.summary} className="focus-ring flex items-center gap-2 rounded-xl bg-[#176f4c] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-35"><FileDown size={16} /> Ladda ner hela rapporten</button></div></div>
              {currentMonthlyText.summary ? <div className="mt-5 rounded-xl bg-[#f4f7f1] p-5 leading-7"><p className="whitespace-pre-line">{currentMonthlyText.summary}</p><div className="mt-4 flex flex-wrap items-center gap-4"><button onClick={() => navigator.clipboard.writeText(currentMonthlyText.summary || "")} className="focus-ring flex items-center gap-2 text-sm font-semibold text-[#176f4c]"><Copy size={15} /> Kopiera sammanfattning</button><span className="text-xs text-[#66746d]">Textfilen innehåller sammanfattning, projektfördelning och alla poster dag för dag.</span></div></div> : <p className="mt-5 text-sm leading-6 text-[#66746d]">Generera först sammanfattningen. Därefter blir knapparna för rapporten aktiva.</p>}
            </section>
          </>}

          {tab === "history" && <History days={historyDays} projects={projects} selectedMonth={selectedMonth} onEdit={editEntry} onDelete={(id) => setEntries((current) => current.filter((entry) => entry.id !== id))} onAdd={manualEntry} />}
          {tab === "projects" && <Projects projects={projects} runLimit={runLimit} learningExamples={learningExamples} selectedMonth={selectedMonth} hasSelectedMonthData={hasSelectedMonthData} monthDeleteArmed={monthDeleteArmed} hasData={hasData} resetArmed={resetArmed} onProjectsChange={setProjects} onRunLimitChange={setRunLimit} onDeleteLearning={(id) => setLearningExamples((current) => current.filter((item) => item.id !== id))} onClearLearning={() => { if (window.confirm("Radera alla projektkorrigeringar från Turso?")) { setLearningExamples([]); setNotice("Alla projektkorrigeringar är raderade från Turso."); } }} onExportLearning={exportLearning} onArmMonthDelete={() => setMonthDeleteArmed(true)} onCancelMonthDelete={() => setMonthDeleteArmed(false)} onConfirmMonthDelete={deleteSelectedMonth} onArmReset={() => setResetArmed(true)} onCancelReset={() => setResetArmed(false)} onConfirmReset={clearAndRestart} />}
          </>}
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 border-t border-[#dfe7dc] bg-white/95 px-3 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden">
        <MobileNav active={tab === "overview"} onClick={() => setTab("overview")} icon={<LayoutDashboard size={20} />}>Översikt</MobileNav>
        <MobileNav active={tab === "history"} onClick={() => setTab("history")} icon={<CalendarDays size={20} />}>Historik</MobileNav>
        <MobileNav active={tab === "projects"} onClick={() => setTab("projects")} icon={<Settings2 size={20} />}>Projekt</MobileNav>
      </nav>
      {(interpreting || (preview && previewModalOpen)) && <div className="fixed inset-0 z-[60] grid place-items-center overflow-y-auto bg-black/70 p-3 backdrop-blur-sm sm:p-6">
        <div role="dialog" aria-modal="true" aria-labelledby={interpreting ? undefined : "preview-dialog-title"} aria-label={interpreting ? "AI tolkar din tidrapport" : undefined} className="w-full max-w-5xl">
          {interpreting
            ? <PreviewSkeleton />
            : preview && <PreviewCard entries={preview} projects={projects} editing={Boolean(editingId)} usage={aiUsage} runWarning={previewRunWarning} error={previewError} saving={previewSaving} onChange={(next) => { setPreview(next); setPreviewError(""); }} onRefine={() => { setPreviewError(""); setPreviewModalOpen(false); }} onCancel={() => { setPreview(null); setPreviewModalOpen(false); setPreviewError(""); setEditingId(null); }} onSave={savePreview} />}
        </div>
      </div>}
      {reportPromptOpen && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="report-prompt-title"><div className="w-full max-w-md rounded-2xl border border-[#34443a] bg-[#18221d] p-6 shadow-2xl"><h2 id="report-prompt-title" className="text-xl font-semibold">Månadens rapport är redo</h2><p className="mt-3 text-sm leading-6 text-[#aab8ae]">Det är sista vardagen i månaden. Vill du generera en sammanfattning och ladda ner hela tidrapporten?</p><div className="mt-6 flex justify-end gap-3"><button onClick={() => setReportPromptOpen(false)} className="focus-ring rounded-xl px-4 py-2.5 text-sm font-semibold text-[#aab8ae]">Inte nu</button><button onClick={confirmMonthReportDownload} disabled={busy} className="focus-ring rounded-xl bg-[#c9f270] px-4 py-2.5 text-sm font-semibold text-[#173f2d] disabled:opacity-50">Ja, generera och ladda ner</button></div></div></div>}
    </div>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return <div className="flex items-center gap-3 font-semibold tracking-tight"><span className={`grid place-items-center rounded-xl bg-[#173f2d] text-[#c9f270] ${compact ? "size-9" : "size-10"}`}><Clock3 size={compact ? 18 : 20} /></span>{!compact && "Tidskompassen"}</div>;
}

function MonthPicker({ value, onChange }: { value: string; onChange: (delta: number) => void }) {
  return <div className="flex items-center gap-1 rounded-xl border border-[#dfe7dc] bg-white p-1 shadow-sm"><button onClick={() => onChange(-1)} aria-label="Föregående månad" className="focus-ring grid size-8 place-items-center rounded-lg hover:bg-[#f1f5ef]"><ChevronLeft size={17} /></button><span className="min-w-28 text-center text-sm font-semibold capitalize sm:min-w-36">{monthLabel(value)}</span><button onClick={() => onChange(1)} aria-label="Nästa månad" className="focus-ring grid size-8 place-items-center rounded-lg hover:bg-[#f1f5ef]"><ChevronRight size={17} /></button></div>;
}

function NavButton({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return <button onClick={onClick} className={`focus-ring flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${active ? "bg-[#eaf4e8] text-[#176f4c]" : "nav-hover text-[#66746d]"}`}>{icon}{children}</button>;
}
function MobileNav({ active, onClick, icon, children }: { active: boolean; onClick: () => void; icon: React.ReactNode; children: React.ReactNode }) {
  return <button onClick={onClick} className={`focus-ring flex flex-col items-center gap-1 rounded-lg py-1 text-[11px] font-medium ${active ? "text-[#176f4c]" : "text-[#7b8982]"}`}>{icon}{children}</button>;
}

function StatBar({ item }: { item: Project & { hours: number; share: number } }) {
  return <div><div className="mb-1.5 flex items-center justify-between text-sm"><span>{item.name}</span><span className="text-[#66746d]"><strong className="text-[#17231d]">{round(item.hours)} h</strong> · {round(item.share)} %</span></div><div className="h-2 overflow-hidden rounded-full bg-[#edf2eb]"><div className="h-full rounded-full transition-all" style={{ width: `${item.share}%`, background: item.color }} /></div></div>;
}

function PreviewCard({ entries, projects, editing, usage, runWarning, error, saving, onChange, onRefine, onCancel, onSave }: { entries: PreviewEntry[]; projects: Project[]; editing: boolean; usage: AiUsage | null; runWarning: string | null; error: string; saving: boolean; onChange: (entries: PreviewEntry[]) => void; onRefine: () => void; onCancel: () => void; onSave: () => Promise<void> }) {
  const total = entries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  const update = (index: number, patch: Partial<InterpretedEntry>) => onChange(entries.map((entry, itemIndex) => itemIndex === index ? { ...entry, ...patch } : entry));
  const canSaveCorrection = entries.some((entry) => Boolean(entry.suggestedProjectId));
  return <section className="max-h-[calc(100vh-1.5rem)] min-w-0 max-w-full overflow-y-auto animate-rise rounded-[1.5rem] border border-[#b8d7c4] bg-white p-5 shadow-2xl sm:max-h-[calc(100vh-3rem)] sm:p-7">
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="flex items-center gap-2 text-sm font-medium text-[#176f4c]"><Brain size={16} /> Kontrollera och lär Tidskompassen</p>
        <h2 id="preview-dialog-title" className="mt-1 text-2xl font-semibold tracking-[-.025em]">Stämmer det här?</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-[#66746d]">Ändra projekt, datum, tid eller beskrivning om något är fel. {canSaveCorrection ? "Om du ändrar AI:ns projektval sparas korrigeringen när du bekräftar." : "Posten sparas först när du bekräftar."}</p>
      </div>
      <div className="shrink-0 text-right"><span className="inline-block rounded-full bg-[#eaf4e8] px-3 py-1 text-sm font-semibold">{round(total)} h</span>{usage && <div className="mt-2"><p className="text-xs font-semibold text-[#176f4c]">AI-kostnad: {usage.estimatedCostUsd === null ? "pris saknas" : `≈ ${formatUsd(usage.estimatedCostUsd)}`}</p><p className="mt-0.5 text-[11px] text-[#7b8982]">{usage.calls} {usage.calls === 1 ? "anrop" : "anrop"} · {usage.inputTokens} in / {usage.outputTokens} ut · {usage.model}</p></div>}</div>
    </div>
    {runWarning && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><p className="font-semibold">Run-varning</p><p className="mt-1">{runWarning}</p></div>}
    {error && <div role="alert" className="mt-5 rounded-xl border border-red-300 bg-red-50 p-4 text-sm font-medium text-red-800">{error}</div>}
    <div className="mt-5 min-w-0 space-y-4">{entries.map((entry, index) => <div key={index} className="grid min-w-0 max-w-full gap-3 overflow-hidden rounded-xl bg-[#f7f9f5] p-4 sm:grid-cols-[150px_minmax(0,1fr)_90px_auto]">
      <input disabled={saving} aria-label="Datum" type="date" value={entry.date} onChange={(event) => update(index, { date: event.target.value })} className="focus-ring h-10 min-w-0 w-full rounded-lg border border-[#d7e0d7] bg-white px-3 text-sm disabled:opacity-60" />
      <select disabled={saving} aria-label="Projekt" value={entry.projectId} onChange={(event) => update(index, { projectId: event.target.value })} className="focus-ring h-10 min-w-0 w-full rounded-lg border border-[#d7e0d7] bg-white px-3 text-sm disabled:opacity-60">{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
      <input disabled={saving} aria-label="Timmar" type="number" min="0.5" max="24" step="0.5" value={entry.hours} onChange={(event) => update(index, { hours: Number(event.target.value) })} onBlur={() => { if (Number.isFinite(entry.hours) && entry.hours > 0) update(index, { hours: roundToHalfHour(entry.hours) }); }} className="focus-ring h-10 min-w-0 w-full rounded-lg border border-[#d7e0d7] bg-white px-3 text-sm disabled:opacity-60" />
      <button disabled={saving} onClick={() => onChange(entries.filter((_, itemIndex) => itemIndex !== index))} aria-label="Ta bort rad" className="focus-ring grid size-10 place-items-center rounded-lg text-[#66746d] hover:bg-red-50 hover:text-red-700 disabled:opacity-50"><Trash2 size={16} /></button>
      <input disabled={saving} aria-label="Beskrivning" value={entry.description} onChange={(event) => update(index, { description: event.target.value })} placeholder="Vad gjorde du?" className="focus-ring h-10 min-w-0 w-full rounded-lg border border-[#d7e0d7] bg-white px-3 text-sm disabled:opacity-60 sm:col-span-4" />
    </div>)}</div>
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <span className="text-xs text-[#66746d]">{editing ? "Din ändring ersätter den tidigare posten efter bekräftelse." : "Inget sparas utan din bekräftelse."}</span>
      <div className="flex flex-wrap justify-end gap-2"><button disabled={saving} onClick={onRefine} className="focus-ring rounded-xl border border-[#4a5e50] px-4 py-2.5 text-sm font-semibold text-[#65d39a] disabled:opacity-50">Fortsätt beskriva</button><button disabled={saving} onClick={onCancel} className="focus-ring rounded-xl px-4 py-2.5 text-sm font-semibold text-[#66746d] disabled:opacity-50">Avbryt</button><button disabled={saving} onClick={onSave} className="focus-ring flex min-w-36 items-center justify-center gap-2 rounded-xl bg-[#176f4c] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-60">{saving ? <span className="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white" /> : <Check size={17} />}{saving ? "Sparar…" : "Ja, bekräfta"}</button></div>
    </div>
  </section>;
}

function PreviewSkeleton() {
  return <section role="status" aria-live="polite" aria-busy="true" className="max-h-[calc(100vh-1.5rem)] w-full overflow-hidden rounded-[1.5rem] border border-[#34443a] bg-[#18221d] p-5 shadow-2xl sm:max-h-[calc(100vh-3rem)] sm:p-7">
    <span className="sr-only">AI tolkar din text och förbereder bekräftelsen…</span>
    <div className="animate-pulse">
      <div className="flex items-start justify-between gap-6"><div className="min-w-0 flex-1"><SkeletonLine className="h-4 w-52 max-w-[70%]" /><SkeletonLine className="mt-3 h-8 w-64 max-w-[85%]" /><SkeletonLine className="mt-4 h-3 w-full max-w-xl" /><SkeletonLine className="mt-2 h-3 w-4/5 max-w-lg" /></div><SkeletonLine className="h-8 w-16 shrink-0" /></div>
      <div className="mt-6 space-y-4">{[0, 1].map((row) => <div key={row} className="rounded-xl bg-[#202d25] p-4"><div className="grid gap-3 sm:grid-cols-[150px_minmax(0,1fr)_90px_40px]"><SkeletonLine className="h-10 w-full rounded-lg" /><SkeletonLine className="h-10 w-full rounded-lg" /><SkeletonLine className="h-10 w-full rounded-lg" /><SkeletonLine className="h-10 w-10 rounded-lg" /></div><SkeletonLine className="mt-3 h-10 w-full rounded-lg" /></div>)}</div>
      <div className="mt-6 flex justify-end gap-3"><SkeletonLine className="h-10 w-28 rounded-xl" /><SkeletonLine className="h-10 w-36 rounded-xl" /></div>
    </div>
  </section>;
}

function SkeletonLine({ className = "" }: { className?: string }) {
  return <span className={`block rounded-full bg-[#304037] ${className}`} />;
}

function DashboardSkeleton() {
  return <div role="status" aria-live="polite" aria-busy="true" className="animate-pulse">
    <span className="sr-only">Hämtar din tidrapport från databasen…</span>
    <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(280px,.65fr)]">
      <div className="min-h-[330px] rounded-[1.75rem] bg-[#173f2d] p-6 shadow-[0_18px_50px_rgba(23,63,45,.13)] sm:p-8">
        <SkeletonLine className="h-6 w-24 bg-[#315b46]" />
        <SkeletonLine className="mt-8 h-9 w-72 max-w-[80%] bg-[#315b46]" />
        <div className="mt-6 h-32 rounded-2xl bg-[#315b46]" />
        <div className="mt-5 flex gap-3"><SkeletonLine className="h-11 w-24 bg-[#315b46]" /><SkeletonLine className="h-11 w-36 bg-[#315b46]" /></div>
      </div>
      <div className="min-h-[330px] rounded-[1.75rem] border border-[#34443a] bg-[#18221d] p-6 shadow-sm sm:p-8">
        <SkeletonLine className="h-4 w-28" />
        <div className="mt-7 flex items-end gap-3"><SkeletonLine className="h-14 w-20" /><SkeletonLine className="mb-1 h-4 w-28" /></div>
        <SkeletonLine className="mt-5 h-2 w-full" />
        <SkeletonLine className="mt-3 h-3 w-52 max-w-full" />
        <div className="mt-8 space-y-5">{["w-full", "w-4/5", "w-3/5"].map((width) => <div key={width}><div className="flex justify-between"><SkeletonLine className={`h-4 ${width}`} /><SkeletonLine className="ml-6 h-4 w-12 shrink-0" /></div><SkeletonLine className="mt-2 h-2 w-full" /></div>)}</div>
      </div>
    </section>
    <section className="mt-5 rounded-[1.5rem] border border-[#34443a] bg-[#18221d] p-5 shadow-sm">
      <div className="flex items-center justify-between"><div className="space-y-2"><SkeletonLine className="h-3 w-24" /><SkeletonLine className="h-6 w-64 max-w-[70vw]" /></div><span className="size-5 rounded-md bg-[#304037]" /></div>
      <div className="mt-5 flex flex-wrap gap-2">{[96, 128, 112, 144].map((width) => <span key={width} className="block h-8 rounded-full bg-[#304037]" style={{ width }} />)}</div>
    </section>
    <section className="mt-7 grid gap-5 lg:grid-cols-2">
      {[0, 1].map((item) => <div key={item} className="min-h-52 rounded-[1.5rem] border border-[#34443a] bg-[#18221d] p-6 shadow-sm"><div className="flex justify-between gap-4"><div className="space-y-3"><SkeletonLine className="h-4 w-44" /><SkeletonLine className="h-8 w-24" /></div><SkeletonLine className="h-7 w-24" /></div><SkeletonLine className="mt-8 h-2 w-full" /><SkeletonLine className="mt-6 h-4 w-3/4" /><SkeletonLine className="mt-3 h-4 w-1/2" /></div>)}
    </section>
  </div>;
}

function EmptyState() { return <div className="mt-7 rounded-xl bg-[#f7f9f5] p-5 text-center"><Clock3 className="mx-auto text-[#91a098]" size={22} /><p className="mt-2 text-sm font-medium">Inga timmar loggade ännu</p><p className="mt-1 text-xs text-[#66746d]">Beskriv din arbetsdag ovan för att börja.</p></div>; }

function History({ days, projects, selectedMonth, onEdit, onDelete, onAdd }: { days: DayGroup[]; projects: Project[]; selectedMonth: string; onEdit: (entry: WorkEntry) => void; onDelete: (id: string) => void; onAdd: () => void }) {
  const weeks = groupDaysByWeek(days);
  const [selectedWeekKey, setSelectedWeekKey] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState("all");
  const [copiedProjectId, setCopiedProjectId] = useState<string | null>(null);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [copyError, setCopyError] = useState("");
  const activeWeek = weeks.find((week) => week.key === selectedWeekKey) || weeks[0];
  const weekdays = activeWeek ? weekdaysForWeek(activeWeek) : [];
  const weekEntries = activeWeek?.days.flatMap(([, dayEntries]) => dayEntries) || [];
  const matrixProjects = selectedProjectId === "all"
    ? projects.filter((project) => weekEntries.some((entry) => entry.projectId === project.id))
    : projects.filter((project) => project.id === selectedProjectId);
  const detailDays = (activeWeek?.days || []).map(([date, entries]) => [
    date,
    selectedProjectId === "all" ? entries : entries.filter((entry) => entry.projectId === selectedProjectId),
  ] as DayGroup).filter(([, entries]) => entries.length > 0);
  const hoursFor = (projectId: string, date: string) => weekEntries
    .filter((entry) => entry.projectId === projectId && entry.date === date)
    .reduce((sum, entry) => sum + entry.hours, 0);
  const visibleHours = matrixProjects.reduce((total, project) => total + weekdays.reduce((sum, date) => sum + hoursFor(project.id, date), 0), 0);

  return <section className="animate-rise">
    <div className="flex items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#176f4c]">Vecka för vecka</p><h1 className="mt-1 text-3xl font-semibold tracking-[-.04em]">Historik</h1><p className="mt-2 text-sm text-[#66746d]">Välj vecka och projekt. Hela veckan visas även när den går över ett månadsskifte.</p></div><button onClick={onAdd} className="focus-ring flex shrink-0 items-center gap-2 rounded-xl bg-[#176f4c] px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} /> Ny post</button></div>
    {weeks.length === 0 ? <div className="mt-7 rounded-[1.5rem] border border-[#dfe7dc] bg-white p-8"><EmptyState /></div> : <>
      <section className="mt-6 rounded-[1.5rem] border border-[#dfe7dc] bg-white p-4 shadow-sm sm:p-6">
        <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-[#aab8ae]">Projekt<select value={selectedProjectId} onChange={(event) => setSelectedProjectId(event.target.value)} className="focus-ring mt-1.5 h-11 w-full rounded-xl border border-[#4a5e50] bg-[#202d25] px-3 text-sm font-medium"><option value="all">Alla rapporterade projekt</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
            <label className="text-xs font-semibold text-[#aab8ae]">Vecka<select value={activeWeek?.key || ""} onChange={(event) => setSelectedWeekKey(event.target.value)} className="focus-ring mt-1.5 h-11 w-full rounded-xl border border-[#4a5e50] bg-[#202d25] px-3 text-sm font-medium">{weeks.map((week) => <option key={week.key} value={week.key}>{week.label} · {round(week.hours)} h</option>)}</select></label>
        </div>
        <div className="mt-5 overflow-x-auto rounded-xl border border-[#34443a]">
          <table className="w-full min-w-[850px] border-collapse text-sm">
            <thead className="bg-[#202d25] text-left text-xs text-[#aab8ae]"><tr><th className="px-4 py-3 font-semibold">Projekt</th>{weekdays.map((date) => <th key={date} className="px-3 py-3 text-center font-semibold">{shortDayLabel(date)}</th>)}<th className="px-4 py-3 text-right font-semibold">Totalt</th><th className="px-4 py-3"><span className="sr-only">Kopiera</span></th></tr></thead>
            <tbody className="divide-y divide-[#34443a]">{matrixProjects.map((project) => {
              const projectHours = weekdays.reduce((sum, date) => sum + hoursFor(project.id, date), 0);
              return <tr key={project.id} className="hover:bg-[#202d25]">
                <th className="px-4 py-3 text-left font-semibold"><span className="mr-2 inline-block size-2 rounded-full" style={{ background: project.color }} />{project.name}</th>
                {weekdays.map((date) => {
                  const hours = hoursFor(project.id, date);
                  const cellKey = `${project.id}-${date}`;
                  return <td key={date} className="px-1 py-1 text-center tabular-nums"><button onClick={async () => { await navigator.clipboard.writeText(hypergeneHours(hours)); setCopiedCellKey(cellKey); window.setTimeout(() => setCopiedCellKey((current) => current === cellKey ? null : current), 1500); }} aria-label={`Kopiera ${hypergeneHours(hours)} timmar för ${shortDayLabel(date)}`} title="Kopiera endast denna dags värde" className={`focus-ring inline-flex min-w-12 items-center justify-center gap-1 rounded-lg px-3 py-2 font-semibold transition hover:bg-[#304037] ${hours ? "text-[#edf4ee]" : "text-[#66746d]"}`}>{copiedCellKey === cellKey && <Check size={13} className="text-[#65d39a]" />}{hypergeneHours(hours)}</button></td>;
                })}
                <td className="px-4 py-3 text-right font-bold tabular-nums">{round(projectHours)} h</td>
                <td className="px-3 py-2 text-right"><button onClick={async () => { if (!activeWeek) return; try { await copyHypergeneWeek(activeWeek, project.id, selectedMonth, project.name); setCopyError(""); setCopiedProjectId(project.id); window.setTimeout(() => setCopiedProjectId((current) => current === project.id ? null : current), 1800); } catch { setCopyError("Kunde inte kopiera veckan. Tillåt urklipp i webbläsaren och försök igen."); } }} aria-label={`Kopiera ${project.name} för ${activeWeek?.label || "vald vecka"}`} className="focus-ring inline-flex min-w-32 items-center justify-center gap-2 rounded-lg border border-[#4a5e50] px-3 py-2 text-xs font-semibold text-[#65d39a] hover:bg-[#26372c]">{copiedProjectId === project.id ? <Check size={14} /> : <Copy size={14} />}{copiedProjectId === project.id ? "Veckan kopierad" : "Kopiera veckan"}</button></td>
              </tr>;
            })}</tbody>
            <tfoot className="border-t border-[#4a5e50] bg-[#142019]"><tr><th className="px-4 py-3 text-left font-semibold">Totalt</th>{weekdays.map((date) => <td key={date} className="px-3 py-3 text-center font-semibold tabular-nums">{round(matrixProjects.reduce((sum, project) => sum + hoursFor(project.id, date), 0))} h</td>)}<td className="px-4 py-3 text-right font-bold tabular-nums text-[#65d39a]">{round(visibleHours)} h</td><td /></tr></tfoot>
          </table>
        </div>
        {copyError && <p role="alert" className="mt-3 text-sm text-amber-200">{copyError}</p>}
        <p className="mt-3 text-sm leading-6 text-[#aab8ae]">Kopiera veckan använder bokmärkeshjälpen i Hypergene. Aktivera bokmärket där, välj första synliga vardagscellen i rätt aktivitetsrad och klistra in en gång. Tomma dagar och dagar utanför vald månad hoppas över. Du kan också klicka på ett enskilt timvärde för vanlig kopiering.</p>
        <HypergeneBookmarklet />
      </section>

      <section className="mt-6"><div className="mb-3 flex items-center justify-between px-1"><div><p className="text-sm font-medium text-[#176f4c]">Underlag</p><h2 className="mt-0.5 text-xl font-semibold">Detaljer för {activeWeek?.label.toLocaleLowerCase("sv-SE")}</h2></div><strong className="text-sm">{round(visibleHours)} h</strong></div>
        {detailDays.length === 0 ? <div className="rounded-2xl border border-[#dfe7dc] bg-white p-5 text-sm text-[#66746d]">Inga poster för det valda projektet den här veckan.</div> : <div className="space-y-2">{detailDays.map(([date, dayEntries]) => <article key={date} className="rounded-2xl border border-[#dfe7dc] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between"><h3 className="font-semibold capitalize">{dayLabel(date)}</h3><strong>{round(dayEntries.reduce((sum, entry) => sum + entry.hours, 0))} h</strong></div><div className="mt-2 divide-y divide-[#edf1eb]">{dayEntries.map((entry) => { const project = projects.find((item) => item.id === entry.projectId); return <div key={entry.id} className="flex items-start gap-2 py-2.5"><span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: project?.color || "#999" }} /><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><p className="text-sm font-semibold">{project?.name || entry.projectId}</p><strong className="shrink-0 text-sm">{round(entry.hours)} h</strong></div><p className="mt-0.5 text-sm leading-5 text-[#66746d]"><span className="font-medium text-[#4d5c54]">Kort:</span> {entry.description}</p></div><div className="flex shrink-0"><button onClick={() => onEdit(entry)} aria-label="Redigera" className="focus-ring grid size-8 place-items-center rounded-lg text-[#66746d] hover:bg-[#f1f5ef]"><Pencil size={14} /></button><button onClick={() => onDelete(entry.id)} aria-label="Ta bort" className="focus-ring grid size-8 place-items-center rounded-lg text-[#66746d] hover:bg-red-50 hover:text-red-700"><Trash2 size={14} /></button></div></div>; })}</div></article>)}</div>}
      </section>
    </>}
  </section>;
}

function Projects({ projects, runLimit, learningExamples, selectedMonth, hasSelectedMonthData, monthDeleteArmed, hasData, resetArmed, onProjectsChange, onRunLimitChange, onDeleteLearning, onClearLearning, onExportLearning, onArmMonthDelete, onCancelMonthDelete, onConfirmMonthDelete, onArmReset, onCancelReset, onConfirmReset }: {
  projects: Project[]; runLimit: number; learningExamples: LearningExample[]; selectedMonth: string; hasSelectedMonthData: boolean; monthDeleteArmed: boolean; hasData: boolean; resetArmed: boolean;
  onProjectsChange: (projects: Project[]) => void; onRunLimitChange: (limit: number) => void;
  onDeleteLearning: (id: string) => void; onClearLearning: () => void; onExportLearning: () => void;
  onArmMonthDelete: () => void; onCancelMonthDelete: () => void; onConfirmMonthDelete: () => void; onArmReset: () => void; onCancelReset: () => void; onConfirmReset: () => void;
}) {
  const [draft, setDraft] = useState<Project | null>(null);
  const [projectError, setProjectError] = useState("");
  const saveProject = () => {
    if (!draft?.name.trim() || !draft.description.trim()) {
      setProjectError("Fyll i både projektnamn och en beskrivning som AI:n kan använda.");
      return;
    }
    const normalized = { ...draft, name: draft.name.trim(), description: draft.description.trim() };
    onProjectsChange(projects.some((project) => project.id === normalized.id)
      ? projects.map((project) => project.id === normalized.id ? normalized : project)
      : [...projects, normalized]);
    setDraft(null);
    setProjectError("");
  };
  return <section className="animate-rise">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-medium text-[#176f4c]">Regler för klassificering</p><h1 className="mt-1 text-3xl font-semibold tracking-[-.04em]">Projekt och inställningar</h1><p className="mt-2 max-w-2xl text-[#66746d]">Namn och beskrivningar skickas med till AI:n varje gång den tolkar din arbetsdag.</p></div><button onClick={() => { setDraft({ id: `project-${uid()}`, name: "", description: "", color: "#65d39a", countsAsRun: false }); setProjectError(""); }} className="focus-ring flex items-center gap-2 rounded-xl bg-[#176f4c] px-4 py-2.5 text-sm font-semibold text-white"><Plus size={17} /> Lägg till projekt</button></div>
    <div className="mt-7 rounded-[1.5rem] border border-[#dfe7dc] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-5"><div><h2 className="font-semibold">Run-riktlinje</h2><p className="mt-1 max-w-xl text-sm leading-6 text-[#66746d]">Appen varnar när Run passerar gränsen, men du kan alltid bekräfta och spara tiden. Max 7,5 timmar per vardag fortsätter att vara en fast spärr.</p></div><label className="text-sm font-semibold">Andel Run<div className="mt-1 flex items-center gap-2"><input aria-label="Run-riktlinje i procent" type="number" min="0" max="100" step="1" value={runLimit} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) onRunLimitChange(Math.min(100, Math.max(0, value))); }} className="focus-ring h-11 w-24 rounded-xl border border-[#ccd8ce] bg-white px-3 text-base" /><span>%</span></div></label></div>
    </div>
    {draft && <div className="mt-5 rounded-[1.5rem] border border-[#8ab89b] bg-white p-6 shadow-sm"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{projects.some((project) => project.id === draft.id) ? "Redigera projekt" : "Nytt projekt"}</h2><button onClick={() => { setDraft(null); setProjectError(""); }} className="focus-ring text-sm font-semibold text-[#66746d]">Avbryt</button></div>{projectError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-medium text-red-800">{projectError}</p>}<div className="mt-5 grid gap-4 sm:grid-cols-[1fr_110px]"><label className="text-sm font-semibold">Projektnamn<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Exempel: Ny marknad" className="focus-ring mt-1.5 h-11 w-full rounded-xl border border-[#ccd8ce] bg-white px-3 font-normal" /></label><label className="text-sm font-semibold">Färg<input type="color" value={draft.color} onChange={(event) => setDraft({ ...draft, color: event.target.value })} className="focus-ring mt-1.5 h-11 w-full rounded-xl border border-[#ccd8ce] bg-white p-1" /></label><label className="text-sm font-semibold sm:col-span-2">Beskrivning för AI:n<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} rows={3} placeholder="Beskriv tydligt vilket arbete som hör till projektet…" className="focus-ring mt-1.5 w-full resize-y rounded-xl border border-[#ccd8ce] bg-white p-3 font-normal leading-6" /></label><label className="flex items-center gap-3 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={Boolean(draft.countsAsRun)} onChange={(event) => setDraft({ ...draft, countsAsRun: event.target.checked })} className="size-4 accent-[#176f4c]" /> Projektet räknas som Run</label></div><button onClick={saveProject} className="focus-ring mt-5 flex items-center gap-2 rounded-xl bg-[#176f4c] px-5 py-2.5 text-sm font-semibold text-white"><Check size={17} /> Spara projekt</button></div>}
    <div className="mt-7 grid gap-4 md:grid-cols-2">{projects.map((project) => <article key={project.id} className="rounded-[1.5rem] border border-[#dfe7dc] bg-white p-5 shadow-sm"><div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><span className="size-4 shrink-0 rounded-full" style={{ background: project.color }} /><h2 className="font-semibold">{project.name}</h2></div><button onClick={() => { setDraft({ ...project }); setProjectError(""); }} aria-label={`Redigera ${project.name}`} className="focus-ring grid size-9 shrink-0 place-items-center rounded-lg text-[#66746d] hover:bg-[#f1f5ef]"><Pencil size={15} /></button></div><p className="mt-4 text-sm leading-6 text-[#66746d]">{project.description}</p>{project.countsAsRun && <div className="mt-4 flex items-center justify-between rounded-xl bg-[#f7f9f5] px-3 py-2 text-sm"><span className="text-[#66746d]">Räknas som Run</span><strong>{runLimit} % riktlinje</strong></div>}</article>)}</div>
    <div className="mt-7 rounded-[1.5rem] border border-[#dfe7dc] bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-[#eaf4e8] text-[#176f4c]"><Brain size={20} /></span><div><h2 className="font-semibold">Sparade projektkorrigeringar</h2><p className="text-sm text-[#66746d]">{learningExamples.length} korrigeringar sparade i Turso · maximalt 50.</p></div></div><div className="flex flex-wrap items-center gap-3"><button onClick={onExportLearning} disabled={!learningExamples.length} className="focus-ring flex items-center gap-2 rounded-xl border border-[#ccd8ce] px-3 py-2 text-sm font-semibold text-[#176f4c] disabled:cursor-not-allowed disabled:opacity-35"><Download size={15} /> Ladda ner korrigeringar</button>{learningExamples.length > 0 && <button onClick={onClearLearning} className="focus-ring text-sm font-medium text-red-700">Radera korrigeringarna</button>}</div></div>
      <p className="mt-4 rounded-xl bg-[#f7f9f5] p-4 text-sm leading-6 text-[#66746d]">När en ny beskrivning liknar en tidigare korrigering kan den hjälpa till att välja rätt projekt. Liknande dubletter hoppas över och bara de 50 senaste relevanta korrigeringarna behålls.</p>
      {learningExamples.length === 0 ? <p className="mt-5 rounded-xl bg-[#f7f9f5] p-4 text-sm text-[#66746d]">Inga korrigeringar ännu. Vanliga bekräftelser sparar inget minne – bara ändringar av AI:ns projektförslag gör det.</p> : <div className="mt-5 divide-y divide-[#edf1eb]">{learningExamples.slice(0, 10).map((example) => { const project = projects.find((item) => item.id === example.projectId); return <div key={example.id} className="flex items-center gap-3 py-3"><span className="size-2 rounded-full" style={{ background: project?.color || "#999" }} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{example.text}</p><p className="text-xs text-[#66746d]">{project?.name || example.projectId}</p></div><button onClick={() => onDeleteLearning(example.id)} aria-label={`Radera korrigeringen ${example.text}`} className="focus-ring grid size-9 place-items-center rounded-lg text-[#66746d] hover:bg-red-50 hover:text-red-700"><Trash2 size={15} /></button></div>; })}</div>}
    </div>
    <div className="mt-5 rounded-[1.5rem] border border-[#8a6741] bg-[#2c261d] p-6">
      <div className="flex items-center gap-3"><CalendarDays className="text-amber-300" /><div><h2 className="font-semibold capitalize">Radera {monthLabel(selectedMonth)}</h2><p className="text-sm text-[#c8baa5]">Tar bort månadens tidsposter, sammanfattning och Run-förklaring. Andra månader och korrigeringsminnet lämnas kvar.</p></div></div>
      {monthDeleteArmed ? <div className="mt-5 rounded-xl border border-[#8a6741] bg-[#211c16] p-4"><p className="text-sm font-semibold text-amber-100">Är du säker på att du vill radera hela {monthLabel(selectedMonth)}?</p><div className="mt-4 flex flex-wrap gap-3"><button onClick={onCancelMonthDelete} className="focus-ring rounded-xl border border-[#6e604e] px-4 py-2.5 text-sm font-semibold">Avbryt</button><button onClick={onConfirmMonthDelete} className="focus-ring flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white"><Trash2 size={16} /> Ja, radera månaden</button></div></div> : <button onClick={onArmMonthDelete} disabled={!hasSelectedMonthData} className="focus-ring mt-5 flex items-center gap-2 rounded-xl border border-[#a77b49] px-4 py-2.5 text-sm font-semibold text-amber-200 hover:bg-[#3a3023] disabled:cursor-not-allowed disabled:opacity-35"><Trash2 size={16} /> Radera vald månad</button>}
    </div>
    <div className="mt-5 rounded-[1.5rem] border border-red-200 bg-red-50/60 p-6">
      <div className="flex items-center gap-3"><AlertTriangle className="text-red-700" /><div><h2 className="font-semibold text-red-900">Radera all data</h2><p className="text-sm text-red-800/75">Tar bort samtliga månader, tidsposter, sammanfattningar, projektkorrigeringar och projektinställningar från Turso.</p></div></div>
      {resetArmed ? <div className="mt-5 rounded-xl border border-red-200 bg-white p-4"><p className="text-sm font-semibold text-red-900">Är du säker? Det här raderar allt permanent från Turso.</p><div className="mt-4 flex flex-wrap gap-3"><button onClick={onCancelReset} className="focus-ring rounded-xl border border-[#ccd8ce] px-4 py-2.5 text-sm font-semibold">Avbryt</button><button onClick={onConfirmReset} className="focus-ring flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white"><Trash2 size={16} /> Ja, radera allt</button></div></div> : <button onClick={onArmReset} disabled={!hasData} className="focus-ring mt-5 flex items-center gap-2 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-35"><RotateCcw size={16} /> Radera all data</button>}
    </div>
  </section>;
}
