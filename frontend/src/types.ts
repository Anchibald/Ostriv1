// Спільні типи стану гри (дзеркалять SessionData у src/app.ts)
export interface Item { id: string; name: string; quantity: number }
export interface Character { id: string; name: string; hp: number; maxHp: number; food: number; water: number; hasShelter: boolean; inventory: Item[] }
export interface LogEntry { type: 'chat' | 'roll' | 'system' | 'emote'; sender?: string; message?: string; dice?: string; result?: string; timestamp: string }
export interface DeckEntry { day: number; id: number; playerName?: string }
export interface Deck { used: number[]; off: number[]; history: DeckEntry[] }
export interface TimerState { duration: number; remaining: number; isRunning: boolean; endsAt?: string | null }
export interface Session {
  islandName: string
  day: number
  isNight: boolean
  timer?: TimerState
  campInventory?: { food: number; water: number; items: Item[] }
  players: Record<string, Character>
  logs: LogEntry[]
  eventDeck?: Deck
  tideDeck?: Deck
}
export interface IslandEvent { id: number; name: string; desc: string; isNew: boolean }
export interface TideItem { id: number; name: string; desc: string; harmful: boolean; isNew: boolean }
export interface SessionInfo { id: string; islandName: string; createdAt: string; playersCount: number }
