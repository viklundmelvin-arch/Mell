'use strict';
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const { Server } = require('socket.io');
const { Room, GameError, MODES } = require('./game/room');

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // utan I, O, 0 och 1 som lätt förväxlas
const MAX_ROOMS = 500;
const EMPTY_ROOM_MS = 10 * 60 * 1000;
const EMOJIS = ['👏', '😂', '😱', '😭', '🔥', '🍀'];

function createGameServer({ timings } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.get('/halsa', (_req, res) => res.send('ok'));
  app.use(express.static(path.join(__dirname, 'public')));

  const server = http.createServer(app);
  const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000, maxHttpBufferSize: 10000 });
  const rooms = new Map();
  const sockets = new Map(); // spelar-id -> socket

  function broadcast(room) {
    for (const m of room.members) sockets.get(m.id)?.emit('state', room.view(m.id));
  }

  function newRoom() {
    if (rooms.size >= MAX_ROOMS) throw new GameError('Servern är full just nu. Försök senare.');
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

    function attach(r, m) {
      const old = sockets.get(m.id);
      sockets.set(m.id, socket);
      room = r;
      member = m;
      if (old && old !== socket) {
        old.emit('replaced');
        old.disconnect(true);
      }
      return { code: r.code, token: m.token, name: m.name };
    }

    // Alla anrop svarar med { ok, ... } eller { ok: false, error }
    function on(event, handler) {
      socket.on(event, (data, ack) => {
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          reply({ ok: true, ...handler(data && typeof data === 'object' ? data : {}) });
        } catch (err) {
          if (!(err instanceof GameError)) console.error(`Fel i ${event}:`, err);
          reply({ ok: false, error: err instanceof GameError ? err.message : 'Något gick fel.' });
        }
      });
    }

    const findRoom = (code) => rooms.get(typeof code === 'string' ? code.trim().toUpperCase() : '');
    const requireRoom = () => { if (!room) throw new GameError('Du är inte med i något rum.'); };
    const requireNoRoom = () => { if (room) throw new GameError('Du är redan med i ett rum.'); };

    on('create', ({ name, avatar, mode = 0 }) => {
      requireNoRoom();
      Room.cleanName(name);
      if (!MODES.includes(mode)) throw new GameError('Okänt spelläge.');
      const r = newRoom();
      r.mode = mode;
      const m = r.join(name, avatar);
      const session = attach(r, m);
      broadcast(r);
      return session;
    });

    on('join', ({ name, avatar, code }) => {
      requireNoRoom();
      const r = findRoom(code);
      if (!r) throw new GameError('Det finns inget rum med den koden.');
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
    on('start', () => { requireRoom(); room.start(member.id); });
    on('again', () => { requireRoom(); room.playAgain(member.id); });
    on('bet', ({ amount, pairs, plus3 }) => { requireRoom(); room.bet(member.id, amount, pairs, plus3); });
    on('deal', () => { requireRoom(); room.dealerAct(member.id); });
    on('profile', ({ name, avatar }) => { requireRoom(); room.setProfile(member.id, name, avatar); });
    on('action', ({ action, seq }) => { requireRoom(); room.act(member.id, action, seq); });

    on('react', ({ emoji }) => {
      requireRoom();
      if (!EMOJIS.includes(emoji) || Date.now() - lastReaction < 500) return;
      lastReaction = Date.now();
      for (const m of room.members) sockets.get(m.id)?.emit('reaction', { id: member.id, emoji });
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
    console.error(err.code === 'EADDRINUSE' ? `Port ${port} används redan. Stäng det andra programmet eller välj en annan port med PORT.` : err);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`Spelet är igång: http://localhost:${port}`);
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list) if (a.family === 'IPv4' && !a.internal) console.log(`På samma wifi:   http://${a.address}:${port}`);
    }
  });
}

module.exports = { createGameServer };
