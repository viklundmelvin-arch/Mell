# Blackjack med kompisar

Blackjack i realtid för 2–6 spelare mot en datorstyrd dealer. Bara låtsasmarker.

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
- Takten på utdelningen ändras med `deal` och `dealer` överst i `game/room.js` (millisekunder).
- Åskådare räknas in i rummets 6 platser.
- Spelläget (1v1, 1v1v1 och så vidare) bestämmer hur många som spelar. De som gick med först får platserna, resten tittar på. "Öppet 2–6" tar med alla.

## Filer

- `game/rules.js` – kortvärden, tillåtna val och utbetalningar
- `game/room.js` – rum, turordning, tidsgränser och vad varje spelare får se
- `server.js` – webbserver och Socket.IO
- `public/` – det som visas i webbläsaren (`sound.js` skapar alla ljud)
- `test/` – automatiska tester
