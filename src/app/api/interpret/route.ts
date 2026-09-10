import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { z } from "zod";
import { defaultProjects } from "@/lib/types";

export const runtime = "nodejs";

const projectIds = defaultProjects.map((project) => project.id) as [string, ...string[]];
const requestSchema = z.object({ text: z.string().trim().min(1).max(8_000), today: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });
const resultSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  entries: z.array(z.object({
    projectId: z.enum(projectIds),
    hours: z.number().positive().max(24),
    description: z.string().trim().min(1).max(500),
  })).min(1).max(20),
});
const projectRules = defaultProjects.map((project) => `- ${project.id} (${project.name}): ${project.description}`).join("\n");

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
    const client = new OpenAI({ apiKey });
    const response = await client.responses.parse({
      model: process.env.AI_MODEL || "gpt-4o-mini",
      store: false,
      instructions: `Du tolkar en svensk arbetsbeskrivning till tidsposter. Dela upp tiden mellan projekten utifrån det användaren faktiskt beskriver. Försök aldrig justera utfallet för att nå 20/80-målet; målet används endast för uppföljning.

Fasta projektregler:
${projectRules}

Prioritering vid överlapp:
1. Uttryckligt AML-arbete klassas som AML.
2. Allt som rör Finland, finska marknaden eller FTN klassas som New Markets › Strong Identification.
3. Komponenter i kod, designsystem och Storybook-stories klassas som Designsystem.
4. Pushnotiser, push notifications eller notiser i hästappen eller någon annan appdel klassas som Push notiser.
5. Releasearbete, releaseproblem, releasekonflikter och releasefrågor klassas som App Core Run › Release.
6. Buggar som inte tydligt hör till ett namngivet projekt klassas som Run › Lifecycle management. All tid kring en sådan bugg ska klassas där, även felsökning, utveckling, support och möten om buggen. Övrigt arbete som inte passar i ett namngivet projekt klassas också där.

Tidsregler:
- Alla enskilda tidsposter måste vara i steg om exakt 0,5 timmar: 0,5, 1, 1,5, 2 och så vidare. Returnera aldrig 0,25, 0,75 eller andra kvartar.
- "hela dagen", "heldag" och "en hel arbetsdag" betyder alltid totalt 7,5 timmar, om användaren inte uttryckligen anger en annan tid.
- Om en heldag innehåller flera aktiviteter utan separata tider ska de fördelas rimligt i halvtimmar och tillsammans bli exakt 7,5 timmar. Om användaren exempelvis säger "halva dagen" och "resten av dagen" ska fördelningen bli 4 och 3,5 timmar (eller tvärtom), aldrig 3,75 och 3,75.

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
      entries: normalizeToHalfHours(response.output_parsed.entries),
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
