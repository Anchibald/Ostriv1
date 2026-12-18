// Сховище сесій з одним інтерфейсом { data, write() } (як у lowdb):
// - немає DATABASE_URL → файл db.json (локальна розробка, тести);
// - є DATABASE_URL → Postgres (Neon): одна сесія = один рядок jsonb.
// Увесь стан тримається в пам'яті, write() зберігає лише сесії, що змінилися.
import { JSONFilePreset } from 'lowdb/node';

export interface Store<T extends { sessions: Record<string, unknown> }> {
  data: T;
  write(): Promise<void>;
}

export type Query = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;

export async function openStore<T extends { sessions: Record<string, unknown> }>(defaultData: T, file = 'db.json'): Promise<Store<T>> {
  const url = process.env.DATABASE_URL;
  if (!url) return JSONFilePreset<T>(file, defaultData);
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 3, ssl: url.includes('localhost') ? undefined : { rejectUnauthorized: false } });
  return openPgStore(defaultData, (sql, params) => pool.query(sql, params as any[]));
}

export async function openPgStore<T extends { sessions: Record<string, unknown> }>(defaultData: T, query: Query): Promise<Store<T>> {
  await query(`create table if not exists ostriv_sessions (
    id text primary key,
    data jsonb not null,
    updated_at timestamptz not null default now()
  )`);
  const { rows } = await query('select id, data from ostriv_sessions');
  const data = { ...defaultData, sessions: {} as Record<string, unknown> } as T;
  const saved = new Map<string, string>();
  for (const r of rows) {
    data.sessions[r.id] = r.data;
    saved.set(r.id, JSON.stringify(r.data));
  }

  // Записи йдуть по черзі, щоб дві швидкі дії не перегнали одна одну
  let chain: Promise<void> = Promise.resolve();
  const flush = async () => {
    for (const [id, s] of Object.entries(data.sessions)) {
      const json = JSON.stringify(s);
      if (saved.get(id) === json) continue;
      await query(
        `insert into ostriv_sessions (id, data, updated_at) values ($1, $2::jsonb, now())
         on conflict (id) do update set data = excluded.data, updated_at = now()`,
        [id, json],
      );
      saved.set(id, json);
    }
    for (const id of [...saved.keys()]) {
      if (!(id in data.sessions)) {
        await query('delete from ostriv_sessions where id = $1', [id]);
        saved.delete(id);
      }
    }
  };
  return {
    data,
    write() {
      chain = chain.then(flush, flush);
      return chain;
    },
  };
}
