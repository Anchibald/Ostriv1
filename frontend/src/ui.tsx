// Спільні частини інтерфейсу: журнал, запрошення з QR-кодом, шкала показника.
import { useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { Check, Copy, QrCode, X } from 'lucide-react'
import type { LogEntry } from './types'

export const inviteUrl = (sessionId: string) => `${window.location.origin}/?s=${sessionId}`

/** Журнал подій: новий запис знизу, автопрокрутка. */
export function Log({ logs, className = '' }: { logs: LogEntry[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight }) }, [logs.length])
  return (
    <div ref={ref} className={'overflow-y-auto p-4 space-y-3 font-serif text-[15px] ' + className}>
      {logs.map((l, i) => (
        <div key={i} className="animate-rise pl-3 border-l-2 border-ocean-700">
          <div className="text-[11px] text-ocean-500 font-sans">{new Date(l.timestamp).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}</div>
          {l.type === 'system' && <div className="text-sand-200 leading-snug">{l.message}</div>}
          {l.type === 'chat' && <div className="leading-snug"><b className="font-sans text-water-400">{l.sender}:</b> {l.message}</div>}
          {l.type === 'emote' && <div className="italic text-sand-300">* {l.sender} {l.message} *</div>}
          {l.type === 'roll' && (
            <div className="font-sans"><span className="text-ocean-400">🎲 {l.sender} · {l.dice}</span> <b className="text-fire-400 text-lg ml-1">{l.result}</b></div>
          )}
        </div>
      ))}
      {logs.length === 0 && <p className="text-ocean-500 italic">Поки тиша…</p>}
    </div>
  )
}

/** Кнопка «Запросити гравців» → вікно з QR-кодом, посиланням і кодом острова. */
export function InviteButton({ sessionId, big = false }: { sessionId: string; big?: boolean }) {
  const [open, setOpen] = useState(false)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const url = inviteUrl(sessionId)
  useEffect(() => {
    if (open) QRCode.toDataURL(url, { width: 560, margin: 1, color: { dark: '#020617', light: '#fefce8' } }).then(setQr)
  }, [open, url])
  const copy = () => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500) }
  return (
    <>
      <button className={'btn btn-secondary w-full ' + (big ? 'py-4' : '')} onClick={() => setOpen(true)}>
        <QrCode size={18} /> Запросити гравців
      </button>
      {open && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setOpen(false)} role="dialog" aria-modal="true" aria-label="Запросити гравців">
          <div className="card max-w-md w-full text-center space-y-4" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold">Запросити гравців</h2>
              <button className="btn-icon" onClick={() => setOpen(false)} aria-label="Закрити"><X size={18} /></button>
            </div>
            <p className="text-ocean-400 text-sm">Наведіть камеру телефона на код або надішліть посилання в чат гри.</p>
            {qr ? <img src={qr} alt={`QR-код: ${url}`} className="w-full max-w-72 mx-auto rounded-xl" /> : <div className="aspect-square max-w-72 mx-auto bg-ocean-800 rounded-xl" />}
            <div className="flex gap-2 items-center bg-ocean-950/60 border border-ocean-700 rounded-xl p-2">
              <span className="flex-1 truncate text-sm text-left px-2 font-mono">{url}</span>
              <button className="btn btn-primary min-h-9 py-1.5" onClick={copy}>{copied ? <><Check size={16} /> Скопійовано</> : <><Copy size={16} /> Копіювати</>}</button>
            </div>
            <p className="text-sm">Код острова: <b className="font-mono text-fire-400 text-lg tracking-widest">{sessionId}</b></p>
          </div>
        </div>
      )}
    </>
  )
}

/** Шкала + кнопки −/+ (кнопки лише якщо передано onChange). */
export function Stat({ icon, label, value, max, color, onChange, compact = false, step = 1 }: { icon: string; label: string; value: number; max?: number; color: string; onChange?: (d: number) => void; compact?: boolean; step?: number }) {
  const stepTxt = step.toLocaleString('uk-UA')
  const pct = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-ocean-400 flex-1 whitespace-nowrap" title={label}>{icon}{compact ? <span className="sr-only"> {label}</span> : ' ' + label}</span>
        {onChange && <button className="btn-icon w-7 h-7" onClick={() => onChange(-step)} aria-label={`${label} мінус ${stepTxt}`}>−</button>}
        <b className="min-w-10 text-center tabular-nums">{value.toLocaleString('uk-UA')}{max ? <span className="text-ocean-500 font-normal">/{max}</span> : null}</b>
        {onChange && <button className="btn-icon w-7 h-7" onClick={() => onChange(step)} aria-label={`${label} плюс ${stepTxt}`}>+</button>}
      </div>
      {max ? <div className="h-1.5 rounded-full bg-ocean-800 overflow-hidden"><div className={'h-full rounded-full transition-all ' + color} style={{ width: pct + '%' }} /></div> : null}
    </div>
  )
}
