// Панель ведучого: подія дня (колода без повторів), приплив, колода подій, гравці.
// Сервер: події gm-next-day, gm-reroll-event, gm-undo-event, gm-set-event-off, gm-tide, gm-undo-tide, get-island-tables.
import { useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'

interface IslandEvent { id: number; name: string; desc: string; isNew: boolean }
interface TideItem { id: number; name: string; desc: string; harmful: boolean; isNew: boolean }
interface DeckEntry { day: number; id: number; playerName?: string }
interface Deck { used: number[]; off: number[]; history: DeckEntry[] }
interface Player { id: string; name: string; hp: number; maxHp: number; food: number; water: number; hasShelter: boolean; inventory: { name: string; quantity: number }[] }
export interface GMSession { islandName: string; day: number; players: Record<string, Player>; eventDeck?: Deck; tideDeck?: Deck; campInventory?: { food: number; water: number; items: { id: string; name: string; quantity: number }[] } }

const btn = 'px-3 py-2 border-2 border-island-sand font-bold text-xs uppercase transition-all active:scale-95 disabled:opacity-30'

export function GMPanel({ socket, sessionId, gmKey, session }: { socket: Socket; sessionId: string; gmKey: string; session: GMSession | null }) {
  const [events, setEvents] = useState<IslandEvent[]>([])
  const [tide, setTide] = useState<TideItem[]>([])
  const [tidePlayer, setTidePlayer] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    socket.emit('get-island-tables', (t: { events: IslandEvent[]; tide: TideItem[] }) => { setEvents(t.events); setTide(t.tide) })
  }, [socket])

  const act = (ev: string, extra: object = {}) =>
    socket.emit(ev, { sessionId, gmKey, ...extra }, (res: { success: boolean; error?: string }) => setError(res.success ? '' : res.error || 'Помилка'))

  const eDeck = session?.eventDeck ?? { used: [], off: [], history: [] }
  const tDeck = session?.tideDeck ?? { used: [], off: [], history: [] }
  const lastE = eDeck.history[eDeck.history.length - 1]
  const curEvent = lastE && events.find((e) => e.id === lastE.id)
  const lastT = tDeck.history[tDeck.history.length - 1]
  const curTide = lastT && tide.find((t) => t.id === lastT.id)
  const players = Object.values(session?.players ?? {})
  const oldIds = events.filter((e) => !e.isNew).map((e) => e.id)
  const newIds = events.filter((e) => e.isNew).map((e) => e.id)
  const onCount = events.length - eDeck.off.length
  const left = events.filter((e) => !eDeck.off.includes(e.id) && !eDeck.used.includes(e.id)).length
  const toggle = (id: number) => act('gm-set-event-off', { off: eDeck.off.includes(id) ? eDeck.off.filter((n) => n !== id) : [...eDeck.off, id] })

  return (
    <div className="space-y-4">
      <div className="bg-black/40 border border-island-sand p-4 space-y-3">
        <div className="flex justify-between items-baseline">
          <h2 className="text-sm font-bold uppercase">☀️ День {session?.day ?? 1}</h2>
          <span className="text-[10px] opacity-60">У колоді {left} з {onCount}</span>
        </div>
        {curEvent ? (
          <div className="bg-island-sand text-island-wood p-3 space-y-1">
            <p className="text-[10px] uppercase opacity-70">День {lastE.day} · № {curEvent.id}{curEvent.isNew ? ' · нова' : ''}</p>
            <p className="font-bold text-base">{curEvent.name}</p>
            <p className="text-xs">{curEvent.desc}</p>
          </div>
        ) : <p className="text-xs italic opacity-60">Натисніть «Новий день», щоб витягнути першу подію.</p>}
        <div className="flex flex-wrap gap-2">
          <button className={btn + ' bg-island-forest/70'} onClick={() => act('gm-next-day')}>Новий день</button>
          <button className={btn} disabled={!lastE} onClick={() => act('gm-reroll-event')}>Перекинути</button>
          <button className={btn} disabled={!lastE} onClick={() => act('gm-undo-event')}>Назад</button>
        </div>
      </div>

      <div className="bg-black/40 border border-island-sand p-4 space-y-3">
        <h2 className="text-sm font-bold uppercase">🌊 Приплив</h2>
        <select value={tidePlayer} onChange={(e) => setTidePlayer(e.target.value)} className="w-full bg-black/50 border border-island-sand p-2 text-xs">
          <option value="">— нікому (просто кинути) —</option>
          {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <div className="flex flex-wrap gap-2">
          <button className={btn + ' bg-island-ocean/70'} onClick={() => act('gm-tide', { playerId: tidePlayer || undefined })}>Кинути приплив</button>
          <button className={btn} disabled={!lastT} onClick={() => act('gm-undo-tide')}>Назад</button>
        </div>
        {curTide && (
          <div className={'p-3 space-y-1 ' + (curTide.harmful ? 'bg-red-900/60 border border-red-400' : 'bg-island-sand text-island-wood')}>
            <p className="text-[10px] uppercase opacity-70">День {lastT.day}{lastT.playerName ? ' · ' + lastT.playerName : ''}{curTide.harmful ? ' · шкідливий!' : ''}</p>
            <p className="font-bold">{curTide.name}</p>
            <p className="text-xs">{curTide.desc}</p>
          </div>
        )}
      </div>

      {error && <p className="text-red-300 text-xs">{error}</p>}

      <div className="bg-black/40 border border-island-sand p-4 space-y-2">
        <h2 className="text-sm font-bold uppercase">👥 Вижилі ({players.length})</h2>
        <div className="flex gap-2 items-center text-[10px]">
          <span className="truncate opacity-70">Посилання для гравців: {window.location.origin}/?s={sessionId}</span>
          <button className="px-2 py-1 border border-island-sand shrink-0 uppercase" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/?s=${sessionId}`)}>Копіювати</button>
        </div>
        {players.length === 0 && <p className="text-xs italic opacity-60">Поки нікого.</p>}
        <ul className="text-xs space-y-3">
          {players.map((p) => (
            <li key={p.id} className={'border-t border-island-sand/20 pt-2 space-y-1' + (p.hp === 0 ? ' opacity-40' : '')}>
              <div className="flex justify-between"><span className="font-bold">{p.name}{p.hp === 0 ? ' ☠️' : ''}</span>
                <label className="flex gap-1 items-center cursor-pointer"><input type="checkbox" checked={p.hasShelter} onChange={(e) => act('gm-update-player', { playerId: p.id, hasShelter: e.target.checked })} />⛺ укриття</label></div>
              <div className="flex flex-wrap gap-3">
                {([['hp', '❤️', `${p.hp}/${p.maxHp}`], ['food', '🍗', p.food], ['water', '💧', p.water]] as const).map(([k, icon, val]) => (
                  <span key={k} className="flex items-center gap-1">
                    <button className="w-7 h-7 border border-island-sand" aria-label={`мінус ${k}`} onClick={() => act('gm-update-player', { playerId: p.id, delta: { [k]: -1 } })}>−</button>
                    <span className="min-w-12 text-center">{icon} {val}</span>
                    <button className="w-7 h-7 border border-island-sand" aria-label={`плюс ${k}`} onClick={() => act('gm-update-player', { playerId: p.id, delta: { [k]: 1 } })}>+</button>
                  </span>
                ))}
              </div>
              {p.inventory.length > 0 && <p className="opacity-70">🎒 {p.inventory.map((i) => i.name + (i.quantity > 1 ? ` ×${i.quantity}` : '')).join(', ')}</p>}
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-black/40 border border-island-sand p-4 space-y-1 text-xs">
        <h2 className="text-sm font-bold uppercase">🏕 Табір</h2>
        <p>🍗 {session?.campInventory?.food ?? 0} · 💧 {session?.campInventory?.water ?? 0}</p>
        <p className="opacity-80">{(session?.campInventory?.items ?? []).map((i) => i.name + (i.quantity > 1 ? ` ×${i.quantity}` : '')).join(', ') || 'Предметів немає'}</p>
      </div>

      <details className="bg-black/40 border border-island-sand p-4">
        <summary className="text-sm font-bold uppercase cursor-pointer">Колода подій</summary>
        <div className="flex flex-wrap gap-2 my-3">
          <button className={btn} onClick={() => act('gm-set-event-off', { off: [] })}>Усі</button>
          <button className={btn} onClick={() => act('gm-set-event-off', { off: newIds })}>Тільки старі</button>
          <button className={btn} onClick={() => act('gm-set-event-off', { off: oldIds })}>Тільки нові</button>
        </div>
        <ul className="text-xs space-y-1">
          {events.map((e) => (
            <li key={e.id}>
              <label className="flex gap-2 items-start cursor-pointer">
                <input type="checkbox" checked={!eDeck.off.includes(e.id)} onChange={() => toggle(e.id)} />
                <span className={eDeck.used.includes(e.id) ? 'line-through opacity-50' : ''}>{e.id}. {e.name}{e.isNew ? ' (нова)' : ''}</span>
              </label>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}
