// Колода без повторів для подій дня і припливу (та сама логіка, що в «Рандомайзері Острова»).
import { randomInt } from 'node:crypto';

export interface DeckEntry {
  day: number;
  id: number;
  /** для припливу: кому дісталася знахідка */
  playerName?: string;
}

export interface DeckState {
  /** id, що вже випали в поточному колі колоди */
  used: number[];
  /** id, вимкнені ведучим (не випадають взагалі) */
  off: number[];
  /** журнал: що випало і в який день */
  history: DeckEntry[];
}

export type Rng = (n: number) => number;
const defaultRng: Rng = (n) => randomInt(n);

export const emptyDeck = (): DeckState => ({ used: [], off: [], history: [] });

/** Повертає валідний стан колоди навіть для старих сесій без цього поля. */
export function ensureDeck(d: Partial<DeckState> | undefined): DeckState {
  return {
    used: Array.isArray(d?.used) ? d!.used : [],
    off: Array.isArray(d?.off) ? d!.off : [],
    history: Array.isArray(d?.history) ? d!.history : [],
  };
}

export interface DrawResult {
  id: number | null;
  /** колода закінчилась і була перетасована перед цим витягом */
  reshuffled: boolean;
}

/**
 * Тягне id з колоди. Вимкнені не випадають; уже використані — лише після перетасування.
 * `exclude` — id, який не має випасти (для «Перекинути»). Змінює `deck.used`.
 */
export function draw(allIds: number[], deck: DeckState, exclude?: number, rng: Rng = defaultRng): DrawResult {
  const pool = allIds.filter((n) => !deck.off.includes(n) && n !== exclude);
  if (!pool.length) return { id: null, reshuffled: false };
  let left = pool.filter((n) => !deck.used.includes(n));
  let reshuffled = false;
  if (!left.length) {
    deck.used = [];
    left = pool;
    reshuffled = true;
  }
  const id = left[rng(left.length)];
  deck.used.push(id);
  return { id, reshuffled };
}

/** Скасовує останній запис журналу і повертає його id у колоду. */
export function undoLast(deck: DeckState): DeckEntry | null {
  const last = deck.history.pop();
  if (!last) return null;
  deck.used = deck.used.filter((n) => n !== last.id);
  return last;
}

/** Перекидає останній запис: стара карта повертається в колоду, тягнеться інша. */
export function rerollLast(allIds: number[], deck: DeckState, rng: Rng = defaultRng): DrawResult & { entry: DeckEntry | null } {
  const last = deck.history[deck.history.length - 1];
  if (!last) return { id: null, reshuffled: false, entry: null };
  deck.used = deck.used.filter((n) => n !== last.id);
  const res = draw(allIds, deck, last.id, rng);
  if (res.id == null) {
    deck.used.push(last.id);
    return { ...res, entry: last };
  }
  last.id = res.id;
  return { ...res, entry: last };
}
