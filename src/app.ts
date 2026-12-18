import Fastify from 'fastify';
import socketio from 'fastify-socket.io';
import type { Server as IOServer } from 'socket.io';

declare module 'fastify' {
  interface FastifyInstance {
    io: IOServer;
  }
}
import { openStore } from './storage/index.js';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ISLAND_EVENTS, TIDE_ITEMS } from './data/islandTables.js';
import { DeckState, draw, emptyDeck, ensureDeck, rerollLast, undoLast } from './game/deck.js';

const EVENT_IDS = ISLAND_EVENTS.map((e) => e.id);
const TIDE_IDS = TIDE_ITEMS.map((i) => i.id);

interface InventoryItem {
  id: string;
  name: string;
  quantity: number;
}

interface LogEntry {
  type: 'chat' | 'roll' | 'system' | 'emote';
  sender?: string;
  message?: string;
  dice?: string;
  result?: string;
  timestamp: string;
}

interface Character {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  food: number;
  water: number;
  hasShelter: boolean;
  inventory: InventoryItem[];
}

interface SessionData {
  islandName: string;
  gmKey: string;
  createdAt: string;
  day: number;
  isNight: boolean;
  timer: {
    duration: number;
    remaining: number;
    isRunning: boolean;
    /** коли таймер закінчиться (ISO), якщо він іде; клієнти рахують від цього */
    endsAt?: string | null;
  };
  campInventory: {
    food: number;
    water: number;
    items: InventoryItem[];
  };
  players: Record<string, Character>;
  logs: LogEntry[];
  /** колода подій дня (29 подій, без повторів) */
  eventDeck?: DeckState;
  /** колода припливу (30 предметів, без повторів) */
  tideDeck?: DeckState;
  /** стан гравців перед останнім «Новим днем» — щоб «Назад» скасував і споживання */
  beforeDay?: { day: number; players: Record<string, Character> };
}

interface Data {
  sessions: Record<string, SessionData>;
}

const ISLAND_NAMES = [
  "Острів Загублених Душ",
  "Берег Скелетів",
  "Туманна Бухта",
  "Риф Одинака",
  "Зелений Пекло",
  "Острів Диких Квітів",
  "Скеля Бур",
  "Затока Спокою"
];

export function buildApp(opts = {}) {
  const fastify = Fastify(opts);

  fastify.register(socketio, {
    cors: {
      origin: '*'
    }
  });

  const defaultData: Data = { sessions: {} };
  let db: any;

  const getDb = async () => {
    if (!db) {
      db = await openStore<Data>(defaultData, 'db.json');
    }
    return db;
  };

  fastify.ready().then(async () => {
    const database = await getDb();

    fastify.io.on('connection', (socket) => {
      // GM отримує список своїх сесій (за gmKey, але для MVP поки що всі сесії)
      // Ведучий бачить лише острови, ключі яких збережені в його браузері: keys = { sessionId: gmKey }
      socket.on('get-sessions', async (keys: Record<string, string> | ((l: unknown) => void), cb?: (l: unknown) => void) => {
        const callback = typeof keys === 'function' ? keys : cb;
        const own = typeof keys === 'object' && keys ? keys : {};
        const sessionsList = Object.entries(database.data.sessions as Record<string, SessionData>)
          .filter(([id, data]) => own[id] && own[id] === data.gmKey)
          .map(([id, data]) => ({
            id,
            islandName: data.islandName,
            createdAt: data.createdAt,
            playersCount: Object.keys(data.players).length
          }));
        callback?.(sessionsList);
      });

      // GM створює нову сесію
      socket.on('create-session', async (callback) => {
        const sessionId = Math.random().toString(36).substring(2, 9);
        const gmKey = Math.random().toString(36).substring(2, 15);
        const islandName = ISLAND_NAMES[Math.floor(Math.random() * ISLAND_NAMES.length)];
        
        const newSession: SessionData = {
          islandName,
          gmKey,
          createdAt: new Date().toISOString(),
          day: 1,
          isNight: false,
          timer: { duration: 0, remaining: 0, isRunning: false },
          campInventory: { food: 0, water: 0, items: [] },
          players: {},
          eventDeck: emptyDeck(),
          tideDeck: emptyDeck(),
          logs: [{
            type: 'system',
            message: `Експедиція на ${islandName} розпочалася. ID: ${sessionId}`,
            timestamp: new Date().toISOString()
          }]
        };

        database.data.sessions[sessionId] = newSession;
        await database.write();
        socket.join(sessionId);
        socket.data.gmSessionId = sessionId;
        callback({ sessionId, gmKey, islandName });
      });

      // GM видаляє сесію
      socket.on('delete-session', async ({ sessionId, gmKey }, callback) => {
        const session = database.data.sessions[sessionId];
        if (session && session.gmKey === gmKey) {
          delete database.data.sessions[sessionId];
          await database.write();
          callback({ success: true });
        } else {
          callback({ success: false });
        }
      });

      // Перевірка прав Провідника (GM)
      socket.on('reconnect-gm', async ({ sessionId, gmKey }, callback) => {
        const session = database.data.sessions[sessionId];
        if (session && session.gmKey === gmKey) {
          socket.join(sessionId);
          socket.data.gmSessionId = sessionId;
          callback({ success: true, session });
        } else {
          callback({ success: false });
        }
      });

      // Гравець створює персонажа та приєднується
      socket.on('join-session', async ({ sessionId, name, startingItem, playerId }, callback) => {
        const session = database.data.sessions[sessionId] as SessionData | undefined;
        if (session) {
          socket.join(sessionId);
          // Гравець впізнається за постійним playerId (з localStorage), а для старих записів — за ім'ям
          let character = (playerId && session.players[playerId]) || Object.values(session.players).find(p => p.name === name);
          
          if (!character) {
            const newId = Math.random().toString(36).substring(2, 12);
            character = {
              id: newId,
              name,
              hp: 10,
              maxHp: 10,
              food: 3,
              water: 3,
              hasShelter: false,
              inventory: startingItem ? [{ id: Math.random().toString(36).substring(7), name: startingItem, quantity: 1 }] : []
            };
            session.players[newId] = character;
            
            session.logs.push({
              type: 'system',
              message: `${name} приєднався до виживання, маючи при собі: ${startingItem || 'нічого'}`,
              timestamp: new Date().toISOString()
            });
            
            await database.write();
            fastify.io.to(sessionId).emit('player-joined', { character, playerId: character.id });
            fastify.io.to(sessionId).emit('session-update', session); // ведучий одразу бачить нового гравця
          }
          
          socket.data.playerId = character.id;
          callback({ success: true, session, characterId: character.id });
        } else {
          callback({ success: false, error: 'Session not found' });
        }
      });


      // ===== Події дня і приплив (тільки ведучий, з перевіркою gmKey) =====
      const gmSession = (sessionId: string, gmKey: string): SessionData | null => {
        const s = database.data.sessions[sessionId] as SessionData | undefined;
        if (!s || s.gmKey !== gmKey) return null;
        s.eventDeck = ensureDeck(s.eventDeck);
        s.tideDeck = ensureDeck(s.tideDeck);
        return s;
      };
      const sysLog = (s: SessionData, sessionId: string, message: string) => {
        const log: LogEntry = { type: 'system', message, timestamp: new Date().toISOString() };
        s.logs.push(log);
        fastify.io.to(sessionId).emit('new-log', log);
      };
      const publish = async (s: SessionData, sessionId: string) => {
        await database.write();
        fastify.io.to(sessionId).emit('session-update', s);
      };
      const reply = (cb: any, payload: any) => { if (typeof cb === 'function') cb(payload); };
      // ❤️ 🍗 💧 і укриття. Їжа й вода можуть мати половинки (крок 0,5), як у старій версії.
      const applyStats = (p: Character, delta: any, hasShelter: unknown) => {
        const changed: string[] = [];
        for (const k of ['hp', 'food', 'water'] as const) {
          let d = Number(delta?.[k]) || 0;
          d = k === 'hp' ? Math.round(d) : Math.round(d * 2) / 2;
          if (!d) continue;
          const before = p[k];
          p[k] = Math.max(0, k === 'hp' ? Math.min(p.maxHp, p[k] + d) : p[k] + d);
          if (p[k] !== before) changed.push(`${k === 'hp' ? '❤️' : k === 'food' ? '🍗' : '💧'} ${p[k] > before ? '+' : '−'}${Math.abs(p[k] - before)}`);
        }
        if (typeof hasShelter === 'boolean' && hasShelter !== p.hasShelter) {
          p.hasShelter = hasShelter;
          changed.push(hasShelter ? '⛺ є укриття' : '⛺ без укриття');
        }
        return changed;
      };
      const newItemId = () => Math.random().toString(36).substring(2, 9);
      const addTo = (inv: InventoryItem[], name: string, qty = 1) => {
        const ex = inv.find((i) => i.name.toLowerCase() === name.toLowerCase());
        if (ex) ex.quantity += qty; else inv.push({ id: newItemId(), name, quantity: qty });
      };
      const takeFrom = (inv: InventoryItem[], itemId: string, qty = 1): InventoryItem | null => {
        const it = inv.find((i) => i.id === itemId);
        if (!it || it.quantity < qty) return null;
        it.quantity -= qty;
        if (it.quantity === 0) inv.splice(inv.indexOf(it), 1);
        return it;
      };
      const changeInventory = (p: Character, action: string, itemId: string, name: unknown): { ok: boolean; error?: string; name?: string; gone?: boolean } => {
        if (action === 'add') {
          const n = String(name || '').trim().slice(0, 60);
          if (!n) return { ok: false, error: 'Порожня назва' };
          addTo(p.inventory, n);
          return { ok: true, name: n };
        }
        if (action === 'inc') {
          const it = p.inventory.find((i) => i.id === itemId);
          if (!it) return { ok: false, error: 'Немає предмета' };
          it.quantity += 1;
          return { ok: true, name: it.name };
        }
        if (action === 'dec') {
          const it = takeFrom(p.inventory, itemId);
          if (!it) return { ok: false, error: 'Немає предмета' };
          return { ok: true, name: it.name, gone: it.quantity === 0 };
        }
        return { ok: false, error: 'Невідома дія' };
      };
      const eventText = (id: number) => { const e = ISLAND_EVENTS.find((x) => x.id === id)!; return `${e.name}. ${e.desc}`; };
      const tideText = (id: number) => { const t = TIDE_ITEMS.find((x) => x.id === id)!; return `${t.name}${t.harmful ? ' (шкідливий!)' : ''}. ${t.desc}`; };

      // «Новий день»: перша подія — на день 1, далі день +1 і нова подія з колоди
      socket.on('gm-next-day', async ({ sessionId, gmKey }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const deck = s.eventDeck!;
        const r = draw(EVENT_IDS, deck);
        if (r.id == null) return reply(cb, { success: false, error: 'Усі події вимкнені' });
        if (deck.history.length) {
          // Новий день: споживання як у старій версії гри — по 1 їжі й воді; нестача їжі, води або укриття = −1 ❤️ за кожне
          s.beforeDay = { day: s.day + 1, players: JSON.parse(JSON.stringify(s.players)) };
          s.day += 1;
          for (const p of Object.values(s.players)) {
            if (p.hp <= 0) continue;
            const why: string[] = [];
            if (p.food < 1) why.push('нестача їжі'); else p.food -= 1;
            if (p.water < 1) why.push('нестача води'); else p.water -= 1;
            if (!p.hasShelter) why.push('немає укриття');
            if (why.length) {
              p.hp = Math.max(0, p.hp - why.length);
              sysLog(s, sessionId, `${p.name} втрачає ${why.length} ❤️: ${why.join(', ')}.${p.hp === 0 ? ' ☠️ Загинув.' : ''}`);
            }
          }
        }
        deck.history.push({ day: s.day, id: r.id });
        if (r.reshuffled) sysLog(s, sessionId, 'Колоду подій перетасовано.');
        sysLog(s, sessionId, `☀️ День ${s.day}. Подія: ${eventText(r.id)}`);
        await publish(s, sessionId);
        reply(cb, { success: true, day: s.day, event: ISLAND_EVENTS.find((e) => e.id === r.id) });
      });

      socket.on('gm-reroll-event', async ({ sessionId, gmKey }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const r = rerollLast(EVENT_IDS, s.eventDeck!);
        if (!r.entry || r.id == null) return reply(cb, { success: false, error: 'Нічого перекидати' });
        sysLog(s, sessionId, `🔄 Подію дня ${r.entry.day} перекинуто: ${eventText(r.id)}`);
        await publish(s, sessionId);
        reply(cb, { success: true, event: ISLAND_EVENTS.find((e) => e.id === r.id) });
      });

      socket.on('gm-undo-event', async ({ sessionId, gmKey }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const last = undoLast(s.eventDeck!);
        if (!last) return reply(cb, { success: false, error: 'Нічого скасовувати' });
        if (s.beforeDay && s.beforeDay.day === last.day) {
          s.players = s.beforeDay.players;
          delete s.beforeDay;
        }
        if (s.eventDeck!.history.length) s.day = Math.max(1, last.day - 1);
        sysLog(s, sessionId, `↩️ Подію дня ${last.day} скасовано.`);
        await publish(s, sessionId);
        reply(cb, { success: true, day: s.day });
      });

      // Увімкнути/вимкнути події в колоді: off — список id вимкнених подій
      socket.on('gm-set-event-off', async ({ sessionId, gmKey, off }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        s.eventDeck!.off = Array.isArray(off) ? off.filter((n: any) => EVENT_IDS.includes(n)) : [];
        await publish(s, sessionId);
        reply(cb, { success: true, off: s.eventDeck!.off });
      });

      // Приплив: предмет з колоди; якщо вказано гравця — кладеться йому в інвентар
      socket.on('gm-tide', async ({ sessionId, gmKey, playerId }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const r = draw(TIDE_IDS, s.tideDeck!);
        const item = TIDE_ITEMS.find((t) => t.id === r.id)!;
        const player = playerId ? s.players[playerId] : undefined;
        s.tideDeck!.history.push({ day: s.day, id: item.id, playerName: player?.name });
        if (player) player.inventory.push({ id: Math.random().toString(36).substring(2, 9), name: item.name, quantity: 1 });
        if (r.reshuffled) sysLog(s, sessionId, 'Предмети припливу перетасовано.');
        sysLog(s, sessionId, `🌊 Приплив${player ? ` для ${player.name}` : ''}: ${tideText(item.id)}`);
        await publish(s, sessionId);
        reply(cb, { success: true, item, playerName: player?.name });
      });

      socket.on('gm-undo-tide', async ({ sessionId, gmKey }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const last = undoLast(s.tideDeck!);
        if (!last) return reply(cb, { success: false, error: 'Нічого скасовувати' });
        const item = TIDE_ITEMS.find((t) => t.id === last.id)!;
        if (last.playerName) {
          const p = Object.values(s.players).find((x) => x.name === last.playerName);
          const idx = p ? p.inventory.findIndex((i) => i.name === item.name) : -1;
          if (p && idx >= 0) p.inventory.splice(idx, 1);
        }
        sysLog(s, sessionId, `↩️ Приплив скасовано: ${item.name}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });

      // Ведучий змінює показники гравця: delta для hp/food/water, або hasShelter
      socket.on('gm-update-player', async ({ sessionId, gmKey, playerId, delta, hasShelter }, cb) => {
        const s = gmSession(sessionId, gmKey);
        const p = s?.players[playerId];
        if (!s || !p) return reply(cb, { success: false, error: 'Немає доступу або гравця' });
        applyStats(p, delta, hasShelter);
        await publish(s, sessionId);
        reply(cb, { success: true, player: p });
      });

      // Ведучий змінює інвентар будь-якого гравця. action: 'add' (name) | 'inc' | 'dec' (itemId)
      socket.on('gm-inventory', async ({ sessionId, gmKey, playerId, action, itemId, name }, cb) => {
        const s = gmSession(sessionId, gmKey);
        const p = s?.players[playerId];
        if (!s || !p) return reply(cb, { success: false, error: 'Немає доступу або гравця' });
        const r = changeInventory(p, action, itemId, name);
        if (!r.ok) return reply(cb, { success: false, error: r.error });
        if (action === 'add') sysLog(s, sessionId, `🎁 Провідник дає ${p.name}: ${r.name}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });


      // День/ніч і спільний таймер
      socket.on('gm-toggle-night', async ({ sessionId, gmKey }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        s.isNight = !s.isNight;
        sysLog(s, sessionId, s.isNight ? '🌙 Настала ніч.' : '☀️ Настав день.');
        await publish(s, sessionId);
        reply(cb, { success: true, isNight: s.isNight });
      });

      // action: 'start' (seconds — нова тривалість, або продовжити з паузи) | 'pause' | 'reset'
      socket.on('gm-timer', async ({ sessionId, gmKey, action, seconds }, cb) => {
        const s = gmSession(sessionId, gmKey);
        if (!s) return reply(cb, { success: false, error: 'Немає доступу' });
        const t = s.timer;
        const left = () => (t.isRunning && t.endsAt ? Math.max(0, Math.round((Date.parse(t.endsAt) - Date.now()) / 1000)) : t.remaining);
        if (action === 'start') {
          const sec = Number(seconds) > 0 ? Math.min(Number(seconds), 6 * 3600) : left();
          if (Number(seconds) > 0) t.duration = sec;
          t.remaining = sec;
          t.isRunning = sec > 0;
          t.endsAt = sec > 0 ? new Date(Date.now() + sec * 1000).toISOString() : null;
          if (sec > 0) sysLog(s, sessionId, `⏳ Таймер: ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
        } else if (action === 'pause') {
          t.remaining = left(); t.isRunning = false; t.endsAt = null;
        } else if (action === 'reset') {
          t.remaining = t.duration; t.isRunning = false; t.endsAt = null;
        } else return reply(cb, { success: false, error: 'Невідома дія' });
        await publish(s, sessionId);
        reply(cb, { success: true, timer: t, now: new Date().toISOString() });
      });

      // Таблиці для екрана ведучого (колода, опис подій і предметів)
      socket.on('get-island-tables', (cb) => reply(cb, { events: ISLAND_EVENTS, tide: TIDE_ITEMS }));


      // ===== Інвентар гравця, передачі і табір (діє гравець цього сокета) =====
      const me = (sessionId: string) => {
        const s = database.data.sessions[sessionId] as SessionData | undefined;
        const p = s && socket.data.playerId ? s.players[socket.data.playerId] : undefined;
        return s && p ? { s, p } : null;
      };
      // action: 'add' (name) | 'inc' | 'dec' (itemId)
      socket.on('player-inventory', async ({ sessionId, action, itemId, name }, cb) => {
        const m = me(sessionId);
        if (!m) return reply(cb, { success: false, error: 'Гравця не знайдено' });
        const { s, p } = m;
        const r = changeInventory(p, action, itemId, name);
        if (!r.ok) return reply(cb, { success: false, error: r.error });
        if (action === 'add') sysLog(s, sessionId, `🎒 ${p.name} додає: ${r.name}`);
        if (r.gone) sysLog(s, sessionId, `🎒 ${p.name} більше не має: ${r.name}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });

      // Гравець сам змінює свої ❤️ 🍗 💧 і укриття; кожна зміна йде в журнал, щоб ведучий бачив
      socket.on('player-update', async ({ sessionId, delta, hasShelter }, cb) => {
        const m = me(sessionId);
        if (!m) return reply(cb, { success: false, error: 'Гравця не знайдено' });
        const { s, p } = m;
        const changed = applyStats(p, delta, hasShelter);
        if (changed.length) sysLog(s, sessionId, `✏️ ${p.name}: ${changed.join(', ')}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });

      // Передати: to = playerId або 'camp'; або itemId, або resource ('food' | 'water')
      socket.on('player-transfer', async ({ sessionId, to, itemId, resource, amount }, cb) => {
        const n = Math.max(1, Math.min(99, Math.floor(Number(amount) || 1)));
        const m = me(sessionId);
        if (!m) return reply(cb, { success: false, error: 'Гравця не знайдено' });
        const { s, p } = m;
        const target = to === 'camp' ? null : s.players[to];
        if (to !== 'camp' && (!target || target.id === p.id)) return reply(cb, { success: false, error: 'Немає отримувача' });
        const whom = target ? target.name : 'табір';
        let what: string;
        if (resource === 'food' || resource === 'water') {
          const r: 'food' | 'water' = resource;
          if (p[r] < n) return reply(cb, { success: false, error: 'Стільки немає' });
          p[r] -= n;
          if (target) target[r] += n; else s.campInventory[r] += n;
          what = `${n} ${resource === 'food' ? '🍗' : '💧'}`;
        } else {
          const it = takeFrom(p.inventory, itemId, n);
          if (!it) return reply(cb, { success: false, error: 'Стільки немає' });
          addTo(target ? target.inventory : s.campInventory.items, it.name, n);
          what = n > 1 ? `${it.name} ×${n}` : it.name;
        }
        sysLog(s, sessionId, `🤝 ${p.name} → ${whom}: ${what}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });

      // Взяти з табору: itemId або resource
      socket.on('camp-take', async ({ sessionId, itemId, resource }, cb) => {
        const m = me(sessionId);
        if (!m) return reply(cb, { success: false, error: 'Гравця не знайдено' });
        const { s, p } = m;
        let what: string;
        if (resource === 'food' || resource === 'water') {
          const r: 'food' | 'water' = resource;
          if (s.campInventory[r] < 1) return reply(cb, { success: false, error: 'У таборі порожньо' });
          s.campInventory[r] -= 1; p[r] += 1;
          what = resource === 'food' ? '1 🍗' : '1 💧';
        } else {
          const it = takeFrom(s.campInventory.items, itemId);
          if (!it) return reply(cb, { success: false, error: 'У таборі цього немає' });
          addTo(p.inventory, it.name);
          what = it.name;
        }
        sysLog(s, sessionId, `🏕 ${p.name} бере з табору: ${what}`);
        await publish(s, sessionId);
        reply(cb, { success: true });
      });

      socket.on('send-message', async ({ sessionId, message }) => {
        const session = database.data.sessions[sessionId];
        if (!session) return;

        let log: LogEntry;
        const senderChar = socket.data.playerId ? session.players[socket.data.playerId] : undefined;
        const displayName = senderChar ? senderChar.name : (socket.data.gmSessionId === sessionId ? 'Провідник' : '???');

        if (message.startsWith('/')) {
          const [command, ...args] = message.split(' ');
          
          if (command === '/roll') {
            const dice = args[0] || '1d20';
            const match = dice.match(/^(\d+)d(\d+)$/i);
            if (match) {
              const count = parseInt(match[1]);
              const sides = parseInt(match[2]);
              let result = 0;
              for (let i = 0; i < count; i++) {
                result += Math.floor(Math.random() * sides) + 1;
              }
              log = {
                type: 'roll',
                sender: displayName,
                dice,
                result: result.toString(),
                timestamp: new Date().toISOString()
              };
            } else {
               log = { type: 'chat', sender: displayName, message, timestamp: new Date().toISOString() };
            }
          } else if (command === '/emote') {
            log = {
              type: 'emote',
              sender: displayName,
              message: args.join(' '),
              timestamp: new Date().toISOString()
            };
          } else {
            log = { type: 'chat', sender: displayName, message, timestamp: new Date().toISOString() };
          }
        } else {
          log = {
            type: 'chat',
            sender: displayName,
            message,
            timestamp: new Date().toISOString()
          };
        }

        session.logs.push(log!);
        await database.write();
        fastify.io.to(sessionId).emit('new-log', log!);
      });
    });
  });

  fastify.get('/health', async () => {
    return { status: 'ok', message: 'RPG Island Survival Server' };
  });

  // Зібраний фронтенд (frontend/dist) роздає той самий сервер — одне посилання для гравців
  const distDir = path.resolve(process.cwd(), 'frontend/dist');
  if (existsSync(distDir)) {
    fastify.register(fastifyStatic, { root: distDir });
    fastify.setNotFoundHandler((_req, reply) => reply.sendFile('index.html'));
  } else {
    fastify.get('/', async () => ({ status: 'ok', message: 'RPG Island Survival Server (фронтенд не зібрано)' }));
  }

  return fastify;
}
