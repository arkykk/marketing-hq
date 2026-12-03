// Shared pure logic for Home: open questions, the 14-day timeline and the tool limits.
// The four pipeline steps and what needs Arcadie live in pipeline.ts.
import type { Channel, PlanRow, Post, Tool } from './data'
import { dayKey } from './format'

export const VISUAL = new Set(['instagram', 'instagram_facebook', 'tiktok', 'facebook'])

/** Claude's own scheduled runs, shown on the timeline (Madrid time). 0 = Sunday, null = every day. */
export const RUNS: { weekday: number | null; time: string; text: string }[] = [
  { weekday: 0, time: '17:31', text: 'Claude writes next week’s drafts. They land in To approve.' },
  { weekday: null, time: '09:56', text: 'Claude sends everything you approved to its posting tool.' },
]

export function toolOf(p: Pick<Post, 'tool' | 'channel'>, chById: Record<string, Channel>): Tool | undefined {
  return p.tool ?? chById[p.channel]?.tool
}

// ───────── Questions Claude left in a change note ─────────

export interface Question { postId: string; text: string; options: string[] }

/**
 * A note asks something when it holds a "?". Claude writes its open questions after "Open:",
 * which can sit anywhere in the note ("Dec plan #2. VIDEO: … Open: her age; her country?").
 * "Topic: a, b or c?" with single-word options becomes tap buttons.
 */
export function parseQuestions(postId: string, note: string | null): Question[] {
  if (!note || !note.includes('?')) return []
  const m = note.match(/\bopen:\s*([\s\S]+)$/i)
  const open = !!m
  const parts = (m ? m[1] : note).split(/;\s*|\n/).map((part) => part.trim()).filter(Boolean)
  return parts.filter((part) => open || part.includes('?')).map((t) => {
    const text = open && !t.endsWith('?') ? `${t}?` : t
    const m = text.match(/^[^:]+:\s*(.+)\?$/)
    let options: string[] = []
    if (m) {
      const opts = m[1].split(/,\s*|\s+or\s+/).map((o) => o.trim()).filter(Boolean)
      if (opts.length >= 2 && opts.every((o) => !/\s/.test(o))) options = opts
    }
    return { postId, text: text.charAt(0).toUpperCase() + text.slice(1), options }
  })
}

// ───────── Timeline ─────────

export interface DayRow { key: string; date: Date; isToday: boolean; posts: Post[]; runs: { time: string; text: string }[] }

export function timeline(posts: Post[], days = 14, now = new Date()): DayRow[] {
  const out: DayRow[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(now.getTime() + i * 86400000)
    const key = dayKey(d.toISOString())
    const weekday = new Date(`${key}T12:00:00Z`).getUTCDay()
    out.push({
      key, date: d, isToday: i === 0,
      posts: posts.filter((p) => p.scheduled_at && dayKey(p.scheduled_at) === key && p.status !== 'skipped')
        .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!)),
      runs: RUNS.filter((r) => r.weekday === null || r.weekday === weekday).map(({ time, text }) => ({ time, text })),
    })
  }
  return out
}

/** Phone list: empty days in a row fold into one "nothing planned" line. */
export type TimelineEntry = { kind: 'day'; day: DayRow } | { kind: 'gap'; from: DayRow; to: DayRow }
export function foldEmpty(days: DayRow[]): TimelineEntry[] {
  const out: TimelineEntry[] = []
  for (const day of days) {
    const empty = !day.posts.length && !day.runs.length && !day.isToday
    const last = out[out.length - 1]
    if (empty && last?.kind === 'gap') last.to = day
    else if (empty) out.push({ kind: 'gap', from: day, to: day })
    else out.push({ kind: 'day', day })
  }
  return out
}

// ───────── Tool limits ─────────

export interface Limit {
  tool: 'typefully' | 'metricool' | 'buffer'
  channels: string
  kind: 'month' | 'queue'
  limit: number
  sent: number
  scheduled: number
  waiting: number        // month: drafts / approved posts dated this month, not yet in the tool
  left: number
  nextMonth: number      // month: already scheduled for next month
  note?: string
}

export const TOOL_NOTE: Partial<Record<Limit['tool'], string>> = {
  metricool: 'Limit still to confirm in Metricool.',
  buffer: 'Buffer holds up to this many scheduled posts at once. A spot frees up when a post goes out.',
}

export function limits(channels: Channel[], rows: PlanRow[], monthStart: string, nextStart: string, nextEnd: string, now = new Date()): Limit[] {
  const chById = Object.fromEntries(channels.map((c) => [c.id, c]))
  const out: Limit[] = []
  for (const tool of ['typefully', 'metricool', 'buffer'] as const) {
    const chs = channels.filter((c) => c.tool === tool)
    const limit = Math.max(0, ...chs.map((c) => c.monthly_limit ?? 0))
    if (!chs.length || !limit) continue
    const mine = rows.filter((r) => (r.tool ?? chById[r.channel]?.tool) === tool && r.scheduled_at)
    const inMonth = mine.filter((r) => r.scheduled_at! >= monthStart && r.scheduled_at! < nextStart)
    const label = chs.map((c) => c.label).join(' + ')
    if (tool === 'buffer') {
      const queued = mine.filter((r) => r.status === 'scheduled' && new Date(r.scheduled_at!).getTime() > now.getTime()).length
      out.push({ tool, channels: label, kind: 'queue', limit, sent: 0, scheduled: queued, waiting: 0, left: Math.max(0, limit - queued), nextMonth: 0, note: TOOL_NOTE.buffer })
      continue
    }
    const sent = inMonth.filter((r) => r.status === 'published').length
    const scheduled = inMonth.filter((r) => r.status === 'scheduled').length
    const waiting = inMonth.filter((r) => ['draft', 'change', 'approved'].includes(r.status)).length
    const nextMonth = mine.filter((r) => r.status === 'scheduled' && r.scheduled_at! >= nextStart && r.scheduled_at! < nextEnd).length
    out.push({ tool, channels: label, kind: 'month', limit, sent, scheduled, waiting, left: Math.max(0, limit - sent - scheduled), nextMonth, note: TOOL_NOTE[tool] })
  }
  return out
}
