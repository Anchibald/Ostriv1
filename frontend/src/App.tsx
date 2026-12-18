import { useEffect, useState } from 'react'
import { io, Socket } from 'socket.io-client'
import { Anchor, Compass, Map, Trash2, Users } from 'lucide-react'
import type { LogEntry, Session, SessionInfo } from './types'
import { GMView } from './GMView'
import { PlayerView } from './PlayerView'

// localStorage: ключі ведучого для всіх островів цього браузера + поточна роль
const GM_KEYS = 'island_survival_gm_keys'
const GM_CUR = 'island_survival_gm'
const PLAYER = 'island_survival_player'
const gmKeys = (): Record<string, string> => {
  try {
    const keys = JSON.parse(localStorage.getItem(GM_KEYS) || '{}')
    const cur = JSON.parse(localStorage.getItem(GM_CUR) || '{}')
    if (cur.sessionId && cur.gmKey) keys[cur.sessionId] = cur.gmKey
    return keys
  } catch { return {} }
}

type View = 'home' | 'join' | 'gm' | 'player'

function App() {
  const [socket, setSocket] = useState<Socket | null>(null)
  const [connected, setConnected] = useState(false)
  const [view, setView] = useState<View>(() => (new URLSearchParams(location.search).get('s') ? 'join' : 'home'))
  const [sessionId, setSessionId] = useState(() => new URLSearchParams(location.search).get('s') ?? '')
  const [gmKey, setGmKey] = useState('')
  const [meId, setMeId] = useState('')
  const [session, setSession] = useState<Session | null>(null)
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [name, setName] = useState('')
  const [item, setItem] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const s = io(import.meta.env.DEV ? 'http://localhost:3000' : window.location.origin, { transports: ['websocket'] })
    setSocket(s)
    s.on('connect', () => {
      setConnected(true)
      const urlS = new URLSearchParams(location.search).get('s')
      const gm = JSON.parse(localStorage.getItem(GM_CUR) || '{}')
      const pl = JSON.parse(localStorage.getItem(PLAYER) || '{}')
      if (gm.sessionId && (!urlS || urlS === gm.sessionId)) {
        s.emit('reconnect-gm', gm, (r: { success: boolean; session: Session }) => {
          if (r.success) { setSessionId(gm.sessionId); setGmKey(gm.gmKey); setSession(r.session); setView('gm') }
        })
      } else if (pl.sessionId && (!urlS || urlS === pl.sessionId)) {
        s.emit('join-session', pl, (r: { success: boolean; session: Session; characterId: string }) => {
          if (r.success) { setSessionId(pl.sessionId); setMeId(r.characterId); setSession(r.session); setView('player') }
        })
      } else {
        s.emit('get-sessions', gmKeys(), setSessions)
      }
    })
    s.on('disconnect', () => setConnected(false))
    s.on('session-update', (st: Session) => setSession((prev) => ({ ...st, logs: prev?.logs && prev.logs.length > st.logs.length ? prev.logs : st.logs })))
    s.on('new-log', (l: LogEntry) => setSession((prev) => (prev ? { ...prev, logs: [...prev.logs, l] } : prev)))
    return () => { s.close() }
  }, [])

  const createSession = () => socket?.emit('create-session', (res: { sessionId: string; gmKey: string }) => {
    localStorage.setItem(GM_CUR, JSON.stringify(res))
    localStorage.setItem(GM_KEYS, JSON.stringify({ ...gmKeys(), [res.sessionId]: res.gmKey }))
    localStorage.removeItem(PLAYER)
    socket.emit('reconnect-gm', res, (r: { success: boolean; session: Session }) => {
      if (r.success) { setSessionId(res.sessionId); setGmKey(res.gmKey); setSession(r.session); setView('gm') }
    })
  })

  const openAsGM = (id: string) => {
    const gm = { sessionId: id, gmKey: gmKeys()[id] }
    socket?.emit('reconnect-gm', gm, (r: { success: boolean; session: Session }) => {
      if (!r.success) return setError('Не вдалося відкрити острів як ведучий.')
      localStorage.setItem(GM_CUR, JSON.stringify(gm)); localStorage.removeItem(PLAYER)
      setSessionId(id); setGmKey(gm.gmKey); setSession(r.session); setView('gm')
    })
  }

  const deleteSession = (id: string) => {
    if (!confirm('Видалити цей острів назавжди?')) return
    socket?.emit('delete-session', { sessionId: id, gmKey: gmKeys()[id] }, (r: { success: boolean }) => {
      if (r.success) setSessions((p) => p.filter((x) => x.id !== id))
    })
  }

  const join = () => {
    if (!name.trim() || !sessionId.trim()) return setError('Вкажіть код острова та ім\'я.')
    const sid = sessionId.trim()
    socket?.emit('join-session', { sessionId: sid, name: name.trim(), startingItem: item.trim() }, (r: { success: boolean; error?: string; session: Session; characterId: string }) => {
      if (!r.success) return setError('Острів не знайдено. Перевірте код.')
      localStorage.setItem(PLAYER, JSON.stringify({ sessionId: sid, name: name.trim(), startingItem: item.trim(), playerId: r.characterId }))
      localStorage.removeItem(GM_CUR)
      setMeId(r.characterId); setSession(r.session); setView('player'); setError('')
    })
  }

  const leave = () => {
    localStorage.removeItem(GM_CUR); localStorage.removeItem(PLAYER)
    history.replaceState(null, '', '/')
    setSession(null); setMeId(''); setGmKey(''); setView('home')
    socket?.emit('get-sessions', gmKeys(), setSessions)
  }

  // Банер «немає зв'язку» — лише якщо зв'язку немає довше 2 с (а не на мить під час завантаження)
  const [lost, setLost] = useState(false)
  useEffect(() => {
    if (connected) { setLost(false); return }
    const t = setTimeout(() => setLost(true), 2000)
    return () => clearTimeout(t)
  }, [connected])

  const offline = lost && (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 bg-fire-600 text-white text-sm font-bold px-4 py-2 rounded-full shadow-lg" role="status">
      Немає зв'язку з островом… перепідключаємось
    </div>
  )

  if (view === 'gm' && socket) return <>{offline}<GMView socket={socket} sessionId={sessionId} gmKey={gmKey} session={session} onLeave={leave} /></>
  if (view === 'player' && socket) return <>{offline}<PlayerView socket={socket} sessionId={sessionId} meId={meId} session={session} onLeave={leave} /></>

  if (view === 'join') return (
    <main className="min-h-screen flex items-center justify-center p-4">
      {offline}
      <form className="card w-full max-w-md space-y-5" onSubmit={(e) => { e.preventDefault(); join() }}>
        <div className="text-center space-y-1">
          <h1 className="text-3xl font-bold font-serif">Ласкаво просимо</h1>
          <p className="text-ocean-400">Створіть персонажа, щоб почати виживання.</p>
        </div>
        <label className="block space-y-1"><span className="label">Код острова</span>
          <input className="input font-mono tracking-widest" value={sessionId} onChange={(e) => setSessionId(e.target.value)} placeholder="напр. rcfm0pn" autoCapitalize="none" /></label>
        <label className="block space-y-1"><span className="label">Ім'я персонажа</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Як вас звати?" autoFocus maxLength={30} /></label>
        <label className="block space-y-1"><span className="label">Стартовий предмет</span>
          <input className="input" value={item} onChange={(e) => setItem(e.target.value)} placeholder="Наприклад: ніж, сірники…" maxLength={60} /></label>
        {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}
        <button className="btn btn-primary w-full py-3.5 text-base" disabled={!connected}>Приєднатися</button>
        <button type="button" className="btn btn-ghost w-full" onClick={() => { setView('home'); setError('') }}>Назад</button>
      </form>
    </main>
  )

  return (
    <main className="min-h-screen max-w-3xl mx-auto px-4 py-10 md:py-16 space-y-10">
      {offline}
      <header className="text-center space-y-5">
        <span className="inline-flex items-center gap-2 text-xs text-ocean-400 border border-ocean-700 rounded-full px-3 py-1.5"><Compass size={14} /> Рольова гра на виживання</span>
        <h1 className="text-6xl md:text-7xl font-bold font-serif tracking-tight">ОСТРІВ</h1>
        <p className="text-ocean-400 text-lg max-w-md mx-auto">Виживайте разом на безлюдному острові. Стежте за ресурсами, будуйте укриття і кидайте виклик долі.</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button className="btn btn-primary px-7 py-3.5 text-base" onClick={createSession} disabled={!connected}><Anchor size={18} /> Створити гру</button>
          <button className="btn btn-secondary px-7 py-3.5 text-base" onClick={() => setView('join')}><Users size={18} /> Я гравець</button>
        </div>
        {error && <p className="text-red-300 text-sm" role="alert">{error}</p>}
      </header>

      {sessions.length > 0 && (
        <section className="card space-y-3">
          <h2 className="font-bold text-lg flex items-center gap-2"><Map size={18} className="text-fire-400" /> Ваші острови</h2>
          <ul className="space-y-2">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center gap-3 bg-ocean-950/50 border border-ocean-800 rounded-xl p-3">
                <div className="flex-1 min-w-0">
                  <p className="font-bold truncate">{s.islandName}</p>
                  <p className="text-xs text-ocean-400">{s.playersCount} гравців · {new Date(s.createdAt).toLocaleDateString('uk-UA')} · код {s.id}</p>
                </div>
                <button className="btn btn-secondary min-h-9 py-1" onClick={() => openAsGM(s.id)}>Вести гру</button>
                <button className="btn-icon" onClick={() => deleteSession(s.id)} aria-label={`Видалити ${s.islandName}`}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}

export default App
