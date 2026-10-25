# Tidskompassen

En personlig, mobilvänlig tidrapportör. Historik, projektdata och korrigeringsminne sparas i Turso. Servern hanterar även inloggning och AI-anrop.

## Funktioner i första versionen

- Enkel serverkontrollerad inloggning med signerad HttpOnly-cookie
- Månadsöversikt och projektprocent
- Månadskapacitet baserad på 7,5 timmar per vardag och Run-andel beräknad mot hela månadens planerade tid
- App Core Run › Release och Lifecycle management räknas tillsammans mot Run-gränsen på 19 procent. Gränsen beräknas mot den valda månadens antal vardagar × 7,5 timmar.
- AML samt New Markets › Strong Identification (Finland och FTN) har fasta AI-regler
- Designsystem (kodkomponenter och Storybook) samt Push notiser (hästappen och övriga appen) har fasta AI-regler
- Text- och mikrofoninmatning
- Pågående, återställningsbar promptkonversation som rensas först vid bekräftelse
- Heldag tolkas som 7,5 timmar
- Obligatoriskt “Stämmer det här?”-steg innan en post sparas
- Uppskattad AI-kostnad och tokenanvändning i bekräftelserutan
- Korrigeringsminne som bara sparas när AI:ns projektförslag ändras
- Manuell registrering, redigering och borttagning
- Fasta projektregler som används av AI-klassificeringen
- Hypergene-anpassad veckohistorik med kopiering av en projektrad i taget
- Separat JSON-export av projektkorrigeringar för granskning och hårdkodning av nya regler
- Nedladdningsbar månadsrapport i textformat med sammanfattning, fördelning och veckovis redogörelse
- Separat radering av vald månad samt säker radering av all data
- Aktiva server-routes för AI-tolkning och sammanfattning

AI-routes använder OpenAI Responses API från servern. Arbetstext skickas endast när användaren aktivt väljer att tolka eller generera en sammanfattning.

## Bekräftelse och korrigeringsminne

Varje ny eller ändrad post måste bekräftas med **Ja, bekräfta** innan den sparas. En korrigering sparas endast när användaren ändrar AI:ns föreslagna projekt. Vid liknande framtida beskrivningar kan Tidskompassen använda korrigeringen för att välja rätt projekt.

Korrigeringarna sparas i Turso, skickas inte med till AI-routen och kan granskas eller raderas under **Projekt och korrigeringar**. Liknande dubletter hoppas över och högst 50 korrigeringar behålls.

## Månadsrapport

När en månadssammanfattning har genererats aktiveras **Ladda ner hela rapporten**. Textfilen innehåller månadens total, AI-sammanfattning, projektfördelning, eventuell Run-förklaring och samtliga tidsposter dag för dag. Den är formaterad för att kunna skickas vidare till en chef.

Under **Projekt och korrigeringar** går det att radera den valda månaden utan att påverka andra månader eller korrigeringsminnet. **Radera all data** kräver en extra bekräftelse och tar bort all appdata från Turso.

## Klistra in en vecka i Hypergene

Under **Historik → Installera bokmärke för Hypergene** finns ett självständigt bookmarklet. Dra länken till bokmärkesfältet, eller kopiera bokmärkeskoden till ett nytt bokmärkes URL. Ingen extension, extern kodhämtning eller installation krävs i Hypergene.

Hjälpen är märkt **V5** i instruktionerna, bokmärkesnamnet och aktiveringsrutan. Öka V-numret vid varje uppdatering av hjälpen, både i `src/lib/hypergene-bookmarklet.ts` och i `public/hypergene-helper.js`. URL-generatorn vägrar skapa ett bokmärke om versionerna skiljer sig. Befintliga bokmärken behöver ersättas efter en uppdatering. Startfel visas i en dialog, och aktiveringsrutan placeras i tabellens helskärmselement om ett sådant är aktivt. V5 återansluter vid tillagda eller omladdade tabellramar; ett nytt klick på bokmärket uppdaterar också anslutningen utan dubbla händelselyssnare. Vid en fullständig sidomladdning behöver bokmärket aktiveras igen.

1. Kopiera projektets vecka i Tidskompassen.
2. Välj projekt, aktivitet och vecka i Hypergene och aktivera bokmärket där.
3. Enkelklicka på veckans första synliga vardagscell i rätt aktivitetsrad. Klistra in en gång.
4. Kontrollera resultatet och klicka själv Spara i Hypergene.

Hjälpen lyssnar bara på det versionsmärkta veckounderlaget. Den fyller redigeringsfält genom input/change och Enter, läser tillbaka varje värde och behåller originalradens `data-id` och dagskolumnens `data-column`. Tomma dagar och datum utanför vald månad lämnas orörda. Escape avbryter; aktivera igen efter omladdning. Datum i tabellhuvudet kontrolleras när de går att läsa. Rätt projekt och vecka behöver fortfarande väljas av användaren.

Kör `node --test scripts/test-hypergene.mjs` för de lokala testerna av inklistringsflödet och månadsskiften. De simulerar HTML-strukturen från Hypergene, men ersätter inte verifiering mot den riktiga installationen. CSP, cross-origin-iframes eller krav på betrodda tangenttryckningar kan stoppa bookmarklet-koden. Hjälpen försöker inte kringgå sådana begränsningar och klickar aldrig Spara.

## Starta lokalt

```powershell
Copy-Item .env.example .env.local
npm install
npm run dev
```

Öppna `http://localhost:3000`. Under `npm run dev` är utvecklingsläget aktivt och inloggningen hoppas över. Dev-läget använder ett separat `dev:`-namnområde i Turso, så tester, sparningar och radering påverkar inte den inloggade produktionsdatan. Sätt `DEV_AUTH_BYPASS=false` i `.env.local` om du vill testa login-flödet och produktionsdatan lokalt. En produktionsbuild kräver alltid inloggning och påverkas inte av dev-inställningen.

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
   - `OPENAI_API_KEY` och `AI_MODEL`
   - `TURSO_DATABASE_URL` och `TURSO_AUTH_TOKEN`
5. Markera lösenord, auth secret och API-nyckel som **Secret**.
6. Klicka **Deploy**. Pushar till `main` blir produktion och övriga brancher blir preview-deployments.

Ändrade miljövariabler gäller först efter en ny deployment.

## Viktigt om data

- Arbetshistoriken sparas i Turso och finns kvar när webbläsardata rensas.
- Månadsrapporten kan laddas ner som textfil när den ska skickas vidare.
- Inloggningen skyddar sidan och AI-kostnaden, men är avsedd för en personlig app—not ett fleranvändarsystem.
