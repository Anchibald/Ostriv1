// Екран гравця: картка персонажа, кубики, інвентар з передачами, табір, журнал і чат.
// Сервер: player-inventory (add/inc/dec), player-transfer (to: playerId | 'camp'), camp-take, send-message.
import { useState } from 'react'
import type { Socket } from 'socket.io-client'
import { ArrowRight, Backpack, Dices, LogOut, Send, Tent } from 'lucide-react'
import type { Session } from './types'
import { Log, Stat } from './ui'
import { StatusBar } from './StatusBar'

export function PlayerView({ socket, sessionId, meId, session, onLeave }: { socket: Socket; sessionId: string; meId: string; session: Session | null; onLeave: () => void }) {
  const [newItem, setNewItem] = useState('')
  const [to, setTo] = useState('camp')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const me = session?.players[meId]
  const others = Object.values(session?.players ?? {}).filter((p) => p.id !== meId)
  const camp = session?.campInventory ?? { food: 0, water: 0, items: [] }
  const send = (ev: string, payload: object) =>
    socket.emit(ev, { sessionId, ...payload }, (r: { success: boolean; error?: string }) => setError(r.success ? '' : r.error || 'Помилка'))
  const say = (message: string) => socket.emit('send-message', { sessionId, message })
  if (!me) return <p className="p-8 text-center text-ocean-400">Завантаження персонажа…</p>
  const dead = me.hp === 0

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-serif">{session?.islandName ?? 'Острів'}</h1>
          <p className="text-ocean-400 text-sm">Ви граєте за <b className="text-sand-100">{me.name}</b></p>
        </div>
        <button className="btn btn-ghost" onClick={onLeave}><LogOut size={16} /> Вийти</button>
      </header>

      <StatusBar session={session} />

      <div className="grid lg:grid-cols-[1fr_1.2fr] gap-5 items-start">
        <div className="space-y-5">
          <section className={'card space-y-4 border-l-4 ' + (dead ? '!border-l-ocean-600 opacity-60' : me.hp <= 3 ? '!border-l-red-500' : '!border-l-fire-500')}>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-ocean-800 flex items-center justify-center font-bold text-xl">{me.name.slice(0, 1).toUpperCase()}</div>
              <div className="flex-1">
                <h2 className="text-xl font-bold">{me.name}</h2>
                <p className="text-xs text-ocean-400">{dead ? '☠️ загинув' : me.hp <= 3 ? 'у небезпеці' : 'виживає'}</p>
              </div>
              <span className={'flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg border ' + (me.hasShelter ? 'bg-jungle-900/60 border-jungle-600 text-jungle-500' : 'border-ocean-700 text-ocean-400')}>
                <Tent size={14} /> {me.hasShelter ? 'є укриття' : 'без укриття'}
              </span>
            </div>
            <Stat icon="❤️" label="Здоров'я" value={me.hp} max={me.maxHp} color={me.hp <= 3 ? 'bg-red-500' : 'bg-red-400'} />
            <div className="grid grid-cols-2 gap-3">
              <Stat compact icon="🍗" label="Їжа" value={me.food} color="" />
              <Stat compact icon="💧" label="Вода" value={me.water} color="" />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button className="btn btn-primary py-4" onClick={() => say('/roll 1d6')}><Dices size={20} /> Кинути d6</button>
              <button className="btn btn-secondary py-4" onClick={() => say('/roll 1d20')}><Dices size={20} /> Кинути d20</button>
            </div>
          </section>

          <section className="card space-y-3" aria-label="Інвентар">
            <h2 className="label flex items-center gap-2"><Backpack size={14} /> Інвентар</h2>
            <label className="flex gap-2 items-center text-sm">
              <span className="text-ocean-400 shrink-0">Передати →</span>
              <select value={to} onChange={(e) => setTo(e.target.value)} className="input py-1.5">
                <option value="camp">🏕 у табір</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <ul className="divide-y divide-ocean-800">
              {(['food', 'water'] as const).map((r) => (
                <li key={r} className="flex items-center gap-2 py-2">
                  <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'} <b className="tabular-nums">{me[r]}</b></span>
                  <button className="btn-icon" disabled={me[r] < 1} onClick={() => send('player-transfer', { to, resource: r })} aria-label="Передати 1"><ArrowRight size={16} /></button>
                </li>
              ))}
              {me.inventory.map((it) => (
                <li key={it.id} className="flex items-center gap-1.5 py-2">
                  <span className="flex-1 truncate">{it.name} <span className="text-ocean-400">×{it.quantity}</span></span>
                  <button className="btn-icon" onClick={() => send('player-inventory', { action: 'dec', itemId: it.id })} aria-label={`${it.name}: менше`}>−</button>
                  <button className="btn-icon" onClick={() => send('player-inventory', { action: 'inc', itemId: it.id })} aria-label={`${it.name}: більше`}>+</button>
                  <button className="btn-icon" onClick={() => send('player-transfer', { to, itemId: it.id })} aria-label={`Передати ${it.name}`}><ArrowRight size={16} /></button>
                </li>
              ))}
              {me.inventory.length === 0 && <li className="py-2 italic text-ocean-500">Кишені порожні…</li>}
            </ul>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newItem.trim()) { send('player-inventory', { action: 'add', name: newItem }); setNewItem('') } }}>
              <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Знайшли щось? Назва предмета" className="input py-2" />
              <button className="btn btn-secondary">Додати</button>
            </form>
            {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}
          </section>

          <section className="card space-y-2" aria-label="Табір">
            <h2 className="label">🏕 Табір</h2>
            <ul className="divide-y divide-ocean-800">
              {(['food', 'water'] as const).map((r) => (
                <li key={r} className="flex items-center gap-2 py-2">
                  <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'} <b className="tabular-nums">{camp[r]}</b></span>
                  <button className="btn btn-secondary min-h-9 py-1" disabled={camp[r] < 1} onClick={() => send('camp-take', { resource: r })}>Взяти</button>
                </li>
              ))}
              {camp.items.map((it) => (
                <li key={it.id} className="flex items-center gap-2 py-2">
                  <span className="flex-1 truncate">{it.name} <span className="text-ocean-400">×{it.quantity}</span></span>
                  <button className="btn btn-secondary min-h-9 py-1" onClick={() => send('camp-take', { itemId: it.id })}>Взяти</button>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section className="card !p-0 flex flex-col lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]" aria-label="Журнал">
          <div className="label px-5 py-3 border-b border-ocean-800 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-fire-500 animate-pulse" /> Журнал подій</div>
          <Log logs={session?.logs ?? []} className="flex-1 min-h-64 max-h-[60vh] lg:max-h-none" />
          <form className="flex gap-2 p-3 border-t border-ocean-800" onSubmit={(e) => { e.preventDefault(); if (msg.trim()) { say(msg); setMsg('') } }}>
            <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Повідомлення або /emote дія" className="input py-2" />
            <button className="btn btn-primary" aria-label="Надіслати"><Send size={16} /></button>
          </form>
        </section>
      </div>
    </div>
  )
}
