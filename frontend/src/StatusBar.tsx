// Спільна смуга для всіх: день, день/ніч, таймер. Ведучий бачить ще й кнопки керування.
import { useEffect, useState } from 'react'
import type { Socket } from 'socket.io-client'

export interface TimerState { duration: number; remaining: number; isRunning: boolean; endsAt?: string | null }
export interface StatusSession { day: number; isNight: boolean; timer?: TimerState }

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const b = 'px-2 py-1 border border-island-sand/70 text-[10px] uppercase'

export function StatusBar({ session, gm }: { session: StatusSession | null; gm?: { socket: Socket; sessionId: string; gmKey: string } }) {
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

  return (
    <div className={'flex flex-wrap items-center gap-3 px-3 py-2 border-2 border-island-sand text-xs ' + (session.isNight ? 'bg-indigo-950/80' : 'bg-black/50')}>
      <span className="font-bold">{session.isNight ? '🌙 Ніч' : '☀️ День'} {session.day}</span>
      {(t?.duration ?? 0) > 0 && (
        <span className={'font-bold text-base ' + (left === 0 ? 'text-red-400 animate-pulse' : left <= 10 ? 'text-yellow-300' : '')}>
          ⏳ {fmt(left)}{!t?.isRunning && left > 0 ? ' (пауза)' : ''}{left === 0 ? ' — час!' : ''}
        </span>
      )}
      {gm && (
        <span className="flex flex-wrap gap-1 ml-auto">
          <button className={b} onClick={() => act('gm-toggle-night')}>{session.isNight ? '☀️ День' : '🌙 Ніч'}</button>
          {[1, 3, 5].map((m) => <button key={m} className={b} onClick={() => act('gm-timer', { action: 'start', seconds: m * 60 })}>{m} хв</button>)}
          {t?.isRunning
            ? <button className={b} onClick={() => act('gm-timer', { action: 'pause' })}>Пауза</button>
            : left > 0 && <button className={b} onClick={() => act('gm-timer', { action: 'start' })}>Далі</button>}
          {(t?.duration ?? 0) > 0 && <button className={b} onClick={() => act('gm-timer', { action: 'reset' })}>Скинути</button>}
        </span>
      )}
    </div>
  )
}
