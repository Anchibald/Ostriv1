import { test } from 'tap';
import { draw, emptyDeck, ensureDeck, rerollLast, undoLast } from '../src/game/deck.js';
import { ISLAND_EVENTS, TIDE_ITEMS } from '../src/data/islandTables.js';

const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

test('таблиці острова перенесено повністю', async (t) => {
  t.equal(ISLAND_EVENTS.length, 29, '29 подій');
  t.equal(ISLAND_EVENTS.filter((e) => e.isNew).length, 9, '9 нових подій');
  t.equal(TIDE_ITEMS.length, 17, '17 предметів припливу');
  t.equal(TIDE_ITEMS.filter((i) => i.harmful).length, 3, '3 шкідливі');
  t.same(ISLAND_EVENTS.map((e) => e.id), ids(29), 'id подій 1..29 без пропусків');
  t.same(TIDE_ITEMS.map((i) => i.id), ids(17), 'id предметів 1..17 без пропусків');
});

test('колода не повторюється, доки не скінчиться', async (t) => {
  const deck = emptyDeck();
  const seen = new Set<number>();
  for (let i = 0; i < 29; i++) {
    const r = draw(ids(29), deck);
    t.notOk(r.reshuffled);
    seen.add(r.id!);
  }
  t.equal(seen.size, 29, 'усі 29 різні');
  const r = draw(ids(29), deck);
  t.ok(r.reshuffled, '30-й витяг перетасовує колоду');
  t.same(deck.used, [r.id]);
});

test('вимкнені події не випадають', async (t) => {
  const deck = emptyDeck();
  deck.off = ids(29).filter((n) => n !== 7);
  for (let i = 0; i < 5; i++) t.equal(draw(ids(29), deck).id, 7);
  deck.off = ids(29);
  t.equal(draw(ids(29), deck).id, null, 'усе вимкнено → нічого не тягнеться');
});

test('перекинути і скасувати', async (t) => {
  const deck = emptyDeck();
  const first = draw(ids(3), deck, undefined, () => 0).id!;
  deck.history.push({ day: 1, id: first });
  const rr = rerollLast(ids(3), deck, () => 0);
  t.not(rr.id, first, 'перекидання дає іншу подію');
  t.notOk(deck.used.includes(first), 'стара подія повернулась у колоду');
  t.equal(deck.history[0].id, rr.id, 'журнал оновлено');

  const undone = undoLast(deck);
  t.equal(undone!.id, rr.id);
  t.same(deck.history, []);
  t.same(deck.used, [], 'скасована подія знову в колоді');
  t.equal(undoLast(deck), null);
});

test('старі сесії без колоди', async (t) => {
  t.same(ensureDeck(undefined), { used: [], off: [], history: [] });
});
