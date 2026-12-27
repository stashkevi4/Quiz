export type Question = { value?: number; text: string; answer: string; image?: string; hint?: string }
export type Category = { name: string; description?: string; questions: Question[] }
export type Quiz = { theme?: 'christmas'; rounds: Category[][]; topic: string; final: Question }
export type Player = {
  id: string
  name: string
  online: boolean
  score: number
  reset: boolean
  hasBet: boolean
  hasAnswer: boolean
  bet?: number
  response?: string
  correct?: boolean
}
export type State = {
  music?: {
    title?: string
    clips?: string[]
    part: number
    points: number
    played: number
    sequence: number
    started: number
    reaction?: number
    requests: string[] | null
    previous: { id: string; delay: number }[] | null
  }
  theme?: 'christmas'
  surprise?: boolean
  maximum?: number
  me: string
  phase:
    | 'lobby'
    | 'ready'
    | 'listening'
    | 'revealing'
    | 'board'
    | 'pricing'
    | 'reading'
    | 'buzzing'
    | 'judging'
    | 'solution'
    | 'betting'
    | 'writing'
    | 'grading'
    | 'finished'
  turn: number
  players: Player[]
  round: number
  total: number
  chooser: string
  revealed: number
  complete: boolean
  categories?: {
    name: string
    description?: string
    tiles: { value: number; used: boolean; image: boolean }[]
  }[]
  topic?: string
  question?: Question
  buzzes: { id: string; delay: number }[] | null
  attempted: string[] | null
  outcome?: string
}
export type Send = (type: string, fields?: Record<string, unknown>) => void
export type RoomProps = { s: State; send: Send; code: string }
export type Ticket = { code: string; token: string }
export const money = (n: number) => (n < 0 ? '−' : '') + '$' + Math.abs(n).toLocaleString('uk-UA')
export const nameOf = (s: State, id: string) => s.players.find((p) => p.id === id)?.name

export async function post<T>(path: string, data: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    body: data instanceof File ? data : JSON.stringify(data),
  })
  if (!response.ok) throw Error((await response.text()).trim() || 'Сервер недоступний')
  return response.json()
}
export function enter(role: 'host' | 'play', ticket: Ticket) {
  const route = role + '/' + ticket.code
  sessionStorage.setItem(route, ticket.token)
  localStorage.setItem(route, ticket.token)
  location.hash = route
}
export const message = (err: unknown) =>
  err instanceof TypeError ? 'Не вдалося підключитися до сервера' : String((err as Error).message)
