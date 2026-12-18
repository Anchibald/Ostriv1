// Перевірка навантаження: ведучий + 20 гравців в одній сесії.
// Запуск локально: npx tsx scripts/load-test.ts
// Проти сервера в інтернеті: npx tsx scripts/load-test.ts https://адреса-гри.onrender.com
import { io as Client, Socket } from 'socket.io-client';
import { buildApp } from '../src/app.js';

const N = 20;
const call = (c: Socket, ev: string, payload?: any) =>
  new Promise<any>((resolve) => (payload === undefined ? c.emit(ev, resolve) : c.emit(ev, payload, resolve)));

async function main() {
  let url = process.argv[2];
  let app: ReturnType<typeof buildApp> | undefined;
  if (!url) {
    app = buildApp();
    await app.listen({ port: 0 });
    url = `http://localhost:${(app.server.address() as any).port}`;
  }
  const gm = Client(url, { transports: ['websocket'] });
  const { sessionId, gmKey } = await call(gm, 'create-session');
  const players = Array.from({ length: N }, () => Client(url!, { transports: ['websocket'] }));
  let t = Date.now();
  await Promise.all(players.map((p, i) => call(p, 'join-session', { sessionId, name: `Гравець ${i + 1}`, startingItem: 'Ніж' })));
  console.log(`${N} гравців приєдналися за ${Date.now() - t} мс`);

  // Усі одночасно кидають d6, ведучий бачить усі ${N} кидків
  t = Date.now();
  const rolls = new Promise<void>((resolve) => { let n = 0; gm.on('new-log', (l: any) => { if (l.type === 'roll' && ++n === N) resolve(); }); });
  players.forEach((p) => p.emit('send-message', { sessionId, message: '/roll 1d6' }));
  await rolls;
  console.log(`${N} кидків дійшли до ведучого за ${Date.now() - t} мс`);

  // Новий день: кожен гравець отримує оновлений стан
  await call(gm, 'gm-next-day', { sessionId, gmKey });
  t = Date.now();
  const updates = Promise.all(players.map((p) => new Promise((r) => p.once('session-update', r))));
  await call(gm, 'gm-next-day', { sessionId, gmKey });
  await updates;
  const ms = Date.now() - t;
  console.log(`«Новий день» дійшов до всіх ${N} гравців за ${ms} мс`);

  await call(gm, 'delete-session', { sessionId, gmKey });
  [gm, ...players].forEach((c) => c.close());
  await app?.close();
  console.log(ms < 1000 ? 'OK: затримка менше 1 с' : 'УВАГА: затримка більше 1 с');
  process.exit(ms < 1000 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
