'use strict';
// Hela matcher över riktiga anslutningar, med kortare tider.
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { createGameServer } = require('../server');

const timings = { bet: 400, turn: 400, results: 30, deal: 2, dealer: 3, awayTurn: 5, awayGrace: 40 };

async function open(t) {
  const game = createGameServer({ timings });
  await new Promise((r) => game.server.listen(0, r));
  const url = `http://localhost:${game.server.address().port}`;
  const clients = [];
  t.after(() => { clients.forEach((c) => c.close()); return game.close(); });
  return {
    game,
    client() {
      const s = io(url, { forceNew: true, transports: ['websocket'] });
      clients.push(s);
      s.on('state', (v) => { s.last = v; });
      s.call = (event, data = {}) => s.timeout(3000).emitWithAck(event, data);
      return s;
    },
  };
}

const until = async (fn, what) => {
  for (let i = 0; i < 2000; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 5));
  }
  assert.fail(`väntade för länge på: ${what}`);
};

function autoplay(s) {
  s.on('state', (v) => {
    if (v.dealer.cards[1] && ['dealing', 'playing'].includes(v.phase)) {
      assert.deepEqual(Object.keys(v.dealer.cards[1]).sort(), ['hidden', 'id']);
    }
    if (v.betLimits) s.emit('bet', { amount: Math.min(v.betLimits.max, 10 * (1 + Math.floor(Math.random() * 30))) });
    if (v.actions.length) {
      s.emit('action', { action: v.actions[Math.floor(Math.random() * v.actions.length)], seq: v.seq });
    }
  });
}

test('tre spelare spelar en hel match och startar om', async (t) => {
  const { client } = await open(t);
  const [a, b, c] = [client(), client(), client()];
  const made = await a.call('create', { name: 'Anna' });
  assert.equal((await client().call('create', { name: 'Dan', mode: 9 })).ok, false);
  const duel = client();
  await duel.call('create', { name: 'Eva', mode: 2 });
  await until(() => duel.last, 'läge');
  assert.equal(duel.last.mode, 2);
  assert.match(made.code, /^[A-Z2-9]{4}$/);
  assert.equal((await b.call('join', { name: 'Bo', code: made.code.toLowerCase() })).ok, true);
  assert.equal((await c.call('join', { name: 'bo', code: made.code })).ok, false);
  assert.equal((await c.call('join', { name: 'Cia', code: 'XXXX' })).ok, false);
  assert.equal((await c.call('join', { name: 'Cia', code: made.code })).ok, true);
  assert.equal((await b.call('start')).ok, false);
  await a.call('rounds', { rounds: 5 });
  [a, b, c].forEach(autoplay);
  await a.call('start');
  await until(() => [a, b, c].every((s) => s.last.phase === 'finished'), 'matchslut');
  assert.equal(a.last.standings.length, 3);
  assert.deepEqual(a.last.standings, b.last.standings);
  await a.call('again');
  await until(() => c.last.phase === 'lobby', 'lobby');
});

test('återanslutning ger samma plats och tar över gammal flik', async (t) => {
  const { client } = await open(t);
  const [a, b] = [client(), client()];
  const s = await a.call('create', { name: 'Anna' });
  await b.call('join', { name: 'Bo', code: s.code });
  await a.call('start');
  await a.call('bet', { amount: 100 });
  const id = a.last.you;
  const busy = await client().call('resume', { ...s, onlyIfAway: true });
  assert.equal(busy.status, 'busy');
  a.close();
  const again = client();
  assert.equal((await again.call('resume', s)).status, 'resumed');
  await until(() => again.last, 'läge');
  assert.equal(again.last.you, id);
  assert.equal(again.last.players.find((p) => p.id === id).balance, 900);
  assert.equal((await client().call('resume', { code: s.code, token: 'fel' })).status, 'gone');
});

test('trasig indata kraschar inte servern', async (t) => {
  const { client } = await open(t);
  const a = client();
  for (const d of [null, 5, 'x', [], { name: {} }, { code: [] }]) {
    for (const e of ['create', 'join', 'bet', 'action', 'start']) assert.equal((await a.call(e, d)).ok, false);
  }
  a.emit('react');
  assert.equal((await a.call('create', { name: 'Anna' })).ok, true);
});
