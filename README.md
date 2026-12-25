# Blackjack with friends

Real-time blackjack for 2–6 players. Play chips only.

- **Tournament** (2–6 players): five rounds per stage, then the player in last place is out. Everyone left gets a new, ten times bigger stack. The last two play a best of 3 final where they take turns as dealer.
- **Duel, Three-way and Four-way** (1v1, 1v1v1, 1v1v1v1): one of you is the dealer and the others play against them. The role moves on every round.
- **Casino table** (2–6 players): everyone plays the house dealer, who is replaced now and then.

## Stakes

| Level | Bets | Buy-in |
| --- | --- | --- |
| Casual | 10–100 | 1,000 |
| Regular | 100–1,000 | 10,000 |
| High roller | 1,000–10,000 | 100,000 |
| VIP | 10,000–100,000 | 1,000,000 |
| Legend | 100,000–1,000,000 | 10,000,000 |

A tournament starts at the level the host picks and moves up one level per stage, up to Legend. Each level has its own table: green, blue, burgundy, black and purple.

## The salon

You walk into a 3D bar and fly to your table, then tap a chair to choose where you sit. A browser without WebGL shows a flat table instead. Rooms are private by default. The host can make a room public, and then anyone can find it under **Play with friends > Join room**.

**To bet,** tap your circle and then your chips. Tap PP or 21+3 and then your chips for a side bet. If time runs out, the chips you have placed count.

**The table is 3D while you play.** Cards fly from the shoe, chips move between you and the dealer, and the camera leans in when it is time to bet. Slow device? Turn it off under ⚙️ and play on the flat table.

**The dealer talks:** "Place your bets", "Box number 4: 14. Hit or stand?", "Too many". The box number is your seat. Four recorded voices (made once with [ElevenLabs](https://elevenlabs.io)) are shared by the ten house dealers, and the mouth follows the sound. They are ordinary sound files in the game, so playing costs nothing and nothing is sent anywhere. Player names are shown but not spoken.

**Every high stake has its own room.** Casual and Regular are played in the bar. High roller is a private library with open fires, VIP a penthouse high above the city, and Legend a gold vault behind a round steel door. Each has its own way in, and a tournament moves to a new room as the stakes go up.

**The bar:** tap **Drinks** at the top left of the table during a round, pick a drink and it is served at your seat. You pay with your chips. Each one makes the room sway more, up to double vision. It wears off after a few rounds, and water (free) or an espresso helps. You can never drink up your last bet, and drinks do not count as a lost hand, but they do lower your total. In the final everything is on the house. The sway can be turned off under ⚙️, and it is always off for people who have asked their device for less motion.

**The final** has a dark room, a crowd that roars, gasps and cheers with the cards, and a heartbeat that speeds up when the dealer draws.

**The Salon Pass** unlocks frames, chairs and card backs as you level up through six tiers, from Bronze to Black. Memberships (Guest, Gold and Black) are free. There are no payments in the game.

**Tournament** and **Solo casino table** can be played against bots, and the host can add bots to any empty seat. Bots only see what a player would see, and a friend who joins a full room takes a bot's seat.

Turn on **Best move tips** under ⚙️: the move with the best odds is marked on your turn. Levels and trophies are saved in your own browser.

On a computer you can play with the keys H (hit), S (stand), D (double) and P (split).

## Run it on your computer

You need [Node.js](https://nodejs.org) 20 or later. Open a terminal in the folder and run:

```
npm install
npm start
```

Then open http://localhost:3000.

**Friends on the same wifi:** the terminal also prints an address like `http://192.168.x.x:3000`. Open that one yourself before you share the link, otherwise the link points to `localhost` and only works for you. If Windows asks about the firewall, allow private networks.

## Host it for free (Render)

1. Create an empty repo on [github.com](https://github.com/new) and upload everything in the folder **except** `node_modules`.
2. Sign in to [render.com](https://render.com) with your GitHub account.
3. Choose **New > Web Service**, then **Git Provider**, and pick your repo.
4. Fill in:
   - Language: `Node`
   - Region: `Frankfurt` (closest to Sweden)
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Plan: **Free**
5. Click **Deploy web service**. When it is done you get an address ending in `.onrender.com`.

About the free plan: the server falls asleep after 15 minutes without traffic, and the next visit takes about a minute. Games are only kept in memory, so rooms disappear if the server restarts.

## Tests

```
npm test
```

## How the rules work

- **Rebuy:** you are out when you cannot cover the smallest bet. You can then buy in again, as many times as you like, and you are back from the next round. The leaderboard counts chips minus everything you bought in for, so going broke never pays off. If the table is short of players it waits 20 seconds for a rebuy. There are no rebuys after the last round, or in the final.
- **Tournament ties:** if players are tied for last place, one more round is played, three at most. After that a random draw decides.
- **The final:** both hands use the same fixed bet and there are no side bets. The first to win two hands wins. A push is played again. The leader of the previous stage deals first.
- **One of you is the dealer:** the dealer follows house rules (draws to 16, stands on 17) but presses the buttons. After 8 seconds it happens automatically. Chips change hands between the players, so the dealer never pays out more than they have, and the highest bet depends on their balance.
- If the dealer leaves before the cards are dealt, all bets are returned and the next player deals.
- Cards are always dealt from right to left, and the player furthest to the right starts.
- **Split:** same rank only (king and king, not king and queen), once per round. The pair is separated and each hand then gets its card one at a time. Split aces get one card each.
- **Side bets** go from the smallest bet to the largest bet of the table and are settled right after the deal. Perfect Pairs pays 25:1, 12:1 and 6:1. 21+3 pays 100:1 for suited trips, 40:1 for a straight flush, 30:1 for three of a kind, 10:1 for a straight and 5:1 for a flush.
- A hand that reaches 21 stands automatically. The dealer draws no more cards if there is no hand left to beat.
- A break shorter than 4 seconds, such as a page reload, does not count as leaving. The host role moves on after 30 seconds, or at once if the host leaves.
- Spectators count towards the 6 places in a room.
- The pace is set with `deal`, `draw` and `dealer` at the top of `game/room.js` (milliseconds).

## Files

- `game/rules.js` – card values, legal moves and payouts
- `game/room.js` – rooms, stakes, turns, rebuys, the tournament, and what each player may see
- `game/bar.js` – the drinks, what they cost and how strong they are
- `game/bots.js` – the bots
- `server.js` – web server, Socket.IO and chat
- `public/` – what the browser shows (`avatar.js` draws the avatars, `cards.js` the card faces, `strategy.js` knows the best move, `career.js` keeps levels, trophies and the pass, `scene.js` builds the 3D bar with [Three.js](https://threejs.org), `rooms.js` the private rooms, `play.js` the game on the 3D table, `dealer.js` makes the dealer portraits blink and talk, `voice.js` the dealer's voice, `arena.js` the crowd in the final, `portrait.js` draws the house dealers, `music.js` plays the jazz trio, `fx.js` the flying chips and gold, `sound.js` plays the sounds)
- `public/ljud/` – recorded card and chip sounds from [Kenney](https://kenney.nl) (Casino Audio, CC0). `rost/` has the dealer voices and `rum/` the bar, the crowd and the vault door, made with ElevenLabs
- `public/dealers/` and `public/stad.webp` – the dealers and the skyline, made with ElevenLabs. The dealers are not real people
- `test/` – automated tests
