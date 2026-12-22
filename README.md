# Blackjack med kompisar

Blackjack i realtid för 2–6 spelare. Bara låtsasmarker.

- **Duell, Trekamp och Fyrkamp** (1v1, 1v1v1, 1v1v1v1): en av er är dealer och de andra spelar mot den. Rollen går vidare varje runda.
- **Casinobord** (2–6 spelare): alla spelar mot husets dealer, som byts ut då och då.

## Kör på din dator

Du behöver [Node.js](https://nodejs.org) 20 eller senare. Öppna en terminal i mappen och kör:

```
npm install
npm start
```

Öppna sedan http://localhost:3000.

**Kompisar på samma wifi:** terminalen skriver också ut en adress som `http://192.168.x.x:3000`. Öppna den själv innan du delar länken, annars pekar länken på `localhost` och fungerar bara hos dig. Frågar Windows om brandväggen, tillåt privata nätverk.

## Lägg upp spelet gratis på nätet (Render)

1. Skapa ett tomt repo på [github.com](https://github.com/new) och ladda upp allt i mappen **utom** `node_modules`.
2. Logga in på [render.com](https://render.com) med GitHub-kontot.
3. Välj **New > Web Service**, sedan **Git Provider**, och välj ditt repo.
4. Fyll i:
   - Language: `Node`
   - Region: `Frankfurt` (närmast Sverige)
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Plan: **Free**
5. Klicka på **Deploy web service**. När det är klart får du en adress som slutar på `.onrender.com`. Öppna den, skapa ett rum och skicka länken.

Bra att veta om gratisplanen:

- Servern somnar efter 15 minuter utan trafik. Nästa besök tar ungefär en minut.
- Spelet sparas bara i minnet. Startar servern om försvinner rummen.

## Tester

```
npm test
```

## Så har reglerna tolkats

- Man åker ut när saldot är under 10, eftersom det är lägsta insatsen. Blackjack 3:2 på till exempel 10 ger 15, så ett saldo kan sluta på 5.
- "Samma valör" betyder samma kort: kung och kung går att dela, men inte kung och dam.
- En hand som når 21 stannar automatiskt.
- Dealern vänder sitt kort men drar inga fler om ingen hand återstår att slå.
- Ett avbrott på under 4 sekunder, till exempel en omladdad sida, räknas inte som frånkoppling. Värdskapet flyttas efter 30 sekunder, eller direkt om värden lämnar.
- **En av er är dealer:** dealern följer samma regler som huset (drar till 16, stannar på 17) men trycker själv på knapparna. Dröjer hen i 8 sekunder sker det automatiskt.
- Då byter markerna ägare. Dealern får det spelarna förlorar och betalar det de vinner, men aldrig mer än hen har. Därför är högsta insatsen då också begränsad av dealerns saldo.
- Lämnar dealern innan korten är utdelade får alla tillbaka insatserna och nästa spelare blir dealer. Lämnar hen senare spelas rundan klart automatiskt.
- Korten delas alltid ut från höger till vänster, och spelaren längst till höger börjar.
- **Sidospel** kostar 10–100 var och avgörs direkt efter utdelningen. Perfect Pairs betalar 25:1 (samma kort och färg), 12:1 (båda röda eller svarta) och 6:1 (blandat). 21+3 räknas på dina två kort och dealerns öppna: triss i färg 100:1, färgstege 40:1, triss 30:1, stege 10:1, färg 5:1. Bara den högsta raden som passar betalas.
- Takten på utdelningen ändras med `deal`, `draw` och `dealer` överst i `game/room.js` (millisekunder).
- Åskådare räknas in i rummets 6 platser.
- Spelläget (1v1, 1v1v1 och så vidare) bestämmer hur många som spelar. De som gick med först får platserna, resten tittar på. Casinobordet tar med alla.

## Filer

- `game/rules.js` – kortvärden, tillåtna val och utbetalningar
- `game/room.js` – rum, turordning, tidsgränser och vad varje spelare får se
- `server.js` – webbserver och Socket.IO
- `public/` – det som visas i webbläsaren (`avatar.js` ritar avatarerna, `sound.js` spelar ljuden)
- `public/ljud/` – inspelade kort- och markerljud från [Kenney](https://kenney.nl) (Casino Audio, CC0)
- `test/` – automatiska tester
