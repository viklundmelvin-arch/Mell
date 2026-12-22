'use strict';
// Hela matcher över riktiga anslutningar, med kortare tider.
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { createGameServer } = require('../server');

const timings = { bet: 400, turn: 400, results: 30, deal: 2, dealer: 3, dealFast: 2, draw: 2, side: 3, prompt: 20, rebuy: 60, stage: 10, awayTurn: 5, awayGrace: 40 };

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
    if (v.prompt?.mine) s.emit('deal');
    if (v.betLimits) {
      const amount = Math.min(v.betLimits.max, 10 * (1 + Math.floor(Math.random() * 30)));
      const side = Math.random() < 0.6 && amount + 30 <= v.betLimits.balance;
      s.emit('bet', { amount, pairs: side ? 10 : 0, plus3: side ? 20 : 0 });
    }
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

test('1v1v1 med spelare som dealer: markerna byter ägare men blir aldrig fler', async (t) => {
  const { client } = await open(t);
  const all = [client(), client(), client()];
  const { code } = await all[0].call('create', { name: 'Anna', mode: 3, avatar: { hat: 3 } });
  await all[1].call('join', { name: 'Bo', code });
  await all[2].call('join', { name: 'Cia', code });
  assert.equal(all[0].last.players[0].avatar.hat, 3);
  const banks = new Set();
  all[1].on('state', (v) => {
    if (v.bankId) banks.add(v.bankId);
    if (v.phase === 'results') assert.equal(v.players.reduce((s, p) => s + p.balance, 0), 3000);
  });
  all.forEach(autoplay);
  await all[0].call('start');
  await until(() => all.every((s) => s.last.phase === 'finished'), 'matchslut');
  assert.ok(banks.size >= 2);
});

test('turnering över nätet med rebuy, och chatten når alla', async (t) => {
  const { client } = await open(t);
  const all = [client(), client(), client(), client()];
  const { code } = await all[0].call('create', { name: 'Anna', mode: 1 });
  for (const [i, name] of ['Bo', 'Cia', 'Dan'].entries()) await all[i + 1].call('join', { name, code });
  await until(() => all[0].last.players.length === 4, 'fyra spelare');
  assert.deepEqual(all[0].last.ladder.map((x) => [x.players, x.buyIn]), [[4, 1000], [3, 10000], [2, 100000]]);

  const got = [];
  all[2].on('chat', (m) => got.push(m));
  assert.equal((await all[1].call('chat', { text: '  hello\n<b>there</b> ' })).ok, true);
  assert.equal((await all[1].call('chat', { text: 'igen' })).ok, false, 'för snabbt');
  assert.equal((await all[0].call('chat', { text: '   ' })).ok, false);
  await until(() => got.length, 'chatt');
  assert.deepEqual([got[0].name, got[0].text], ['Bo', 'hello <b>there</b>']);
  assert.ok(!JSON.stringify(got).includes('token'));
  const late = client();
  let old = null;
  late.on('chatlog', (l) => { old = l; });
  await late.call('join', { name: 'Eva', code });
  await until(() => old, 'chatthistorik');
  assert.equal(old.length, 1);
  await late.call('leave');

  all.forEach(autoplay);
  all.forEach((s) => s.on('state', (v) => { if (v.rebuy) s.emit('rebuy'); }));
  await all[0].call('start');
  await until(() => all.every((s) => s.last.phase === 'finished'), 'matchslut');
  const [first, second] = all[3].last.standings;
  assert.equal(first.wins, 2);
  assert.ok(second.wins < 2);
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
    for (const e of ['create', 'join', 'bet', 'action', 'start', 'chat', 'rebuy', 'stakes']) assert.equal((await a.call(e, d)).ok, false);
  }
  a.emit('react');
  assert.equal((await a.call('create', { name: 'Anna' })).ok, true);
});
