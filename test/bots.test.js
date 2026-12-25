'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { Room } = require('../game/room');
const { createGameServer } = require('../server');
const Strategy = require('../public/strategy');

const ALL = ['hit', 'stand', 'double', 'split'];

function table(t, bots, mode = 0) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const room = new Room({ code: 'TEST' });
  const me = room.join('Anna');
  for (let i = 0; i < bots; i++) room.addBot(me.id);
  room.setMode(me.id, mode);
  const until = (done, steps = 200000) => {
    for (let i = 0; i < steps && !done(); i++) t.mock.timers.tick(50);
    assert.ok(done(), `fastnade i ${room.phase}, runda ${room.round}`);
  };
  return { room, me, until };
}

test('grundstrategin väljer rätt drag', () => {
  const best = (value, up, extra = {}) => Strategy.best({ value, soft: false, rank: '9', ...extra }, up, extra.actions || ['hit', 'stand', 'double']);
  assert.equal(best(16, 10), 'hit');
  assert.equal(best(16, 6), 'stand');
  assert.equal(best(12, 3), 'hit');
  assert.equal(best(12, 4), 'stand');
  assert.equal(best(11, 10), 'double');
  assert.equal(best(11, 11), 'hit');
  assert.equal(best(11, 6, { actions: ['hit', 'stand'] }), 'hit');
  assert.equal(best(18, 9, { soft: true }), 'hit');
  assert.equal(best(18, 7, { soft: true }), 'stand');
  assert.equal(best(16, 10, { rank: '8', actions: ALL }), 'split');
  assert.equal(best(12, 11, { rank: 'A', soft: true, actions: ALL }), 'split');
  assert.equal(best(20, 6, { rank: '10', actions: ALL }), 'stand');
  assert.equal(best(10, 6, { rank: '5', actions: ALL }), 'double');
});

test('bara värden styr datorspelarna och en vän går före en bot', (t) => {
  const { room, me } = table(t, 5);
  assert.equal(room.members.length, 6);
  assert.throws(() => room.addBot(me.id), /full/);
  const friend = room.join('Bo');
  assert.equal(room.members.length, 6);
  assert.equal(room.members.filter((m) => m.bot).length, 4);
  assert.throws(() => room.addBot(friend.id), /host/);
  const bot = room.members.find((m) => m.bot);
  assert.throws(() => room.removeBot(friend.id, bot.id), /host/);
  room.removeBot(me.id, friend.id); // en riktig spelare kan inte tas bort så här
  assert.ok(room.get(friend.id));
  room.removeBot(me.id, bot.id);
  assert.equal(room.members.length, 5);
});

test('en bot blir aldrig värd och håller inte rummet öppet', (t) => {
  const { room, me } = table(t, 3);
  room.leave(me.id);
  assert.ok(room.isEmpty());
  assert.equal(room.hostId, null);
  assert.equal(room.anyoneConnected(), false);
});

test('datorspelarna spelar en hel match medan jag bara sitter med', (t) => {
  const { room, me, until } = table(t, 3);
  room.setRounds(me.id, 5);
  room.start(me.id);
  until(() => room.phase === 'finished');
  assert.ok(room.members.filter((m) => m.bot).every((m) => m.history.length > 0));
});

test('turnering och spelarledd dealer fungerar med datorspelare', (t) => {
  const { room, me, until } = table(t, 5, 1);
  room.start(me.id);
  until(() => room.phase === 'finished');
  assert.equal(room.standings()[0].place, 1);
  assert.equal(room.standings().filter((p) => p.eliminated).length, 4);
});

test('nästa runda börjar direkt när alla riktiga spelare är klara', (t) => {
  const { room, me, until } = table(t, 1);
  const friend = room.join('Bo');
  room.start(me.id);
  until(() => room.phase === 'results');
  assert.deepEqual(room.view(me.id).ready, { mine: false, left: 2 });
  room.ready(me.id);
  assert.equal(room.phase, 'results');
  assert.deepEqual(room.view(me.id).ready, { mine: true, left: 1 });
  room.ready(friend.id);
  assert.equal(room.phase, 'betting');
  assert.equal(room.round, 2);
});

test('spela direkt startar en match mot datorspelare', async (t) => {
  const game = createGameServer();
  await new Promise((r) => { game.server.listen(0, r); });
  const s = io(`http://localhost:${game.server.address().port}`, { transports: ['websocket'] });
  t.after(async () => { s.close(); await game.close(); });
  const state = new Promise((r) => { s.on('state', (v) => v.phase === 'betting' && r(v)); });
  const reply = await s.emitWithAck('create', { name: 'Anna', bots: 3 });
  assert.ok(reply.ok, reply.error);
  const v = await state;
  assert.equal(v.players.length, 4);
  assert.equal(v.players.filter((p) => p.bot).length, 3);
  assert.equal(v.hostId, v.you);
});
