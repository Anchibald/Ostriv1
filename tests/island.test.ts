import { test } from 'tap';
import { buildApp } from '../src/app.js';
import { io as Client, Socket } from 'socket.io-client';

const call = (c: Socket, ev: string, payload?: any) =>
  new Promise<any>((resolve) => (payload === undefined ? c.emit(ev, resolve) : c.emit(ev, payload, resolve)));

test('події дня і приплив через сервер', async (t) => {
  const fastify = buildApp();
  await fastify.listen({ port: 0 });
  const url = `http://localhost:${(fastify.server.address() as any).port}`;
  const gm = Client(url, { transports: ['websocket'] });
  const player = Client(url, { transports: ['websocket'] });
  t.teardown(async () => { gm.close(); player.close(); await fastify.close(); });

  const { sessionId, gmKey } = await call(gm, 'create-session');
  const join = await call(player, 'join-session', { sessionId, name: 'Оля', startingItem: 'Ніж' });
  t.ok(join.success);

  const denied = await call(gm, 'gm-next-day', { sessionId, gmKey: 'чужий' });
  t.notOk(denied.success, 'без ключа ведучого подію не витягнути');

  const d1 = await call(gm, 'gm-next-day', { sessionId, gmKey });
  t.ok(d1.success);
  t.equal(d1.day, 1, 'перша подія — на день 1');
  t.ok(d1.event.name, 'подія має назву');

  const d2 = await call(gm, 'gm-next-day', { sessionId, gmKey });
  t.equal(d2.day, 2, 'далі день +1');
  t.not(d2.event.id, d1.event.id, 'без повторів');

  const rr = await call(gm, 'gm-reroll-event', { sessionId, gmKey });
  t.ok(rr.success);
  t.not(rr.event.id, d2.event.id, 'перекинуто на іншу');

  const un = await call(gm, 'gm-undo-event', { sessionId, gmKey });
  t.equal(un.day, 1, 'скасування повертає день 1');

  const playerId = join.characterId;
  const tide = await call(gm, 'gm-tide', { sessionId, gmKey, playerId });
  t.ok(tide.success);
  t.equal(tide.playerName, 'Оля');

  const reconnect = await call(gm, 'reconnect-gm', { sessionId, gmKey });
  const inv = reconnect.session.players[playerId].inventory.map((i: any) => i.name);
  t.ok(inv.includes(tide.item.name), 'знахідка в інвентарі гравця');

  const undoT = await call(gm, 'gm-undo-tide', { sessionId, gmKey });
  t.ok(undoT.success);
  const after = await call(gm, 'reconnect-gm', { sessionId, gmKey });
  t.same(after.session.players[playerId].inventory.map((i: any) => i.name), ['Ніж'], 'скасований приплив прибрано з інвентарю');

  const off = await call(gm, 'gm-set-event-off', { sessionId, gmKey, off: [1, 2, 999] });
  t.same(off.off, [1, 2], 'невідомі id відкинуто');

  // Гравець перезавантажив сторінку: новий сокет, той самий playerId
  const player2 = Client(url, { transports: ['websocket'] });
  const rejoin = await call(player2, 'join-session', { sessionId, name: 'Оля', playerId });
  t.equal(rejoin.characterId, playerId, 'після перезавантаження — той самий персонаж');
  const gotLog = new Promise<any>((resolve) => gm.on('new-log', (l: any) => l.type === 'chat' && resolve(l)));
  player2.emit('send-message', { sessionId, message: 'привіт' });
  t.equal((await gotLog).sender, 'Оля', 'повідомлення підписане ім\'ям гравця, а не «Провідник»');
  player2.close();

  await call(gm, 'delete-session', { sessionId, gmKey });
});
