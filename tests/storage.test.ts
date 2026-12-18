import { test } from 'tap';
import { openPgStore, Query } from '../src/storage/index.js';

// Імітація Postgres у пам'яті: перевіряємо, що сховище пише тільки змінене і відновлюється після «перезапуску»
function fakePg() {
  const table = new Map<string, any>();
  const log: string[] = [];
  const query: Query = async (sql, params = []) => {
    const s = sql.trim().toLowerCase();
    if (s.startsWith('create')) return { rows: [] };
    if (s.startsWith('select')) return { rows: [...table].map(([id, data]) => ({ id, data: JSON.parse(JSON.stringify(data)) })) };
    if (s.startsWith('insert')) { table.set(params[0] as string, JSON.parse(params[1] as string)); log.push('upsert ' + params[0]); return { rows: [] }; }
    if (s.startsWith('delete')) { table.delete(params[0] as string); log.push('delete ' + params[0]); return { rows: [] }; }
    throw new Error('unexpected sql ' + sql);
  };
  return { table, log, query };
}

test('Postgres-сховище: зберігає, пише лише зміни, відновлюється', async (t) => {
  const pg = fakePg();
  const a = await openPgStore({ sessions: {} as Record<string, any> }, pg.query);
  a.data.sessions.s1 = { islandName: 'Туманна Бухта', day: 1 };
  a.data.sessions.s2 = { islandName: 'Риф Одинака', day: 1 };
  await a.write();
  t.same(pg.log, ['upsert s1', 'upsert s2']);

  a.data.sessions.s1.day = 2;
  await a.write();
  t.same(pg.log.slice(2), ['upsert s1'], 'друга сесія не змінилась — не переписується');

  delete a.data.sessions.s2;
  await a.write();
  t.same(pg.log.slice(3), ['delete s2']);

  // «Перезапуск сервера»
  const b = await openPgStore({ sessions: {} as Record<string, any> }, pg.query);
  t.same(b.data.sessions, { s1: { islandName: 'Туманна Бухта', day: 2 } }, 'стан відновлено з бази');
  await b.write();
  t.equal(pg.log.length, 4, 'після відновлення нічого зайвого не пишеться');
});
