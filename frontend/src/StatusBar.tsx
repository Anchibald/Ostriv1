// Спільна смуга для всіх: день, день/ніч, таймер. Ведучий бачить ще й кнопки керування.
import { useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'
import { Moon, Pause, Play, RotateCcw, Sun, Timer } from 'lucide-react'
import type { Session } from './types'

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const TIMER_MINUTES = [1, 3, 5, 10]

export function StatusBar({ session, gm }: { session: Session | null; gm?: { socket: Socket; sessionId: string; gmKey: string } }) {
  const [, tick] = useState(0)
  const t = session?.timer
  useEffect(() => {
    if (!t?.isRunning) return
    const id = setInterval(() => tick((n) => n + 1), 500)
    return () => clearInterval(id)
  }, [t?.isRunning, t?.endsAt])
  if (!session) return null
  const left = t?.isRunning && t.endsAt ? Math.max(0, Math.round((Date.parse(t.endsAt) - Date.now()) / 1000)) : t?.remaining ?? 0
  const act = (ev: string, extra: object = {}) => gm?.socket.emit(ev, { sessionId: gm.sessionId, gmKey: gm.gmKey, ...extra }, () => {})
  const hasTimer = (t?.duration ?? 0) > 0

  return (
    <div className={'card !p-3 flex flex-wrap items-center gap-x-4 gap-y-2 ' + (session.isNight ? '!bg-indigo-950/80 !border-indigo-800' : '')}>
      <span className="flex items-center gap-2">
        {session.isNight ? <Moon size={20} className="text-indigo-300" /> : <Sun size={20} className="text-fire-400" />}
        <span className="label">{session.isNight ? 'Ніч' : 'День'}</span>
        <b className="text-2xl text-fire-500 tabular-nums">{session.day}</b>
      </span>
      {hasTimer && (
        <span className={'flex items-center gap-2 text-2xl font-bold tabular-nums ' + (left === 0 ? 'text-red-400 animate-pulse' : left <= 10 ? 'text-fire-400' : '')}>
          <Timer size={20} /> {fmt(left)}
          <span className="text-xs font-normal text-ocean-400">{left === 0 ? 'час вийшов' : !t?.isRunning ? 'пауза' : ''}</span>
        </span>
      )}
      {gm && (
        <span className="flex flex-wrap gap-1.5 ml-auto">
          <button className="btn btn-ghost min-h-9 px-2.5 py-1" onClick={() => act('gm-toggle-night')}>
            {session.isNight ? <><Sun size={16} /> День</> : <><Moon size={16} /> Ніч</>}
          </button>
          {TIMER_MINUTES.map((m) => (
            <button key={m} className="btn btn-secondary min-h-9 px-2.5 py-1 normal-case" onClick={() => act('gm-timer', { action: 'start', seconds: m * 60 })}>{m} хв</button>
          ))}
          {t?.isRunning
            ? <button className="btn-icon" onClick={() => act('gm-timer', { action: 'pause' })} aria-label="Пауза"><Pause size={16} /></button>
            : left > 0 && <button className="btn-icon" onClick={() => act('gm-timer', { action: 'start' })} aria-label="Продовжити"><Play size={16} /></button>}
          {hasTimer && <button className="btn-icon" onClick={() => act('gm-timer', { action: 'reset' })} aria-label="Скинути таймер"><RotateCcw size={16} /></button>}
        </span>
      )}
    </div>
  )
}
