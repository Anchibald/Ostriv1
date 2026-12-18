// Екран ведучого (форм-фактор старої версії): ліворуч картки гравців, праворуч бічна панель
// із запрошенням, великими кнопками «Новий день» / «Приплив», поточною подією, знахідкою і журналом.
import { useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { Backpack, Gift, Layers, LogOut, Minus, Plus, Shuffle, Sun, Tent, Undo2, Users, Waves } from 'lucide-react'
import type { IslandEvent, Session, TideItem } from './types'
import { InviteButton, Log, Stat } from './ui'
import { StatusBar } from './StatusBar'

export function GMView({ socket, sessionId, gmKey, session, onLeave }: { socket: Socket; sessionId: string; gmKey: string; session: Session | null; onLeave: () => void }) {
  const [events, setEvents] = useState<IslandEvent[]>([])
  const [tide, setTide] = useState<TideItem[]>([])
  const [tidePlayer, setTidePlayer] = useState('')
  const [error, setError] = useState('')
  const [deckOpen, setDeckOpen] = useState(false)
  const [givePlayer, setGivePlayer] = useState('')
  const [giveName, setGiveName] = useState('')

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
  const left = events.filter((e) => !eDeck.off.includes(e.id) && !eDeck.used.includes(e.id)).length
  const toggle = (id: number) => act('gm-set-event-off', { off: eDeck.off.includes(id) ? eDeck.off.filter((n) => n !== id) : [...eDeck.off, id] })
  const camp = session?.campInventory ?? { food: 0, water: 0, items: [] }
  const small = 'btn min-h-8 py-1 px-2 normal-case'

  return (
    <div className="lg:flex lg:h-screen lg:overflow-hidden">
      <main className="flex-1 p-4 md:p-8 lg:overflow-y-auto space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl md:text-4xl font-bold font-serif">{session?.islandName ?? 'Острів'}</h1>
            <p className="text-ocean-400 text-sm font-mono mt-1">Код: {sessionId} · ведучий</p>
          </div>
          <button className="btn btn-ghost" onClick={onLeave}><LogOut size={16} /> Вийти</button>
        </header>

        <StatusBar session={session} gm={{ socket, sessionId, gmKey }} />

        <section aria-label="Гравці">
          <h2 className="label mb-3 flex items-center gap-2"><Users size={14} /> Вижилі · {players.length}</h2>
          {players.length === 0 ? (
            <div className="text-center py-16 px-4 border-2 border-dashed border-ocean-800 rounded-3xl bg-ocean-900/30 space-y-4">
              <p className="text-xl">Поки нікого немає</p>
              <p className="text-ocean-400 text-sm">Покажіть гравцям QR-код або надішліть посилання.</p>
              <div className="max-w-xs mx-auto"><InviteButton sessionId={sessionId} big /></div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {players.map((p) => {
                const dead = p.hp === 0
                return (
                  <article key={p.id} className={'card !p-4 space-y-3 border-l-4 ' + (dead ? 'opacity-50 !border-l-ocean-600' : p.hp <= 3 ? '!border-l-red-500' : '!border-l-fire-500')}>
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-ocean-800 flex items-center justify-center font-bold text-lg">{p.name.slice(0, 1).toUpperCase()}</div>
                      <div className="flex-1 min-w-0">
                        <h3 className="font-bold truncate">{p.name}</h3>
                        <p className="text-xs text-ocean-400">{dead ? '☠️ загинув' : p.hp <= 3 ? 'у небезпеці' : 'виживає'}</p>
                      </div>
                      <label className={'flex items-center gap-1.5 text-xs px-2 py-1.5 rounded-lg cursor-pointer border ' + (p.hasShelter ? 'bg-jungle-900/60 border-jungle-600 text-jungle-500' : 'border-ocean-700 text-ocean-400')}>
                        <input type="checkbox" className="sr-only" checked={p.hasShelter} onChange={(e) => act('gm-update-player', { playerId: p.id, hasShelter: e.target.checked })} />
                        <Tent size={14} /> {p.hasShelter ? 'укриття' : 'без укриття'}
                      </label>
                    </div>
                    <Stat icon="❤️" label="Здоров'я" value={p.hp} max={p.maxHp} color={p.hp <= 3 ? 'bg-red-500' : 'bg-red-400'} onChange={(d) => act('gm-update-player', { playerId: p.id, delta: { hp: d } })} />
                    <div className="grid grid-cols-2 gap-3">
                      <Stat compact step={0.5} icon="🍗" label="Їжа" value={p.food} color="" onChange={(d) => act('gm-update-player', { playerId: p.id, delta: { food: d } })} />
                      <Stat compact step={0.5} icon="💧" label="Вода" value={p.water} color="" onChange={(d) => act('gm-update-player', { playerId: p.id, delta: { water: d } })} />
                    </div>
                    {p.inventory.length > 0 && (
                      <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
                        {p.inventory.map((i) => (
                          <li key={i.id} className="flex items-center gap-1.5 text-sm bg-ocean-950/50 border border-ocean-800/60 rounded-lg pl-2.5 pr-1 py-1">
                            <span className="flex-1 truncate">{i.name}</span>
                            <button className="btn-icon w-7 h-7 min-h-7" onClick={() => act('gm-inventory', { playerId: p.id, action: 'dec', itemId: i.id })} aria-label={`${i.name}: менше`}><Minus size={13} /></button>
                            <span className="text-xs font-mono text-ocean-300 w-6 text-center">{i.quantity}</span>
                            <button className="btn-icon w-7 h-7 min-h-7" onClick={() => act('gm-inventory', { playerId: p.id, action: 'inc', itemId: i.id })} aria-label={`${i.name}: більше`}><Plus size={13} /></button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section className="card space-y-2" aria-label="Табір">
          <h2 className="label flex items-center gap-2"><Backpack size={14} /> Табір</h2>
          <p>🍗 {camp.food} · 💧 {camp.water}</p>
          <p className="text-sm text-ocean-400">{camp.items.map((i) => i.name + (i.quantity > 1 ? ` ×${i.quantity}` : '')).join(', ') || 'Предметів немає'}</p>
        </section>

        <section className="card space-y-3" aria-label="Колода подій">
          <button className="w-full flex items-center justify-between min-h-9" onClick={() => setDeckOpen(!deckOpen)} aria-expanded={deckOpen}>
            <span className="label flex items-center gap-2"><Layers size={14} /> Колода подій · лишилось {left} з {events.length - eDeck.off.length}</span>
            <span className="text-ocean-400 text-sm">{deckOpen ? 'сховати' : 'показати'}</span>
          </button>
          {deckOpen && (
            <>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-secondary min-h-9 py-1" onClick={() => act('gm-set-event-off', { off: [] })}>Усі</button>
                <button className="btn btn-secondary min-h-9 py-1" onClick={() => act('gm-set-event-off', { off: newIds })}>Тільки старі</button>
                <button className="btn btn-secondary min-h-9 py-1" onClick={() => act('gm-set-event-off', { off: oldIds })}>Тільки нові</button>
              </div>
              <ul className="grid sm:grid-cols-2 gap-x-6 text-sm">
                {events.map((e) => (
                  <li key={e.id}>
                    <label className="flex gap-2 items-start py-1.5 cursor-pointer">
                      <input type="checkbox" className="mt-1 accent-fire-500" checked={!eDeck.off.includes(e.id)} onChange={() => toggle(e.id)} />
                      <span className={eDeck.used.includes(e.id) ? 'line-through text-ocean-500' : ''}>{e.id}. {e.name}{e.isNew && <span className="text-fire-400 text-xs ml-1">нова</span>}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </main>

      <aside className="lg:w-[400px] bg-ocean-900 lg:border-l border-ocean-800 flex flex-col lg:h-screen">
        <div className="p-4 md:p-6 space-y-4 border-b border-ocean-800 lg:overflow-y-auto lg:max-h-[65vh]">
          <InviteButton sessionId={sessionId} />
          <div className="grid grid-cols-2 gap-3">
            <button className="btn btn-primary flex-col py-5 gap-1.5" onClick={() => act('gm-next-day')}><Sun size={28} /> Новий день</button>
            <button className="btn btn-water flex-col py-5 gap-1.5" onClick={() => act('gm-tide', { playerId: tidePlayer || undefined })}><Waves size={28} /> Приплив</button>
          </div>
          <label className="block space-y-1">
            <span className="label">Кому приплив</span>
            <select value={tidePlayer} onChange={(e) => setTidePlayer(e.target.value)} className="input py-2">
              <option value="">— нікому, просто кинути —</option>
              {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <form className="rounded-xl bg-ocean-950/50 border border-ocean-800 p-3 space-y-2" onSubmit={(e) => {
            e.preventDefault()
            if (!givePlayer || !giveName.trim()) return setError('Оберіть гравця і впишіть предмет')
            act('gm-inventory', { playerId: givePlayer, action: 'add', name: giveName }); setGiveName('')
          }}>
            <span className="label flex items-center gap-2"><Gift size={14} /> Додати предмет</span>
            <select value={givePlayer} onChange={(e) => setGivePlayer(e.target.value)} className="input py-2" aria-label="Кому дати предмет">
              <option value="">Оберіть гравця</option>
              {players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex gap-2">
              <input value={giveName} onChange={(e) => setGiveName(e.target.value)} placeholder="Назва предмета" className="input py-2" maxLength={60} />
              <button className="btn btn-secondary px-3" aria-label="Дати предмет"><Plus size={18} /></button>
            </div>
          </form>
          {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}

          {curEvent && (
            <div className="rounded-xl bg-sand-100 text-ocean-950 p-4 space-y-1 animate-rise" key={'e' + eDeck.history.length + curEvent.id}>
              <p className="text-[11px] font-bold uppercase tracking-wider text-fire-600">Подія · день {lastE.day} · № {curEvent.id}{curEvent.isNew ? ' · нова' : ''}</p>
              <p className="font-serif font-bold text-xl leading-tight">{curEvent.name}</p>
              <p className="font-serif text-[15px] leading-snug">{curEvent.desc}</p>
              <div className="flex gap-2 pt-2">
                <button className={small + ' bg-ocean-950/10 hover:bg-ocean-950/20'} onClick={() => act('gm-reroll-event')}><Shuffle size={14} /> Перекинути</button>
                <button className={small + ' bg-ocean-950/10 hover:bg-ocean-950/20'} onClick={() => act('gm-undo-event')}><Undo2 size={14} /> Назад</button>
              </div>
            </div>
          )}
          {curTide && (
            <div className={'rounded-xl p-4 space-y-1 animate-rise ' + (curTide.harmful ? 'bg-red-950 border border-red-500' : 'bg-water-900 border border-water-700')} key={'t' + tDeck.history.length}>
              <p className="text-[11px] font-bold uppercase tracking-wider text-water-400">Приплив · день {lastT.day}{lastT.playerName ? ' · ' + lastT.playerName : ''}{curTide.harmful ? ' · ⚠️ шкідливий' : ''}</p>
              <p className="font-bold text-lg">{curTide.name}</p>
              <p className="text-sm text-sand-200">{curTide.desc}</p>
              <button className={small + ' btn-ghost mt-1'} onClick={() => act('gm-undo-tide')}><Undo2 size={14} /> Скасувати</button>
            </div>
          )}
        </div>
        <div className="label px-6 py-3 border-b border-ocean-800 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-fire-500 animate-pulse" /> Журнал подій</div>
        <Log logs={session?.logs ?? []} className="flex-1 max-h-[60vh] lg:max-h-none" />
      </aside>
    </div>
  )
}
