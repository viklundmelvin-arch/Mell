'use strict';
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');
const { Room, GameError, MODES, STAKES, MAX_PLAYERS } = require('./game/room');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // utan I, O, 0 och 1 som lätt förväxlas
const MAX_ROOMS = 500;
const EMPTY_ROOM_MS = 10 * 60 * 1000;
const EMOJIS = ['👏', '😂', '😱', '😭', '🔥', '🍀'];

// 3D-biblioteket är stort, så det packas en gång och skickas komprimerat
const LIB = Object.fromEntries(['three.module.js', 'three.core.js'].map((name) => [name,
  zlib.gzipSync(fs.readFileSync(path.join(__dirname, 'node_modules/three/build', name)))]));
const LIB_TAG = `"three-${JSON.parse(fs.readFileSync(path.join(__dirname, 'node_modules/three/package.json'), 'utf8')).version}"`;

function createGameServer({ timings } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/halsa', (_req, res) => res.send('ok'));
  app.get('/three/:file', (req, res, next) => {
    const body = Object.hasOwn(LIB, req.params.file) && LIB[req.params.file];
    if (!body) return next();
    res.set({ 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400', ETag: LIB_TAG, Vary: 'Accept-Encoding' });
    if (req.fresh) return res.status(304).end();
    if (!req.acceptsEncodings('gzip')) return res.send(zlib.gunzipSync(body));
    return res.set('Content-Encoding', 'gzip').send(body);
  });
  app.use(express.static(path.join(__dirname, 'public')));

  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 10000 });
  const rooms = new Map();
  const sockets = new Map(); // spelar-id -> socket

  function broadcast(room) {
    for (const m of room.members) sockets.get(m.id)?.emit('state', room.view(m.id));
  }

  function newRoom() {
    if (rooms.size >= MAX_ROOMS) throw new GameError('The server is full right now. Try again later.');
    let code;
    do code = Array.from({ length: 4 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
    while (rooms.has(code));
    const room = new Room({ code, timings, onChange: broadcast });
    rooms.set(code, room);
    return room;
  }

  function closeRoom(room) {
    room.destroy();
    rooms.delete(room.code);
  }

  const sweep = setInterval(() => {
    for (const room of rooms.values()) {
      if (room.anyoneConnected()) room.emptySince = null;
      else if (!room.emptySince) room.emptySince = Date.now();
      else if (Date.now() - room.emptySince > EMPTY_ROOM_MS) closeRoom(room);
    }
  }, 60000);
  sweep.unref();

  io.on('connection', (socket) => {
    let room = null;
    let member = null;
    let lastReaction = 0;
    let lastChat = 0;

    function attach(r, m) {
      const old = sockets.get(m.id);
      sockets.set(m.id, socket);
      room = r;
      member = m;
      if (old && old !== socket) {
        old.emit('replaced');
        old.disconnect(true);
      }
      socket.emit('chatlog', r.chat || []);
      return { code: r.code, token: m.token, name: m.name };
    }

    // Alla anrop svarar med { ok, ... } eller { ok: false, error }
    function on(event, handler) {
      socket.on(event, (data, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          reply({ ok: true, ...handler(data && typeof data === 'object' ? data : {}) });
        } catch (err) {
          if (!(err instanceof GameError)) console.error(`Error in ${event}:`, err);
          reply({ ok: false, error: err instanceof GameError ? err.message : 'Something went wrong.' });
        }
      });
    }

    const findRoom = (code) => rooms.get(typeof code === 'string' ? code.trim().toUpperCase() : '');
    const requireRoom = () => { if (!room) throw new GameError('You are not in a room.'); };
    const requireNoRoom = () => { if (room) throw new GameError('You are already in a room.'); };

    on('create', ({ name, avatar, mode = 0, level = 0, bots = 0, open = false }) => {
      requireNoRoom();
      Room.cleanName(name);
      if (!MODES.includes(mode)) throw new GameError('Unknown game mode.');
      if (!STAKES[level]) throw new GameError('Unknown stakes.');
      const r = newRoom();
      Object.assign(r, { mode, level, stakes: STAKES[level], public: open === true });
      const m = r.join(name, avatar);
      const session = attach(r, m);
      // Spela ensam: bordet fylls med datorspelare
      if (Number.isInteger(bots) && bots > 0) {
        for (let i = 0; i < Math.min(bots, 5); i++) r.addBot(m.id);
      }
      broadcast(r);
      return session;
    });

    on('join', ({ name, avatar, code }) => {
      requireNoRoom();
      const r = findRoom(code);
      if (!r) throw new GameError('There is no room with that code.');
      const session = attach(r, r.join(name, avatar));
      broadcast(r);
      return session;
    });

    on('resume', ({ code, token, onlyIfAway }) => {
      requireNoRoom();
      const r = findRoom(code);
      const m = typeof token === 'string' ? r?.byToken(token) : null;
      if (!m) return { status: 'gone' };
      if (onlyIfAway && m.connected) return { status: 'busy', name: m.name };
      const session = attach(r, m);
      r.reconnect(m.id);
      return { status: 'resumed', ...session };
    });

    on('leave', () => {
      requireRoom();
      const [r, m] = [room, member];
      room = member = null;
      sockets.delete(m.id);
      r.leave(m.id);
      if (r.isEmpty()) closeRoom(r);
    });

    on('rounds', ({ rounds }) => { requireRoom(); room.setRounds(member.id, rounds); });
    on('mode', ({ mode }) => { requireRoom(); room.setMode(member.id, mode); });
    on('stakes', ({ level }) => { requireRoom(); room.setStakes(member.id, level); });
    // Öppna bord som vem som helst får sätta sig vid
    on('rooms', () => ({
      rooms: [...rooms.values()].filter((r) => r.public && r.anyoneConnected() && (r.members.length < MAX_PLAYERS || (r.phase === 'lobby' && r.members.some((m) => m.bot))))
        .slice(0, 30).map((r) => ({ code: r.code, host: r.get(r.hostId)?.name || '', avatar: r.get(r.hostId)?.avatar || null, mode: r.mode, level: r.level, waiting: r.phase === 'lobby', people: r.members.filter((m) => !m.bot && !m.left).length, bots: r.members.filter((m) => m.bot).length })),
    }));
    on('sit', ({ seat }) => { requireRoom(); room.sit(member.id, seat); });
    on('public', ({ open }) => { requireRoom(); room.setPublic(member.id, open); });
    on('addbot', () => { requireRoom(); room.addBot(member.id); });
    on('removebot', ({ id }) => { requireRoom(); room.removeBot(member.id, id); });
    on('ready', () => { requireRoom(); room.ready(member.id); });
    on('rebuy', () => { requireRoom(); room.rebuy(member.id); });
    on('sitout', () => { requireRoom(); room.sitOut(member.id); });
    on('start', () => { requireRoom(); room.start(member.id); });
    on('again', () => { requireRoom(); room.playAgain(member.id); });
    on('bet', ({ amount, pairs, plus3 }) => { requireRoom(); room.bet(member.id, amount, pairs, plus3); });
    on('drink', ({ item }) => { requireRoom(); room.drink(member.id, item); });
    on('deal', () => { requireRoom(); room.dealerAct(member.id); });
    on('profile', ({ name, avatar }) => { requireRoom(); room.setProfile(member.id, name, avatar); });
    on('action', ({ action, seq }) => { requireRoom(); room.act(member.id, action, seq); });

    on('react', ({ emoji }) => {
      requireRoom();
      if (!EMOJIS.includes(emoji) || Date.now() - lastReaction < 500) return;
      lastReaction = Date.now();
      for (const m of room.members) sockets.get(m.id)?.emit('reaction', { id: member.id, emoji });
    });

    on('chat', ({ text }) => {
      requireRoom();
      if (typeof text !== 'string') throw new GameError('Write a message first.');
      const clean = [...text.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, 200).join('');
      if (!clean) throw new GameError('Write a message first.');
      if (Date.now() - lastChat < 600) throw new GameError('Slow down a little.');
      lastChat = Date.now();
      const message = { id: member.id, name: member.name, avatar: member.avatar, text: clean };
      room.chat = [...(room.chat || []), message].slice(-50);
      for (const m of room.members) sockets.get(m.id)?.emit('chat', message);
    });

    socket.on('disconnect', () => {
      if (!member || sockets.get(member.id) !== socket) return;
      sockets.delete(member.id);
      room.disconnect(member.id);
    });
  });

  function close() {
    clearInterval(sweep);
    [...rooms.values()].forEach(closeRoom);
    return new Promise((resolve) => { io.close(() => resolve()); });
  }

  return { app, server, io, rooms, close };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { server } = createGameServer();
  server.on('error', (err) => {
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other program or set another PORT.` : err);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`The game is running: http://localhost:${port}`);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`On the same wifi: http://${a.address}:${port}`);
    }
  });
}

module.exports = { createGameServer };
