// Інвентар гравця, передачі іншим і табір.
// Сервер: player-inventory (add/inc/dec), player-transfer (to: playerId | 'camp'), camp-take.
import { useState } from 'react'
import type { Socket } from 'socket.io-client'

interface Item { id: string; name: string; quantity: number }
interface P { id: string; name: string; food: number; water: number; inventory: Item[] }
export interface PlayerSession { players: Record<string, P>; campInventory?: { food: number; water: number; items: Item[] } }

const box = 'bg-black/40 border border-island-sand p-4 rounded-sm shadow-xl backdrop-blur-sm'
const small = 'w-7 h-7 border border-island-sand/60 text-xs shrink-0'

export function PlayerInventory({ socket, sessionId, meId, session }: { socket: Socket; sessionId: string; meId: string; session: PlayerSession | null }) {
  const [newItem, setNewItem] = useState('')
  const [to, setTo] = useState('camp')
  const [error, setError] = useState('')
  const me = session?.players[meId]
  const others = Object.values(session?.players ?? {}).filter((p) => p.id !== meId)
  const camp = session?.campInventory ?? { food: 0, water: 0, items: [] }
  const send = (ev: string, payload: object) =>
    socket.emit(ev, { sessionId, ...payload }, (r: { success: boolean; error?: string }) => setError(r.success ? '' : r.error || 'Помилка'))
  if (!me) return null

  return (
    <>
      <div className={box + ' space-y-2'}>
        <h2 className="text-xs font-bold uppercase border-b border-island-sand/30 pb-1">Інвентар</h2>
        <label className="text-[10px] flex gap-2 items-center">Передати:
          <select value={to} onChange={(e) => setTo(e.target.value)} className="flex-1 bg-black/50 border border-island-sand/60 p-1">
            <option value="camp">🏕 у табір</option>
            {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <ul className="text-[11px] space-y-1">
          {(['food', 'water'] as const).map((r) => (
            <li key={r} className="flex items-center gap-2">
              <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'}: {me[r]}</span>
              <button className={small} disabled={me[r] < 1} onClick={() => send('player-transfer', { to, resource: r })} aria-label="передати">→</button>
            </li>
          ))}
          {me.inventory.map((it) => (
            <li key={it.id} className="flex items-center gap-1">
              <span className="flex-1 truncate">▸ {it.name} ×{it.quantity}</span>
              <button className={small} onClick={() => send('player-inventory', { action: 'dec', itemId: it.id })} aria-label="менше">−</button>
              <button className={small} onClick={() => send('player-inventory', { action: 'inc', itemId: it.id })} aria-label="більше">+</button>
              <button className={small} onClick={() => send('player-transfer', { to, itemId: it.id })} aria-label="передати">→</button>
            </li>
          ))}
          {me.inventory.length === 0 && <li className="italic opacity-40">Кишені порожні...</li>}
        </ul>
        <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); if (newItem.trim()) { send('player-inventory', { action: 'add', name: newItem }); setNewItem('') } }}>
          <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Новий предмет" className="flex-1 min-w-0 bg-black/50 border border-island-sand/60 p-1 text-[11px]" />
          <button className="px-2 border border-island-sand text-[10px] uppercase">Додати</button>
        </form>
        {error && <p className="text-red-300 text-[10px]">{error}</p>}
      </div>

      <div className={box + ' space-y-2'}>
        <h2 className="text-xs font-bold uppercase border-b border-island-sand/30 pb-1">🏕 Табір</h2>
        <ul className="text-[11px] space-y-1">
          {(['food', 'water'] as const).map((r) => (
            <li key={r} className="flex items-center gap-2">
              <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'}: {camp[r]}</span>
              <button className="px-2 border border-island-sand/60 text-[10px]" disabled={camp[r] < 1} onClick={() => send('camp-take', { resource: r })}>Взяти</button>
            </li>
          ))}
          {camp.items.map((it) => (
            <li key={it.id} className="flex items-center gap-2">
              <span className="flex-1 truncate">▸ {it.name} ×{it.quantity}</span>
              <button className="px-2 border border-island-sand/60 text-[10px]" onClick={() => send('camp-take', { itemId: it.id })}>Взяти</button>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
