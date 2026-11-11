import OpenAI from "openai";
import { z } from "zod";

export const runtime = "nodejs";

const requestSchema = z.object({
  kind: z.enum(["summary", "run-explanation", "standup"]),
  month: z.string().trim().min(1).max(100),
  runShareOfMonth: z.number().finite().nonnegative().optional(),
  runOverLimit: z.boolean().optional(),
  runLimit: z.number().finite().min(0).max(100).optional(),
  entries: z.array(z.object({
    date: z.string().max(20),
    hours: z.number().positive().max(24),
    description: z.string().trim().min(1).max(1_000),
    project: z.string().trim().min(1).max(200),
  })).min(1).max(1_000),
});

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return Response.json({ error: "OPENAI_API_KEY saknas på servern." }, { status: 503 });

  try {
    const body = requestSchema.parse(await request.json());
    const client = new OpenAI({ apiKey });
    const isRunExplanation = body.kind === "run-explanation";
    const isStandup = body.kind === "standup";
    const response = await client.responses.create({
      model: process.env.AI_MODEL || "gpt-4o-mini",
      store: false,
      instructions: isStandup
        ? "Skriv en kort redogörelse för daglig standup på svenska, högst 3 korta meningar och 45 ord. Sammanfatta konkret vad personen arbetade med utifrån tidsposterna så att texten går att säga högt. Hitta inte på resultat, status, beslut eller hinder som inte framgår."
        : isRunExplanation
        ? "Skriv en mycket kort, professionell svensk förklaring till en chef (2–3 meningar). Sammanfatta Release och Lifecycle management sakligt. Hitta inte på något och nämn endast sådant som finns i posterna."
      : `Skriv en mycket kort, professionell svensk månadssammanfattning till en chef (3–5 meningar, högst 80 ord). Nämn de viktigaste arbetsområdena och fördelningen i stora drag. Hitta inte på resultat eller detaljer som saknas.${body.runOverLimit ? " Run har överstigit " + (body.runLimit ?? 19) + " % av månadens planerade tid (nu cirka " + Math.round(body.runShareOfMonth || 0) + " %). Lägg därför till en kort, saklig förklaring och rekommendera att kommande tid läggs i andra relevanta projekt." : ""}`,
      input: `Period: ${body.month}\n${isStandup ? "" : `Run-andel av planerad månad: ${Math.round(body.runShareOfMonth || 0)} %\n`}\nTidsposter:\n${body.entries.map((entry) => `${entry.date} | ${entry.project} | ${entry.hours} h | ${entry.description}`).join("\n")}`,
    });

    const text = response.output_text.trim();
    if (!text) throw new Error("Modellen returnerade ingen text.");
    return Response.json({ text });
  } catch (error) {
    console.error("AI text generation failed", error);
    if (error instanceof z.ZodError) return Response.json({ error: "Underlaget för sammanfattningen är ogiltigt." }, { status: 400 });
    return Response.json({ error: "AI-genereringen misslyckades. Kontrollera API-nyckel, modell och saldo." }, { status: 502 });
  }
}
