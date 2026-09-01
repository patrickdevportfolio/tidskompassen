# Tidskompassen

En personlig, mobilvänlig tidrapportör. All historik och projektdata sparas i webbläsarens `localStorage`; servern används bara för inloggning och, efter aktivt godkännande, AI-anrop.

## Funktioner i första versionen

- Enkel serverkontrollerad inloggning med signerad HttpOnly-cookie
- Månadsöversikt och projektprocent
- Månadskapacitet baserad på 7,5 timmar per vardag och Run-andel beräknad mot hela månadens planerade tid
- App Core Run › Release och Lifecycle management räknas tillsammans mot Run-gränsen på 20 procent
- AML samt New Markets › Strong Identification (Finland och FTN) har fasta AI-regler
- Designsystem (kodkomponenter och Storybook) samt Push notiser (hästappen och övriga appen) har fasta AI-regler
- Text- och mikrofoninmatning
- Pågående, återställningsbar promptkonversation som rensas först vid bekräftelse
- Heldag tolkas som 7,5 timmar
- Obligatoriskt “Stämmer det här?”-steg innan en post sparas
- Uppskattad AI-kostnad och tokenanvändning i bekräftelserutan
- Lokal inlärning från varje bekräftad projektklassificering
- Manuell registrering, redigering och borttagning
- Fasta projektregler som används av AI-klassificeringen
- Veckogrupperad historik med kort arbetsnotering och kopiering av en hel vecka
- Separat JSON-export av lokal inlärning för granskning och hårdkodning av nya regler
- Export och import av JSON-backup
- Nedladdningsbar månadsrapport i textformat med sammanfattning, fördelning och veckovis redogörelse
- Säker “Rensa och börja om”-funktion
- Aktiva server-routes för AI-tolkning och sammanfattning

AI-routes använder OpenAI Responses API från servern. Arbetstext skickas endast när användaren aktivt väljer att tolka eller generera en sammanfattning.

## Bekräftelse och lokal inlärning

Varje ny eller ändrad post måste bekräftas med **Ja, bekräfta** innan den sparas. Den bekräftade beskrivningen och projektplaceringen sparas som ett lokalt inlärningsexempel. Vid liknande framtida beskrivningar kan Tidskompassen använda exemplen för att välja rätt projekt.

Exemplen lämnar inte webbläsaren, skickas inte med till AI-routen och kan granskas eller raderas under **Projekt och inlärning**. De följer med i en exporterad backup.

## Månadsrapport och backup

När en månadssammanfattning har genererats aktiveras **Ladda ner hela rapporten**. Textfilen innehåller månadens total, AI-sammanfattning, projektfördelning, eventuell Run-förklaring och samtliga tidsposter dag för dag. Den är formaterad för att kunna skickas vidare till en chef.

**Spara backup** skapar i stället en komplett JSON-säkerhetskopia med alla månader, projektinställningar, inlärningsexempel och sparade sammanfattningar. Knappen är bara aktiv när det finns användardata. **Återställ backup** är alltid tillgänglig.

Under **Projekt och inlärning** finns även **Rensa och börja om**. Den kräver en extra bekräftelse innan all lokal användardata återställs.

## Starta lokalt

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

Öppna `http://localhost:3000`. Om ingen `.env.local` finns används bara lokalt `patrick` / `demo` som utvecklingsvärden.

Verifiera en produktionsversion med:

```powershell
npm run build
```

## Billig AI-koppling

För den här typen av klassificering är `gpt-4o-mini` ett rimligt och billigt startval. Modellen stöder Structured Outputs och kostar enligt OpenAI Docs 0,15 USD per miljon input-token och 0,60 USD per miljon output-token. En kort tidrapport bör därför normalt kosta långt under ett öre, men sätt ändå en låg månadsbudget i OpenAI-plattformen.

1. Skapa ett separat OpenAI API-projekt och en API-nyckel.
2. Sätt en låg spend limit/spend alert.
3. Lägg `OPENAI_API_KEY` och `AI_MODEL=gpt-4o-mini` i `.env.local` lokalt och som Secrets i Vercel.
4. Implementera OpenAI Responses API endast i `src/app/api/interpret/route.ts` och `src/app/api/generate/route.ts`.
5. Använd Structured Outputs för tidsposterna och validera projekt-id, datum, timmar och maxlängder på servern.
6. Använd `store: false`, skicka bara den text som användaren aktivt väljer att tolka och spara aldrig API-nyckeln med prefixet `NEXT_PUBLIC_`.

## Koppla GitHub till Vercel

1. Logga in på Vercel och välj **New Project**.
2. Importera GitHub-repot `work-time-log`.
3. Vercel känner igen Next.js; behåll standardinställningarna och repo-roten som Root Directory.
4. Lägg följande under **Settings → Environment Variables** för Production och Preview:
   - `APP_USERNAME`
   - `APP_PASSWORD`
   - `AUTH_SECRET`
   - senare även `OPENAI_API_KEY` och `AI_MODEL`
5. Markera lösenord, auth secret och API-nyckel som **Secret**.
6. Klicka **Deploy**. Pushar till `main` blir produktion och övriga brancher blir preview-deployments.

Ändrade miljövariabler gäller först efter en ny deployment.

## Viktigt om data

- Arbetshistoriken finns endast i den aktuella webbläsaren och synkas inte mellan enheter.
- Exportera backup regelbundet.
- En browser-data-rensning tar bort historiken om ingen backup finns.
- Inloggningen skyddar sidan och AI-kostnaden, men är avsedd för en personlig app—not ett fleranvändarsystem.
