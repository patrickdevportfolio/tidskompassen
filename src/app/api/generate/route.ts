export async function POST() {
  return Response.json(
    { error: "AI-kopplingen är inte aktiverad ännu. Ingen arbetstext har skickats externt." },
    { status: 503 },
  );
}
