export async function POST() {
  return Response.json(
    { error: "AI-kopplingen är inte aktiverad ännu. Lägg till en godkänd AI-provider i denna server-route." },
    { status: 503 },
  );
}
