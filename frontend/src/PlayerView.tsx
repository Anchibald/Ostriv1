// Екран гравця (форм-фактор старої версії): шапка з ім'ям і днем, картка персонажа, де гравець сам
// змінює ❤️ 🍗 💧 (їжа/вода по 0,5) і укриття; кубики з великим результатом; інвентар з вікном
// «Передати» (кому і скільки); табір; журнал — збоку на великому екрані, за кнопкою на телефоні.
// Сервер: player-update, player-inventory, player-transfer (amount), camp-take, send-message.
import { useMemo, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { Backpack, Dices, LogOut, MessageSquare, Minus, Plus, Send, Tent, X } from 'lucide-react'
import type { Item, LogEntry, Session } from './types'
import { Log, Stat } from './ui'
import { StatusBar } from './StatusBar'

type Give = { kind: 'item'; item: Item } | { kind: 'food' | 'water' }

function Chat({ logs, onSay }: { logs: LogEntry[]; onSay: (m: string) => void }) {
  const [msg, setMsg] = useState('')
  return (
    <>
      <Log logs={logs} className="flex-1 min-h-0" />
      <form className="flex gap-2 p-3 border-t border-ocean-800" onSubmit={(e) => { e.preventDefault(); if (msg.trim()) { onSay(msg); setMsg('') } }}>
        <input value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Повідомлення або /emote дія" className="input py-2" />
        <button className="btn btn-primary" aria-label="Надіслати"><Send size={16} /></button>
      </form>
    </>
  )
}

export function PlayerView({ socket, sessionId, meId, session, onLeave }: { socket: Socket; sessionId: string; meId: string; session: Session | null; onLeave: () => void }) {
  const [newItem, setNewItem] = useState('')
  const [error, setError] = useState('')
  const [logOpen, setLogOpen] = useState(false)
  const [give, setGive] = useState<Give | null>(null)
  const [giveTo, setGiveTo] = useState('camp')
  const [giveAmount, setGiveAmount] = useState(1)
  const me = session?.players[meId]
  const others = Object.values(session?.players ?? {}).filter((p) => p.id !== meId)
  const camp = session?.campInventory ?? { food: 0, water: 0, items: [] }
  const logs = session?.logs ?? []
  const lastRoll = useMemo(() => {
    for (let i = logs.length - 1; i >= 0; i--) if (logs[i].type === 'roll' && logs[i].sender === me?.name) return logs[i]
    return null
  }, [logs, me?.name])

  const send = (ev: string, payload: object, done?: () => void) =>
    socket.emit(ev, { sessionId, ...payload }, (r: { success: boolean; error?: string }) => { setError(r.success ? '' : r.error || 'Помилка'); if (r.success) done?.() })
  const say = (message: string) => socket.emit('send-message', { sessionId, message })
  const update = (payload: object) => send('player-update', payload)
  if (!me) return <p className="p-8 text-center text-ocean-400">Завантаження персонажа…</p>
  const dead = me.hp === 0
  const giveMax = !give ? 1 : give.kind === 'item' ? give.item.quantity : Math.floor(me[give.kind])
  const giveName = !give ? '' : give.kind === 'item' ? give.item.name : give.kind === 'food' ? '🍗 Їжа' : '💧 Вода'
  const openGive = (g: Give) => { setGive(g); setGiveAmount(1); if (giveTo !== 'camp' && !others.some((o) => o.id === giveTo)) setGiveTo('camp') }

  return (
    <div className="lg:flex lg:h-screen lg:overflow-hidden">
      <div className="flex-1 lg:overflow-y-auto">
        {/* Шапка, як у старій версії */}
        <header className="sticky top-0 z-20 bg-ocean-900/95 backdrop-blur border-b border-ocean-800 px-4 py-3 flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-fire-500 flex items-center justify-center font-bold text-white text-xl shadow-lg shadow-fire-500/20">{me.name.slice(0, 1).toUpperCase()}</div>
          <div className="flex-1 min-w-0">
            <h1 className="font-bold leading-tight text-lg truncate">{me.name}</h1>
            <p className="text-xs text-ocean-400 truncate">{session?.islandName} · день {session?.day}</p>
          </div>
          <button className="btn-icon lg:hidden relative" onClick={() => setLogOpen(true)} aria-label="Журнал і чат"><MessageSquare size={20} /></button>
          <button className="btn-icon" onClick={onLeave} aria-label="Вийти"><LogOut size={18} /></button>
        </header>

        <main className="max-w-xl mx-auto p-4 md:p-6 space-y-5">
          <StatusBar session={session} />

          <section className={'card space-y-4 border-l-4 ' + (dead ? '!border-l-ocean-600 opacity-60' : me.hp <= 3 ? '!border-l-red-500' : '!border-l-fire-500')} aria-label="Мій персонаж">
            {dead && <p className="text-center font-bold text-red-300">☠️ Ваш персонаж загинув</p>}
            <Stat icon="❤️" label="Здоров'я" value={me.hp} max={me.maxHp} color={me.hp <= 3 ? 'bg-red-500' : 'bg-red-400'} onChange={(d) => update({ delta: { hp: d } })} />
            <div className="grid grid-cols-2 gap-4">
              <Stat compact step={0.5} icon="🍗" label="Їжа" value={me.food} color="" onChange={(d) => update({ delta: { food: d } })} />
              <Stat compact step={0.5} icon="💧" label="Вода" value={me.water} color="" onChange={(d) => update({ delta: { water: d } })} />
            </div>
            <label className={'flex items-center gap-3 rounded-xl p-3 cursor-pointer border ' + (me.hasShelter ? 'bg-jungle-900/40 border-jungle-600/60' : 'bg-ocean-950/50 border-ocean-800')}>
              <Tent size={26} className={me.hasShelter ? 'text-jungle-500' : 'text-ocean-500'} />
              <span className="flex-1">
                <span className="block font-bold">{me.hasShelter ? 'В укритті' : 'Без укриття'}</span>
                <span className="block text-xs text-ocean-400">{me.hasShelter ? 'Ви захищені від негоди' : 'Знайдіть укриття до ночі!'}</span>
              </span>
              <input type="checkbox" className="sr-only peer" checked={me.hasShelter} onChange={(e) => update({ hasShelter: e.target.checked })} />
              <span aria-hidden className={'w-12 h-6 rounded-full relative transition-colors peer-focus-visible:ring-2 ring-fire-400 ' + (me.hasShelter ? 'bg-jungle-600' : 'bg-ocean-700')}>
                <span className={'absolute top-1 w-4 h-4 rounded-full bg-sand-100 shadow transition-all ' + (me.hasShelter ? 'left-7' : 'left-1')} />
              </span>
            </label>
          </section>

          <section className="space-y-3" aria-label="Кубики">
            <div className="grid grid-cols-2 gap-3">
              <button className="btn btn-primary py-4 text-base" onClick={() => say('/roll 1d6')}><Dices size={22} /> Кинути d6</button>
              <button className="btn btn-secondary py-4 text-base" onClick={() => say('/roll 1d20')}><Dices size={22} /> Кинути d20</button>
            </div>
            {lastRoll && (
              <div key={lastRoll.timestamp} className="animate-rise text-center p-4 bg-ocean-900 rounded-xl border border-ocean-700" aria-live="polite">
                <span className="label block mb-1">Результат кидка · {lastRoll.dice}</span>
                <span className="text-5xl font-bold text-fire-500 tabular-nums">{lastRoll.result}</span>
              </div>
            )}
          </section>

          <section className="card space-y-3" aria-label="Інвентар">
            <h2 className="label flex items-center gap-2"><Backpack size={14} /> Інвентар</h2>
            <ul className="space-y-2">
              {(['food', 'water'] as const).map((r) => (
                <li key={r} className="flex items-center gap-2 bg-ocean-950/50 border border-ocean-800 rounded-xl pl-3 pr-1.5 py-1.5">
                  <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'} <b className="tabular-nums">{me[r].toLocaleString('uk-UA')}</b></span>
                  <button className="btn btn-secondary min-h-9 px-3" disabled={me[r] < 1} onClick={() => openGive({ kind: r })} aria-label={`Передати ${r === 'food' ? 'їжу' : 'воду'}`}><Send size={15} /></button>
                </li>
              ))}
              {me.inventory.map((it) => (
                <li key={it.id} className="flex items-center gap-1.5 bg-ocean-950/50 border border-ocean-800 rounded-xl pl-3 pr-1.5 py-1.5">
                  <span className="flex-1 truncate font-medium">{it.name}</span>
                  <span className="flex items-center bg-ocean-900 rounded-lg">
                    <button className="btn-icon border-0 bg-transparent" onClick={() => send('player-inventory', { action: 'dec', itemId: it.id })} aria-label={`${it.name}: менше`}><Minus size={14} /></button>
                    <span className="text-sm font-mono w-6 text-center">{it.quantity}</span>
                    <button className="btn-icon border-0 bg-transparent" onClick={() => send('player-inventory', { action: 'inc', itemId: it.id })} aria-label={`${it.name}: більше`}><Plus size={14} /></button>
                  </span>
                  <button className="btn btn-secondary min-h-9 px-3" onClick={() => openGive({ kind: 'item', item: it })} aria-label={`Передати ${it.name}`}><Send size={15} /></button>
                </li>
              ))}
              {me.inventory.length === 0 && <li className="text-center py-5 text-ocean-500 italic text-sm border-2 border-dashed border-ocean-800 rounded-xl">Інвентар порожній</li>}
            </ul>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newItem.trim()) { send('player-inventory', { action: 'add', name: newItem }); setNewItem('') } }}>
              <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Знайти / створити предмет…" className="input py-2" maxLength={60} />
              <button className="btn btn-secondary">Додати</button>
            </form>
            {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}
          </section>

          <section className="card space-y-2" aria-label="Табір">
            <h2 className="label">🏕 Табір</h2>
            <ul className="divide-y divide-ocean-800">
              {(['food', 'water'] as const).map((r) => (
                <li key={r} className="flex items-center gap-2 py-2">
                  <span className="flex-1">{r === 'food' ? '🍗 Їжа' : '💧 Вода'} <b className="tabular-nums">{camp[r].toLocaleString('uk-UA')}</b></span>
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
        </main>
      </div>

      {/* Журнал: на великому екрані колонка праворуч, на телефоні — поверх екрана за кнопкою */}
      <aside className={(logOpen ? 'fixed inset-0 z-40 flex ' : 'hidden ') + 'lg:static lg:flex lg:w-[400px] flex-col bg-ocean-900 lg:border-l border-ocean-800 lg:h-screen'} aria-label="Журнал і чат">
        <div className="label px-5 py-3 border-b border-ocean-800 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-fire-500 animate-pulse" /> <span className="flex-1">Журнал подій</span>
          <button className="btn-icon lg:hidden" onClick={() => setLogOpen(false)} aria-label="Закрити журнал"><X size={18} /></button>
        </div>
        <Chat logs={logs} onSay={say} />
      </aside>

      {/* Вікно «Передати»: кому і скільки */}
      {give && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setGive(null)} role="dialog" aria-modal="true" aria-label={`Передати ${giveName}`}>
          <form className="card w-full max-w-sm space-y-5" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
            e.preventDefault()
            const payload = give.kind === 'item' ? { itemId: give.item.id } : { resource: give.kind }
            send('player-transfer', { to: giveTo, amount: giveAmount, ...payload }, () => setGive(null))
          }}>
            <h3 className="font-bold text-xl">Передати «{giveName}»</h3>
            <label className="block space-y-1">
              <span className="label">Кому</span>
              <select value={giveTo} onChange={(e) => setGiveTo(e.target.value)} className="input">
                <option value="camp">🏕 У табір</option>
                {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <div className="space-y-1">
              <span className="label">Скільки</span>
              <div className="flex items-center gap-3">
                <button type="button" className="btn-icon" onClick={() => setGiveAmount(Math.max(1, giveAmount - 1))} aria-label="Менше"><Minus size={16} /></button>
                <b className="text-2xl w-10 text-center tabular-nums">{giveAmount}</b>
                <button type="button" className="btn-icon" onClick={() => setGiveAmount(Math.min(giveMax, giveAmount + 1))} aria-label="Більше"><Plus size={16} /></button>
                <span className="text-sm text-ocean-400">з {giveMax}</span>
              </div>
            </div>
            {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}
            <div className="flex gap-3">
              <button type="button" className="btn btn-secondary flex-1" onClick={() => setGive(null)}>Скасувати</button>
              <button className="btn btn-primary flex-1"><Send size={16} /> Передати</button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
