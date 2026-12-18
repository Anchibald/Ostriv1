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

  // Споживання на новий день і ручні зміни ведучого
  const before = (await call(gm, 'reconnect-gm', { sessionId, gmKey })).session.players[playerId];
  await call(gm, 'gm-update-player', { sessionId, gmKey, playerId, delta: { food: -before.food } });
  const nd = await call(gm, 'gm-next-day', { sessionId, gmKey });
  const p1 = (await call(gm, 'reconnect-gm', { sessionId, gmKey })).session.players[playerId];
  t.equal(p1.water, before.water - 1, 'вода −1 за день');
  t.equal(p1.hp, before.hp - 2, 'без їжі й укриття −2 ❤️');
  await call(gm, 'gm-undo-event', { sessionId, gmKey });
  const p2 = (await call(gm, 'reconnect-gm', { sessionId, gmKey })).session;
  t.equal(p2.players[playerId].hp, before.hp, '«Назад» повертає здоров\'я');
  t.equal(p2.day, nd.day - 1, '«Назад» повертає день');
  const sh = await call(gm, 'gm-update-player', { sessionId, gmKey, playerId, hasShelter: true, delta: { hp: 99 } });
  t.ok(sh.player.hasShelter);
  t.equal(sh.player.hp, sh.player.maxHp, 'здоров\'я не більше максимуму');

  // Інвентар, передачі, табір
  const pB = Client(url, { transports: ['websocket'] });
  const gmSeesJoin = new Promise<any>((res) => gm.once('session-update', res));
  const joinB = await call(pB, 'join-session', { sessionId, name: 'Тарас' });
  t.ok((await gmSeesJoin).players[joinB.characterId], 'ведучий одразу бачить нового гравця');
  const sess = () => call(gm, 'reconnect-gm', { sessionId, gmKey }).then((r) => r.session);
  t.ok((await call(player, 'player-inventory', { sessionId, action: 'add', name: 'Палиця' })).success);
  let olya = (await sess()).players[playerId];
  const stick = olya.inventory.find((i: any) => i.name === 'Палиця');
  await call(player, 'player-inventory', { sessionId, action: 'inc', itemId: stick.id });
  t.ok((await call(player, 'player-transfer', { sessionId, to: joinB.characterId, itemId: stick.id })).success);
  t.ok((await call(player, 'player-transfer', { sessionId, to: 'camp', resource: 'water' })).success);
  let st = await sess();
  t.equal(st.players[playerId].inventory.find((i: any) => i.name === 'Палиця').quantity, 1, 'у відправника лишилась 1 палиця');
  t.equal(st.players[joinB.characterId].inventory[0].name, 'Палиця', 'отримувач має палицю');
  t.equal(st.campInventory.water, 1, 'вода в таборі');
  t.ok((await call(pB, 'camp-take', { sessionId, resource: 'water' })).success);
  t.notOk((await call(pB, 'camp-take', { sessionId, resource: 'water' })).success, 'табір порожній');
  t.notOk((await call(gm, 'player-transfer', { sessionId, to: 'camp', resource: 'food' })).success, 'ведучий без персонажа не передає');

  // Нове з старої версії: ведучий змінює інвентар, половинки їжі/води, гравець сам змінює показники, передача кількох
  t.ok((await call(gm, 'gm-inventory', { sessionId, gmKey, playerId: joinB.characterId, action: 'add', name: 'Сокира' })).success, 'ведучий дає предмет');
  t.notOk((await call(gm, 'gm-inventory', { sessionId, gmKey: 'wrong', playerId: joinB.characterId, action: 'add', name: 'X' })).success, 'без ключа ведучого не можна');
  let axe = (await sess()).players[joinB.characterId].inventory.find((i: any) => i.name === 'Сокира');
  await call(gm, 'gm-inventory', { sessionId, gmKey, playerId: joinB.characterId, action: 'inc', itemId: axe.id });
  await call(gm, 'gm-inventory', { sessionId, gmKey, playerId: joinB.characterId, action: 'inc', itemId: axe.id });
  t.equal((await sess()).players[joinB.characterId].inventory.find((i: any) => i.name === 'Сокира').quantity, 3, 'ведучий +1 +1');
  const f0 = (await sess()).players[joinB.characterId].food;
  await call(gm, 'gm-update-player', { sessionId, gmKey, playerId: joinB.characterId, delta: { food: 0.5 } });
  t.equal((await sess()).players[joinB.characterId].food, f0 + 0.5, 'їжа +0,5');
  const hp0 = (await sess()).players[joinB.characterId].hp;
  t.ok((await call(pB, 'player-update', { sessionId, delta: { hp: -1, water: -0.5 }, hasShelter: true })).success);
  st = await sess();
  t.equal(st.players[joinB.characterId].hp, hp0 - 1, 'гравець сам −1 ❤️');
  t.equal(st.players[joinB.characterId].hasShelter, true, 'гравець сам вмикає укриття');
  t.ok(st.logs.some((l: any) => String(l.message).startsWith('✏️ Тарас')), 'зміна гравця видна в журналі');
  t.notOk((await call(gm, 'player-update', { sessionId, delta: { hp: 1 } })).success, 'ведучий без персонажа не змінює через player-update');
  t.ok((await call(pB, 'player-transfer', { sessionId, to: 'camp', itemId: axe.id, amount: 2 })).success, 'передати 2 сокири');
  t.notOk((await call(pB, 'player-transfer', { sessionId, to: 'camp', itemId: axe.id, amount: 5 })).success, 'стільки немає');
  st = await sess();
  t.equal(st.campInventory.items.find((i: any) => i.name === 'Сокира').quantity, 2, 'у таборі 2 сокири');
  t.equal(st.players[joinB.characterId].inventory.find((i: any) => i.name === 'Сокира').quantity, 1, 'у Тараса 1 сокира');
  pB.close();

  // День/ніч і таймер
  t.equal((await call(gm, 'gm-toggle-night', { sessionId, gmKey })).isNight, true);
  const tm = await call(gm, 'gm-timer', { sessionId, gmKey, action: 'start', seconds: 90 });
  t.ok(tm.timer.isRunning && tm.timer.endsAt, 'таймер пішов');
  const tp = await call(gm, 'gm-timer', { sessionId, gmKey, action: 'pause' });
  t.ok(!tp.timer.isRunning && tp.timer.remaining > 85 && tp.timer.remaining <= 90, 'пауза зберігає залишок');
  t.equal((await call(gm, 'gm-timer', { sessionId, gmKey, action: 'reset' })).timer.remaining, 90);

  await call(gm, 'delete-session', { sessionId, gmKey });
});
