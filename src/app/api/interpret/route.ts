import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";

export const runtime = "nodejs";

const requestSchema = z.object({
  text: z.string().trim().min(1).max(8_000),
  today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  projects: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(2_000),
    countsAsRun: z.boolean(),
  })).min(1).max(50),
});
const resultSchema = z.object({
  entries: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    projectId: z.string().trim().min(1).max(100),
    hours: z.number().positive().max(24),
    description: z.string().trim().min(1).max(500),
  })).min(1).max(20),
});
function normalizeToHalfHours(entries: z.infer<typeof resultSchema>["entries"]) {
  const targetUnits = Math.max(entries.length, Math.round(entries.reduce((sum, entry) => sum + entry.hours, 0) * 2));
  const units = entries.map((entry) => Math.max(1, Math.min(48, Math.floor(entry.hours * 2))));
  const remainders = entries.map((entry, index) => ({ index, remainder: (entry.hours * 2) - Math.floor(entry.hours * 2) }));
  let difference = targetUnits - units.reduce((sum, value) => sum + value, 0);
  const order = [...remainders].sort((a, b) => difference >= 0 ? b.remainder - a.remainder : a.remainder - b.remainder);

  while (difference !== 0) {
    const candidate = order.find(({ index }) => difference > 0 ? units[index] < 48 : units[index] > 1);
    if (!candidate) break;
    units[candidate.index] += difference > 0 ? 1 : -1;
    difference += difference > 0 ? -1 : 1;
    order.push(order.shift()!);
  }

  return entries.map((entry, index) => ({ ...entry, hours: units[index] / 2 }));
}

function normalizeEachDay(entries: z.infer<typeof resultSchema>["entries"]) {
  const dates = [...new Set(entries.map((entry) => entry.date))];
  return dates.flatMap((date) => normalizeToHalfHours(entries.filter((entry) => entry.date === date)));
}

function estimatedCost(model: string, inputTokens: number, cachedInputTokens: number, outputTokens: number) {
  if (!model.startsWith("gpt-4o-mini")) return null;
  const uncachedInputTokens = Math.max(0, inputTokens - cachedInputTokens);
  return ((uncachedInputTokens * 0.15) + (cachedInputTokens * 0.075) + (outputTokens * 0.60)) / 1_000_000;
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY saknas på servern." }, { status: 503 });

  try {
    const body = requestSchema.parse(await request.json());
    const projectIds = new Set(body.projects.map((project) => project.id));
    const fallbackProjectId = body.projects.find((project) => project.countsAsRun)?.id || body.projects[0].id;
    const projectRules = body.projects.map((project) => `- ${project.id} (${project.name})${project.countsAsRun ? " [Run]" : ""}: ${project.description}`).join("\n");
    const client = new OpenAI({ apiKey });
    const response = await client.responses.parse({
      model: process.env.AI_MODEL || "gpt-4o-mini",
      store: false,
      instructions: `Du tolkar en svensk arbetsbeskrivning till tidsposter. Dela upp tiden mellan projekten utifrån det användaren faktiskt beskriver. Försök aldrig justera utfallet för att nå en Run-riktlinje; riktlinjen används endast för uppföljning. Välj alltid exakt ett projectId från listan nedan och hitta aldrig på egna projekt-id:n.

Aktuella projekt och regler från användarens inställningar:
${projectRules}

Prioritering vid överlapp:
1. Följ projektbeskrivningarna ovan framför generella antaganden.
2. Om flera projekt verkar möjliga, välj det vars beskrivning mest specifikt matchar arbetet.
3. Välj ett Run-projekt bara när arbetet faktiskt passar dess beskrivning; justera aldrig klassificeringen för att påverka procenten.

Tidsregler:
- Alla enskilda tidsposter måste vara i steg om exakt 0,5 timmar: 0,5, 1, 1,5, 2 och så vidare. Returnera aldrig 0,25, 0,75 eller andra kvartar.
- "hela dagen", "heldag" och "en hel arbetsdag" betyder alltid totalt 7,5 timmar, om användaren inte uttryckligen anger en annan tid.
- Om en heldag innehåller flera aktiviteter utan separata tider ska de fördelas rimligt i halvtimmar och tillsammans bli exakt 7,5 timmar. Om användaren exempelvis säger "halva dagen" och "resten av dagen" ska fördelningen bli 4 och 3,5 timmar (eller tvärtom), aldrig 3,75 och 3,75.
- Varje tidspost har sitt eget datum. Identifiera samtliga datum som användaren nämner och skapa poster för varje datum; slå aldrig ihop flera dagar till det första datumet.
- Om användaren exempelvis säger "15 och 16 oktober jobbade jag med New Markets" ska svaret innehålla en post den 15 oktober och en post den 16 oktober.
- När användaren anger en arbetsdag men ingen tid ska du föreslå totalt 7,5 timmar för den dagen. För flera namngivna arbetsdagar gäller 7,5 timmar per dag. Om flera aktiviteter nämns samma dag utan tider, fördela dagens 7,5 timmar rimligt i halvtimmar.

Meddelanden märkta som Meddelande 2, 3 och så vidare är tillägg eller rättelser till samma pågående underlag. Tolka hela konversationen som en gemensam arbetsrapport. Behåll sakliga, korta beskrivningar. Använd angivna tider. Om flera aktiviteter och tider anges, skapa flera poster. Tolka relativa datum med dagens datum som referens: ${body.today}.`,
      input: body.text,
      text: { format: zodTextFormat(resultSchema, "interpreted_work_log") },
    });

    if (!response.output_parsed) throw new Error("Modellen returnerade inget strukturerat svar.");
    const inputTokens = response.usage?.input_tokens || 0;
    const cachedInputTokens = response.usage?.input_tokens_details?.cached_tokens || 0;
    const outputTokens = response.usage?.output_tokens || 0;
    return Response.json({
      ...response.output_parsed,
      entries: normalizeEachDay(response.output_parsed.entries).map((entry) => ({ ...entry, projectId: projectIds.has(entry.projectId) ? entry.projectId : fallbackProjectId })),
      usage: {
        model: response.model,
        inputTokens,
        outputTokens,
        estimatedCostUsd: estimatedCost(response.model, inputTokens, cachedInputTokens, outputTokens),
      },
    });
  } catch (error) {
    console.error("AI interpretation failed", error);
    if (error instanceof z.ZodError) return Response.json({ error: "Kontrollera texten och försök igen." }, { status: 400 });
    return Response.json({ error: "AI-tolkningen misslyckades. Kontrollera API-nyckel, modell och saldo." }, { status: 502 });
  }
}
