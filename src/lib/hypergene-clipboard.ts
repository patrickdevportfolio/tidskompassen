export const HYPERGENE_CLIPBOARD_PREFIX = "TIDSKOMPASSEN-HYPERGENE/1\n";

export function hypergeneClipboardText(project: string, month: string, days: { date: string; hours: number }[]) {
  return HYPERGENE_CLIPBOARD_PREFIX + JSON.stringify({
    version: 1,
    project,
    month,
    days: days.map(({ date, hours }) => ({
      date,
      hours: date.startsWith(month) && hours > 0 ? hours : null,
    })),
  });
}
