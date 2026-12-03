// The pipeline: every post as one of four steps, To approve → Approved → Scheduled → Published.
//
// Two rules decide everything here:
//   1. One card per story. The Instagram and Facebook copies of the same post are one card,
//      sitting in the step of its least advanced copy, so a story is approved once.
//   2. A post only gets an Approve button when it could really go out: no open question,
//      no missing photo, no video still to record, no "[? name]" left in the text.
import type { Channel, Photo, Post, Tool } from './data'
import { dayKey, dateTime, fromLocalInput, time, TOOL_LABEL } from './format'
import { parseQuestions, toolOf, VISUAL, type Question } from './home'

export type Step = 'approve' | 'approved' | 'scheduled' | 'published'

export const STEPS: { id: Step; name: string; short: string; what: string }[] = [
  { id: 'approve', name: 'To approve', short: 'To approve', what: 'Waiting for your yes. Ready ones first.' },
  { id: 'approved', name: 'Approved', short: 'Approved', what: 'You said yes. On its way to the posting tool.' },
  { id: 'scheduled', name: 'Scheduled', short: 'Scheduled', what: 'In the tool’s queue with a date. Nothing more to do.' },
  { id: 'published', name: 'Published', short: 'Published', what: 'Live. Results come in after it goes out.' },
]

const STEP_OF: Record<string, Step> = {
  draft: 'approve', change: 'approve', approved: 'approved', scheduled: 'scheduled', published: 'published',
}
const RANK: Record<Step, number> = { approve: 0, approved: 1, scheduled: 2, published: 3 }

/** Claude's publishing run, in Madrid time. weekday null = every day. */
export const PUBLISH_RUN = { weekday: null as number | null, time: '09:56' }

/** The next time the publishing run fires after `now`. */
export function nextRunAt(now = new Date(), run = PUBLISH_RUN): Date | null {
  for (let i = 0; i < 8; i++) {
    const d = new Date(now.getTime() + i * 86400000)
    const key = dayKey(d.toISOString())
    const weekday = new Date(`${key}T12:00:00Z`).getUTCDay()
    if (run.weekday !== null && weekday !== run.weekday) continue
    const iso = fromLocalInput(`${key}T${run.time}`)
    if (iso && new Date(iso).getTime() > now.getTime()) return new Date(iso)
  }
  return null
}

// ───────── Results ─────────

export interface Metrics {
  post_id: string
  fetched_at: string
  views: number | null
  likes: number | null
  comments: number | null
  shares: number | null
  saves: number | null
}
export type Totals = Omit<Metrics, 'post_id'>

function add(a: number | null, b: number | null): number | null {
  if (a === null || a === undefined) return b ?? null
  if (b === null || b === undefined) return a
  return a + b
}
/** Sum the newest reading of every copy of a story. All-null stays null, so the card shows a dash. */
export function totalOf(list: Metrics[]): Totals | null {
  if (!list.length) return null
  let t: Totals = { fetched_at: list[0].fetched_at, views: null, likes: null, comments: null, shares: null, saves: null }
  for (const m of list) {
    t = {
      fetched_at: m.fetched_at > t.fetched_at ? m.fetched_at : t.fetched_at,
      views: add(t.views, m.views), likes: add(t.likes, m.likes),
      comments: add(t.comments, m.comments), shares: add(t.shares, m.shares), saves: add(t.saves, m.saves),
    }
  }
  const empty = t.views === null && t.likes === null && t.comments === null && t.shares === null && t.saves === null
  return empty ? null : t
}

// ───────── What stops a post going out ─────────

export type BlockerKind = 'claude' | 'question' | 'photo' | 'upload' | 'video' | 'carousel' | 'placeholder' | 'nodate'

export interface Blocker {
  kind: BlockerKind
  text: string                  // what is missing, in Arcadie's words
  action: string                // the button's label
  postIds: string[]
  questions?: Question[]
}

/** "[? ani]", "[? nume]", "[?]" — a gap Claude left in the caption. */
const PLACEHOLDER = /\[[^\]]*\?[^\]]*\]/
const NEEDS_VIDEO = /\bVIDEO:/i
const NEEDS_CAROUSEL = /\bCAROUSEL:/i
const NEEDS_UPLOAD = /photo needs uploading/i

export function blockersOf(list: Post[], chById: Record<string, Channel>): Blocker[] {
  const out: Blocker[] = []
  const ids = (ps: Post[]) => ps.map((p) => p.id)
  const open = list.filter((p) => p.status === 'draft' || p.status === 'change')

  const changing = open.filter((p) => p.status === 'change')
  if (changing.length) {
    out.push({ kind: 'claude', text: 'Claude is rewriting it after your note. It comes back here when it’s ready.', action: '', postIds: ids(changing) })
  }

  // Copies of one story carry the same note, so ask each question once.
  const all = open.flatMap((p) => parseQuestions(p.id, p.change_note))
  const questions = all.filter((q, i) => all.findIndex((x) => x.text === q.text) === i)
  if (questions.length) {
    out.push({
      kind: 'question', postIds: [...new Set(all.map((q) => q.postId))], questions,
      text: questions.length === 1 ? 'Claude needs one answer from you.' : `Claude needs ${questions.length} answers from you.`,
      action: 'Answer',
    })
  }

  const video = open.filter((p) => NEEDS_VIDEO.test(p.change_note ?? ''))
  if (video.length) out.push({ kind: 'video', text: 'A video to record.', action: 'Add the video', postIds: ids(video) })

  const carousel = open.filter((p) => NEEDS_CAROUSEL.test(p.change_note ?? ''))
  if (carousel.length) out.push({ kind: 'carousel', text: 'The carousel slides still need making.', action: 'Add the slides', postIds: ids(carousel) })

  const placeholder = open.filter((p) => PLACEHOLDER.test(p.caption))
  if (placeholder.length) out.push({ kind: 'placeholder', text: 'The text still has gaps Claude couldn’t fill.', action: 'Fill them in', postIds: ids(placeholder) })

  const upload = open.filter((p) => NEEDS_UPLOAD.test(p.change_note ?? '')
    || (p.post_photos ?? []).some((pp) => !pp.photo.public_url))
  if (upload.length) out.push({ kind: 'upload', text: 'A photo Claude picked still needs uploading.', action: 'Upload it', postIds: ids(upload) })

  const noPhoto = open.filter((p) => VISUAL.has(chById[p.channel]?.network ?? '') && !(p.post_photos?.length))
  if (noPhoto.length && !upload.length) {
    out.push({ kind: 'photo', text: 'No photo yet, and Instagram needs one.', action: 'Add a photo', postIds: ids(noPhoto) })
  }

  const noDate = open.filter((p) => !p.scheduled_at)
  if (noDate.length === open.length && open.length) {
    out.push({ kind: 'nodate', text: 'No date yet.', action: 'Pick a date', postIds: ids(noDate) })
  }
  return out
}

// ───────── The next free slot for a channel ─────────

/**
 * When a post's time has passed, offer the next one that fits the channel's own rhythm:
 * a day of the week it already posts on, at the same time of day, with nothing else on it.
 */
export function nextFreeSlot(post: Post, all: Post[], now = new Date()): string | null {
  const mine = all.filter((p) => p.channel === post.channel && p.status !== 'skipped' && p.scheduled_at)
  const hhmm = post.scheduled_at ? time(post.scheduled_at) : (mine.length ? time(mine[0].scheduled_at!) : '09:00')
  const weekdays = new Set(mine.map((p) => new Date(`${dayKey(p.scheduled_at!)}T12:00:00Z`).getUTCDay()))
  const taken = new Set(mine.filter((p) => new Date(p.scheduled_at!).getTime() > now.getTime()).map((p) => dayKey(p.scheduled_at!)))
  for (let i = 0; i < 21; i++) {
    const key = dayKey(new Date(now.getTime() + i * 86400000).toISOString())
    const weekday = new Date(`${key}T12:00:00Z`).getUTCDay()
    if (weekdays.size && !weekdays.has(weekday)) continue
    if (taken.has(key)) continue
    const iso = fromLocalInput(`${key}T${hhmm}`)
    if (iso && new Date(iso).getTime() > now.getTime() + 3600000) return iso
  }
  return null
}

// ───────── The cards ─────────

export interface Card {
  key: string
  step: Step
  posts: Post[]
  lead: Post
  accounts: string              // "Arcadie IG + FB"
  owner: string                 // brand of the lead post, for the filter
  title: string                 // first line of the caption
  photos: Photo[]
  due: string | null
  tools: Tool[]
  toolLabel: string
  blockers: Blocker[]
  ready: boolean                // an Approve button appears
  overdue: boolean              // its time has passed and it is not out
  nextSlot: string | null
  waitingSince: string | null   // approved more than an hour ago and still not in a tool
  missesRun: boolean            // the next publishing run is after this post's time
  sendError: string | null
  liveUrl: string | null
  metrics: Totals | null
  byChannel: { label: string; m: Totals | null }[]
}

export function firstLine(s: string, n = 90): string {
  const line = (s || 'Empty caption').split('\n').map((l) => l.trim()).find(Boolean) ?? 'Empty caption'
  return line.length > n ? `${line.slice(0, n - 1)}…` : line
}

export function buildCards(
  posts: Post[], channels: Channel[], metrics: Metrics[] = [], now = new Date(),
): Card[] {
  const chById = Object.fromEntries(channels.map((c) => [c.id, c])) as Record<string, Channel>
  const mById = new Map<string, Metrics>()
  for (const m of metrics) mById.set(m.post_id, m)

  const groups = new Map<string, Post[]>()
  for (const p of posts) {
    if (p.status === 'skipped') continue
    const k = p.pair_id ?? p.id
    groups.set(k, [...(groups.get(k) ?? []), p])
  }

  const cards: Card[] = []
  for (const [key, list] of groups) {
    const step = list.map((p) => STEP_OF[p.status] ?? 'approve').reduce((a, b) => (RANK[a] <= RANK[b] ? a : b))
    const behind = list.filter((p) => (STEP_OF[p.status] ?? 'approve') === step)
    const lead = behind[0] ?? list[0]
    const dates = list.map((p) => p.scheduled_at).filter(Boolean).sort() as string[]
    const due = dates[0] ?? null
    const blockers = step === 'approve' ? blockersOf(behind, chById) : []
    const tools = [...new Set(behind.map((p) => toolOf(p, chById)).filter(Boolean))] as Tool[]
    const sent = behind.some((p) => p.external_id)
    const run = nextRunAt(now)

    const overdue = !!due && new Date(due).getTime() < now.getTime() && (step === 'approve' || step === 'approved')
    const byHand = tools.every((t) => t === 'browser' || t === 'manual')
    const missesRun = step === 'approved' && !sent && !byHand && !!due && !!run
      && new Date(due).getTime() < run.getTime()

    const waiting = behind.filter((p) => p.status === 'approved' && p.approved_at
      && now.getTime() - new Date(p.approved_at).getTime() > 3600000 && !p.external_id)
    const mine = list.map((p) => mById.get(p.id)).filter(Boolean) as Metrics[]

    cards.push({
      key, step, posts: list, lead,
      accounts: [...new Set(list.map((p) => chById[p.channel]?.label ?? p.channel))].join(' + '),
      owner: lead.brand,
      title: firstLine(lead.caption),
      photos: list.flatMap((p) => p.post_photos ?? []).map((pp) => pp.photo)
        .filter((ph, i, a) => a.findIndex((x) => x.id === ph.id) === i),
      due, tools,
      toolLabel: tools.map((t) => TOOL_LABEL[t] ?? t).join(' and '),
      blockers,
      ready: step === 'approve' && blockers.length === 0,
      overdue,
      nextSlot: overdue || missesRun ? nextFreeSlot(lead, posts, now) : null,
      waitingSince: waiting.length ? waiting[0].approved_at : null,
      missesRun,
      sendError: behind.map((p) => p.send_error).find(Boolean) ?? null,
      liveUrl: list.map((p) => p.external_url).find(Boolean) ?? null,
      metrics: totalOf(mine),
      byChannel: list.map((p) => ({
        label: chById[p.channel]?.label ?? p.channel,
        m: totalOf([mById.get(p.id)].filter(Boolean) as Metrics[]),
      })),
    })
  }

  // Inside a step: ready first, then by date. Published: newest first.
  return cards.sort((a, b) => {
    if (RANK[a.step] !== RANK[b.step]) return RANK[a.step] - RANK[b.step]
    if (a.step === 'published') return (b.due ?? '').localeCompare(a.due ?? '')
    if (a.step === 'approve' && a.ready !== b.ready) return a.ready ? -1 : 1
    return (a.due ?? '9999').localeCompare(b.due ?? '9999')
  })
}

/** Cards that need Arcadie to do something before they can go out. */
export function needsYou(cards: Card[]): Card[] {
  return cards.filter((c) => c.blockers.some((b) => b.kind !== 'claude') || c.overdue || c.waitingSince || c.sendError || c.missesRun)
}

// ───────── Sentences the cards say ─────────

/** What happens next, for a card in To approve. `planned` = it can't be approved yet. */
export function goesOutLine(c: Card, now = new Date(), planned = false): string {
  const byHand = c.tools.every((t) => t === 'browser' || t === 'manual')
  if (!c.due) return byHand ? 'You post this one yourself, once it has a date.' : 'It needs a date before it can go out.'
  const when = dateTime(c.due)
  if (planned) return `Planned for ${when}${byHand ? ', for you to post' : ` through ${c.toolLabel}`}.`
  if (new Date(c.due).getTime() < now.getTime()) {
    return c.nextSlot
      ? `Its time (${when}) has passed. The next free place is ${dateTime(c.nextSlot)}.`
      : `Its time (${when}) has passed, so it needs a new one.`
  }
  return byHand
    ? `You post this one yourself on ${when}. Claude can’t post to ${c.toolLabel}.`
    : `Goes out ${when} through ${c.toolLabel}, once you approve.`
}

/** What happens next, for a card in Approved. */
export function approvedLine(c: Card, now = new Date()): string {
  const run = nextRunAt(now)
  const byHand = c.tools.every((t) => t === 'browser' || t === 'manual')
  if (c.sendError) return `Not sent: ${c.sendError}`
  if (byHand) return c.due ? `Ready for you to post on ${dateTime(c.due)}.` : 'Ready for you to post.'
  if (c.overdue) {
    return c.nextSlot
      ? `Never went out: its time (${c.due ? dateTime(c.due) : '—'}) passed before it was sent. The next free place is ${dateTime(c.nextSlot)}.`
      : `Never went out: its time (${c.due ? dateTime(c.due) : '—'}) has passed.`
  }
  if (c.missesRun && c.nextSlot) {
    return `Claude’s next run is ${dateTime(run!.toISOString())}, after this post’s time (${dateTime(c.due!)}). As it stands it would be missed. The next free place is ${dateTime(c.nextSlot)}.`
  }
  const to = `Claude puts it in ${c.toolLabel} at the next run${run ? ` (${dateTime(run.toISOString())})` : ''}.`
  return c.due ? `${to} It goes out ${dateTime(c.due)}.` : to
}
