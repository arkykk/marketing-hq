import { useEffect, useMemo, useState } from 'react'
import {
  approveMany, listChannels, listMetrics, listPlanRows, listPosts, markPublished, markStoryPublished,
  sendNote, setPostPhotos, setWhen, unapprove, uploadPhoto,
  type Channel, type Post,
} from '../lib/data'
import { dateTime, madridMonthStart, monthName, shortDay, time, TOOL_LABEL } from '../lib/format'
import { foldEmpty, limits, timeline, type DayRow, type Limit, type Question } from '../lib/home'
import {
  approvedLine, buildCards, firstLine, goesOutLine, needsYou, STEPS,
  type Card, type Metrics, type Step, type Totals,
} from '../lib/pipeline'
import { Eyebrow, Icon, StatusPill, errorText, toast } from '../ui'

type Filter = 'all' | 'arcadie' | 'bigfish'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All channels' }, { id: 'arcadie', label: 'Arcadie' }, { id: 'bigfish', label: 'Big Fish' },
]

export default function Home() {
  const [channels, setChannels] = useState<Channel[]>([])
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [metrics, setMetrics] = useState<Metrics[]>([])
  const [lims, setLims] = useState<Limit[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [step, setStep] = useState<Step>('approve')
  const [confirm, setConfirm] = useState<{ title: string; line: string; ids: string[] } | null>(null)

  async function load() {
    try {
      const m0 = madridMonthStart(0), m1 = madridMonthStart(1), m2 = madridMonthStart(2)
      const past = new Date(Date.now() - 30 * 86400000).toISOString()
      const [c, p, rows, mets] = await Promise.all([
        listChannels(),
        listPosts(past, new Date(Date.now() + 40 * 86400000).toISOString()),
        listPlanRows(m0 < past ? m0 : past, m2),
        listMetrics(),
      ])
      setChannels(c); setPosts(p); setMetrics(mets); setLims(limits(c, rows, m0, m1, m2)); setErr(null)
    } catch (e) { setErr(errorText(e)) }
  }
  useEffect(() => { load() }, [])

  const chById = useMemo(() => Object.fromEntries(channels.map((c) => [c.id, c])), [channels])
  const cards = useMemo(() => buildCards(posts ?? [], channels, metrics), [posts, channels, metrics])
  const shown = useMemo(() => filter === 'all' ? cards : cards.filter((c) => c.owner === filter), [cards, filter])
  const byStep = useMemo(() => Object.fromEntries(
    STEPS.map((s) => [s.id, shown.filter((c) => c.step === s.id)]),
  ) as Record<Step, Card[]>, [shown])
  const needs = useMemo(() => needsYou(shown), [shown])

  const days = useMemo(() => timeline(posts ?? []), [posts])
  const undated = (posts ?? []).filter((p) => !p.scheduled_at && p.status !== 'skipped' && p.status !== 'published')
  const today = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

  const common = { chById, onDone: load, onConfirm: setConfirm }

  return (
    <main className="page page-wide">
      <div className="head">
        <div className="stack" style={{ gap: 10, minWidth: 0 }}>
          <Eyebrow>{today}</Eyebrow>
          <h1 className="h1">Every post, step by step</h1>
        </div>
        <a className="icon-btn filled" aria-label="Add a post" href="#/posts?new=1"><Icon name="plus" /></a>
      </div>

      <div className="filters" aria-label="Channels">
        {FILTERS.map((f) => (
          <button key={f.id} className="filter" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>
        ))}
      </div>

      {err && <p className="err">{err}</p>}
      {posts === null && !err && <p className="muted">Loading…</p>}

      {confirm && (
        <section className="confirm" role="status">
          <span className="confirm-tick" aria-hidden="true"><Icon name="check" size={18} stroke={2.4} /></span>
          <div className="stack" style={{ gap: 4, minWidth: 0, flex: 1 }}>
            <span style={{ fontSize: 18, fontWeight: 500 }}>Approved</span>
            <span style={{ fontSize: 15, lineHeight: 1.4 }}>{confirm.title}</span>
            <span className="small">{confirm.line}</span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-outline" onClick={async () => {
              try { await unapprove(confirm.ids); setConfirm(null); toast('Back in To approve'); load() } catch (e) { toast(errorText(e)) }
            }}>Undo</button>
            <button className="btn btn-text" onClick={() => setConfirm(null)}>Close</button>
          </div>
        </section>
      )}

      {posts !== null && needs.length > 0 && <NeedsBanner cards={needs} onGo={setStep} />}

      {posts !== null && (
        <>
          <nav className="pipe-tabs" aria-label="Steps">
            {STEPS.map((s) => (
              <button key={s.id} className="pipe-tab" aria-pressed={step === s.id} onClick={() => setStep(s.id)}>
                <b>{byStep[s.id].length}</b><span>{s.short}</span>
              </button>
            ))}
          </nav>

          <section className="pipe" aria-label="Pipeline">
            {STEPS.map((s) => (
              <div key={s.id} className={`pipe-col${step === s.id ? ' on' : ''}`}>
                <div className="pipe-head">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: 18, fontWeight: 500 }}>{s.name}</span>
                    <span className="chip">{byStep[s.id].length}</span>
                  </div>
                  <span className="small">{s.what}</span>
                </div>
                {byStep[s.id].length === 0 && <p className="small" style={{ padding: '4px 6px' }}>{emptyText(s.id)}</p>}
                {byStep[s.id].map((c) => <PipeCard key={c.key} card={c} {...common} />)}
                {s.id === 'approved' && byStep.approved.length > 0 && (
                  <p className="small" style={{ padding: '4px 6px' }}>
                    This step is normally empty. A post waiting here more than an hour needs a look.
                  </p>
                )}
              </div>
            ))}
          </section>
        </>
      )}

      <section className="stack" style={{ gap: 14, marginTop: 28 }} aria-labelledby="tl-h">
        <div className="head" style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div className="stack" style={{ gap: 10 }}>
            <Eyebrow>Next 14 days</Eyebrow>
            <h2 className="h1" id="tl-h">What goes out when</h2>
          </div>
          <div className="chips" aria-label="Statuses">
            {['draft', 'change', 'approved', 'scheduled', 'published'].map((s) => <StatusPill key={s} status={s} />)}
          </div>
        </div>
        {posts && <TimelineList days={days} chById={chById} />}
        {posts && <TimelineGrid days={days} chById={chById} />}
        {undated.length > 0 && (
          <div className="nodate">
            <div className="stack" style={{ gap: 4, minWidth: 0 }}>
              <span style={{ fontSize: 16, fontWeight: 500 }}>No date yet · {undated.length} {undated.length === 1 ? 'post' : 'posts'}</span>
              <span className="muted">{undated.map((p) => `${chById[p.channel]?.label ?? p.channel}: ${firstLine(p.caption, 28)}`).join(' · ')}</span>
            </div>
            <a className="btn btn-outline" href={`#/post/${undated[0].id}`}>Pick dates</a>
          </div>
        )}
      </section>

      <section className="stack" style={{ gap: 14, marginTop: 28 }} aria-labelledby="limits-h">
        <div className="stack" style={{ gap: 10 }}>
          <Eyebrow>{monthName(new Date().toISOString())}</Eyebrow>
          <h2 className="h1" id="limits-h">Tool limits</h2>
          <p className="muted"><b className="k">Sent</b> = already live. <b className="k">Scheduled</b> = waiting in the tool with a date.</p>
        </div>
        <div className="limits-row">
          {lims.map((l) => <LimitCard key={l.tool} l={l} />)}
        </div>
        {posts && <Legend />}
      </section>
    </main>
  )
}

function emptyText(s: Step): string {
  if (s === 'approve') return 'Nothing waiting for you.'
  if (s === 'approved') return 'Nothing waiting to be sent. That is how it should look.'
  if (s === 'scheduled') return 'Nothing in a tool’s queue yet.'
  return 'Nothing published in the last 30 days.'
}

// ───────── The banner ─────────

function shortWhy(c: Card): string {
  if (c.sendError) return 'wasn’t sent'
  if (c.overdue) return 'never went out'
  if (c.missesRun) return 'would be missed'
  if (c.waitingSince) return 'approved, still not sent'
  const open = c.blockers.filter((b) => b.kind !== 'claude')
  if (!open.length) return 'needs a look'
  const first = open[0].text.replace(/\.$/, '')
  return open.length > 1 ? `${first}, +${open.length - 1} more` : first
}

function NeedsBanner({ cards, onGo }: { cards: Card[]; onGo: (s: Step) => void }) {
  const lines = cards.slice(0, 3)
  return (
    <section className="needs-banner">
      <span style={{ fontSize: 18, fontWeight: 500 }}>{cards.length} {cards.length === 1 ? 'thing needs' : 'things need'} you</span>
      <ul className="needs-lines">
        {lines.map((c) => (
          <li key={c.key}>
            <button onClick={() => onGo(c.step)}>
              <b>{c.accounts}</b> — {shortWhy(c)}
            </button>
          </li>
        ))}
        {cards.length > lines.length && <li className="small">and {cards.length - lines.length} more</li>}
      </ul>
      <button className="btn btn-blue" onClick={() => onGo(cards[0].step)}>Go through them</button>
    </section>
  )
}

// ───────── One card ─────────

interface CardProps {
  card: Card
  chById: Record<string, Channel>
  onDone: () => void
  onConfirm: (c: { title: string; line: string; ids: string[] } | null) => void
}

function PipeCard({ card, chById, onDone, onConfirm }: CardProps) {
  const [busy, setBusy] = useState(false)
  const now = new Date()
  const waiting = card.posts.filter((p) => p.status === 'draft' || p.status === 'change').map((p) => p.id)
  const blocker = card.blockers.find((b) => b.kind !== 'claude')
  const open = card.blockers.filter((b) => b.kind !== 'claude')
  const note = card.step === 'approve'
    ? (open.length ? `Not ready yet: ${open.map((b) => b.text).join(' ')}` : goesOutLine(card, now))
    : card.step === 'approved' ? approvedLine(card, now)
    : card.step === 'scheduled' ? `Goes out ${card.due ? dateTime(card.due) : 'on its date'} through ${card.toolLabel}.`
    : publishedLine(card, now)
  const tone = card.sendError || card.overdue || card.missesRun ? 'warn'
    : card.step === 'approve' && card.blockers.some((b) => b.kind !== 'claude') ? 'wait'
    : card.step === 'scheduled' ? 'info'
    : card.step === 'published' && card.metrics ? 'good' : 'plain'

  async function doApprove(at?: string) {
    setBusy(true)
    try {
      if (at) await setWhen(card.posts.map((p) => p.id), at)
      await approveMany(waiting)
      onConfirm({ title: card.title, line: approvedLine({ ...card, step: 'approved' }, new Date()), ids: waiting })
      onDone()
    } catch (e) { toast(errorText(e)); setBusy(false) }
  }
  async function itsOut() {
    setBusy(true)
    try { await markStoryPublished(card.posts.map((p) => p.id)); toast('Moved to Published'); onDone() } catch (e) { toast(errorText(e)); setBusy(false) }
  }
  async function move(iso: string) {
    setBusy(true)
    try { await setWhen(card.posts.map((p) => p.id), iso); toast(`Moved to ${dateTime(iso)}`); onDone() } catch (e) { toast(errorText(e)); setBusy(false) }
  }

  const claude = card.blockers.find((b) => b.kind === 'claude')

  return (
    <article className="pcard">
      <div className="pcard-top">
        <Thumb card={card} />
        <div className="stack" style={{ gap: 4, minWidth: 0 }}>
          <span className="small">{card.accounts}{card.due ? ` · ${dateTime(card.due)}` : ''}</span>
          <a className="pcard-title" href={`#/post/${card.lead.id}`}>{card.title}</a>
        </div>
      </div>

      {card.photos.length > 1 && (
        <div className="pcard-strip">
          {card.photos.filter((p) => p.public_url).slice(0, 4).map((p) => <img key={p.id} src={p.public_url!} alt={p.alt ?? ''} loading="lazy" />)}
        </div>
      )}

      <p className={`pcard-note ${tone}`}>{note}</p>
      {card.step === 'approve' && open.length > 0 && <p className="small">{goesOutLine(card, now, true)}</p>}
      {claude && <p className="pcard-note plain">{claude.text}</p>}

      {card.step === 'published' && card.metrics && <Stats m={card.metrics} />}
      {card.step === 'published' && card.metrics && card.byChannel.filter((b) => b.m).length > 1 && (
        <p className="small">{card.byChannel.filter((b) => b.m).map((b) => `${b.label} ${b.m!.views ?? '—'}`).join(' · ')}</p>
      )}

      {card.step === 'approve' && blocker?.kind === 'question' && blocker.questions && (
        <Answer questions={blocker.questions} postIds={blocker.postIds} onDone={onDone} />
      )}
      {card.step === 'approve' && (blocker?.kind === 'photo' || blocker?.kind === 'upload') && (
        <AddPhoto posts={card.posts.filter((p) => blocker.postIds.includes(p.id))} chById={chById} onDone={onDone} />
      )}

      <div className="pcard-acts">
        {card.step === 'approve' && card.ready && (
          <>
            {card.overdue && card.nextSlot ? (
              <button className="btn btn-blue" disabled={busy} onClick={() => doApprove(card.nextSlot!)}>
                <Icon name="check" size={16} stroke={2.2} />Approve for {dateTime(card.nextSlot)}
              </button>
            ) : (
              <button className="btn btn-blue" disabled={busy} onClick={() => doApprove()}>
                <Icon name="check" size={16} stroke={2.2} />Approve
              </button>
            )}
            <a className="btn btn-outline" href={`#/post/${card.lead.id}`}>Change</a>
          </>
        )}
        {card.step === 'approve' && !card.ready && blocker && blocker.kind !== 'question' && blocker.kind !== 'photo' && blocker.kind !== 'upload' && (
          <a className="btn btn-blue" href={`#/post/${card.lead.id}`}>{blocker.action}</a>
        )}

        {card.step === 'approved' && (card.overdue || card.missesRun) && card.nextSlot && (
          <button className="btn btn-blue" disabled={busy} onClick={() => move(card.nextSlot!)}>Send {dateTime(card.nextSlot)}</button>
        )}
        {card.step === 'approved' && <a className="btn btn-outline" href={`#/post/${card.lead.id}`}>Other time</a>}
        {card.step === 'approved' && !card.overdue && !card.missesRun && !card.posts.some((p) => p.external_id) && (
          <button className="btn btn-text" disabled={busy} onClick={async () => {
            setBusy(true)
            try { await unapprove(card.posts.map((p) => p.id)); toast('Back in To approve'); onDone() } catch (e) { toast(errorText(e)); setBusy(false) }
          }}>Undo</button>
        )}
        {card.step === 'approved' && card.tools.every((t) => t === 'browser' || t === 'manual') && (
          <ReadyToPost post={card.lead} channel={chById[card.lead.channel]} onDone={onDone} />
        )}
        {card.step === 'approved' && card.overdue && !card.tools.every((t) => t === 'browser' || t === 'manual') && (
          <button className="btn btn-text" disabled={busy} onClick={itsOut}>It went out anyway</button>
        )}

        {card.step === 'scheduled' && card.liveUrl && (
          <a className="btn btn-outline" href={card.liveUrl} target="_blank" rel="noreferrer">
            Open in {card.toolLabel}<Icon name="external" size={14} />
          </a>
        )}
        {card.step === 'scheduled' && card.due && new Date(card.due).getTime() < now.getTime() && (
          <button className="btn btn-blue" disabled={busy} onClick={itsOut}>
            <Icon name="check" size={16} stroke={2.2} />I saw it go out
          </button>
        )}
        {card.step === 'published' && card.liveUrl && (
          <a className="btn btn-outline" href={card.liveUrl} target="_blank" rel="noreferrer">
            See the post<Icon name="external" size={14} />
          </a>
        )}
      </div>
    </article>
  )
}

function publishedLine(c: Card, now: Date): string {
  if (c.metrics) return `Read ${dateTime(c.metrics.fetched_at)}.`
  const out = c.posts.map((p) => p.published_at ?? p.scheduled_at).filter(Boolean).sort().pop()
  if (out && now.getTime() - new Date(out).getTime() < 20 * 3600000) return 'Live. First results tomorrow morning.'
  return 'Live. No numbers from the tool yet.'
}

function Stats({ m }: { m: Totals }) {
  const cells: [string, number | null][] = [['Views', m.views], ['Likes', m.likes], ['Comments', m.comments], ['Shares', m.shares]]
  return (
    <div className="mstats">
      {cells.map(([label, n]) => (
        <div key={label} className="stack" style={{ gap: 2 }}>
          <span style={{ fontSize: 18, fontWeight: 500 }}>{n === null || n === undefined ? '—' : n.toLocaleString('en-GB')}</span>
          <span className="small">{label}</span>
        </div>
      ))}
    </div>
  )
}

function Thumb({ card }: { card: Card }) {
  const ph = card.photos.find((p) => p.public_url)
  if (ph) return <img className="pcard-thumb" src={ph.public_url!} alt="" loading="lazy" />
  const video = card.blockers.some((b) => b.kind === 'video')
  return (
    <div className="pcard-thumb text" aria-hidden="true">
      <Icon name={video ? 'camera' : 'image'} size={20} />
    </div>
  )
}

// ───────── Blocker actions (unchanged from v2) ─────────

function Answer({ questions, postIds, onDone }: { questions: Question[]; postIds: string[]; onDone: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  async function send(answer: string) {
    if (!answer.trim()) return
    setBusy(true)
    try {
      const asked = questions.map((q) => q.text).join('; ')
      for (const id of postIds) await sendNote(id, `Answer: ${answer.trim()}\nAsked: ${asked}`)
      toast('Sent to Claude'); onDone()
    } catch (e) { toast(errorText(e)); setBusy(false) }
  }
  const one = questions.length === 1 && questions[0].options.length > 0 ? questions[0] : null
  if (one) {
    return (
      <div className="stack" style={{ gap: 8 }}>
        <span className="need-q">{one.text.split(':')[0]}?</span>
        {one.options.map((o) => <button key={o} className="opt" disabled={busy} onClick={() => send(o)}>{o}</button>)}
        <span className="small">One tap answers. Claude fixes the text, then it comes back to you to approve.</span>
      </div>
    )
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <ul className="need-qs">{questions.map((q, i) => <li key={i}>{q.text}</li>)}</ul>
      <label className="field">
        <span className="small">Your answers, in any order</span>
        <textarea className="textarea" style={{ minHeight: 96 }} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="btn btn-blue btn-block" disabled={busy || !text.trim()} onClick={() => send(text)}>
        Send {questions.length > 1 ? `${questions.length} answers` : 'answer'}<Icon name="arrow" size={16} />
      </button>
    </div>
  )
}

function AddPhoto({ posts, chById, onDone }: { posts: Post[]; chById: Record<string, Channel>; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  async function onFile(files: FileList | null) {
    if (!files?.length) return
    setBusy(true)
    try {
      const added = []
      for (const f of Array.from(files)) added.push(await uploadPhoto(f))
      for (const p of posts) await setPostPhotos(p.id, added.map((x) => x.id))
      toast(added.length === 1 ? 'Photo added' : `${added.length} photos added`); onDone()
    } catch (e) { toast(errorText(e)) }
    setBusy(false)
  }
  const names = posts.map((p) => chById[p.channel]?.label ?? p.channel).join(', ')
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="small">Needs a photo: {names}. The same one goes on {posts.length > 1 ? 'all of them' : 'it'}.</span>
      <label className={`btn btn-outline btn-block${busy ? ' busy' : ''}`}>
        <Icon name="camera" size={18} />{busy ? 'Uploading…' : 'Add a photo'}
        <input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => onFile(e.target.files)} />
      </label>
      <a className="btn btn-text" style={{ alignSelf: 'center' }} href={`#/post/${posts[0].id}`}>Pick from Photos instead</a>
    </div>
  )
}

function ReadyToPost({ post, channel, onDone }: { post: Post; channel?: Channel; onDone: () => void }) {
  async function copy() {
    try { await navigator.clipboard.writeText(post.caption); toast('Text copied') } catch { toast('Couldn’t copy') }
  }
  async function done() {
    const url = window.prompt('Link to the live post (optional)') ?? null
    try { await markPublished(post.id, url || null); toast('Marked as posted'); onDone() } catch (e) { toast(errorText(e)) }
  }
  return (
    <>
      <button className="btn btn-outline" onClick={copy}><Icon name="copy" size={16} />Copy text</button>
      <button className="btn btn-blue" onClick={done}><Icon name="check" size={16} />I posted it</button>
      <span className="small" style={{ width: '100%' }}>Claude can’t post to {channel?.label ?? post.channel}, so this one is yours.</span>
    </>
  )
}

// ───────── Timeline and limits (unchanged from v2) ─────────

function TLThumb({ post, size = 44 }: { post: Post; size?: number }) {
  const ph = post.post_photos?.[0]?.photo
  if (ph?.public_url) return <img className="tthumb" style={{ width: size, height: size }} src={ph.public_url} alt="" loading="lazy" />
  return (
    <div className="tthumb text" style={{ width: size, height: size }} aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 6h12M4 10h12M4 14h7" /></svg>
    </div>
  )
}

function OpenIn({ post, chById }: { post: Post; chById: Record<string, Channel> }) {
  const tool = post.tool ?? chById[post.channel]?.tool
  if (!post.external_url || !tool) return null
  return <a className="link" href={post.external_url} target="_blank" rel="noreferrer">open in {TOOL_LABEL[tool]}</a>
}

function TimelineList({ days, chById }: { days: DayRow[]; chById: Record<string, Channel> }) {
  return (
    <div className="tl-list">
      {foldEmpty(days).map((e) => e.kind === 'gap' ? (
        <div key={e.from.key} className="tl-gap">
          {shortDay(e.from.date.toISOString())}{e.to.key !== e.from.key ? ` – ${shortDay(e.to.date.toISOString())}` : ''} · nothing planned
        </div>
      ) : (
        <div key={e.day.key} className="stack" style={{ gap: 6 }}>
          <div className="tl-day">{e.day.isToday ? 'Today · ' : ''}{shortDay(e.day.date.toISOString())}</div>
          {rowsFor(e.day).map((r) => r.kind === 'run' ? (
            <div key={`r${r.time}`} className="tl-run"><span className="tl-time">{r.time}</span><span>{r.text}</span></div>
          ) : (
            <div key={r.post.id} className="tl-row">
              <span className="tl-time">{time(r.post.scheduled_at!)}</span>
              <TLThumb post={r.post} />
              <span className="stack" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                <span className="small">{chById[r.post.channel]?.label ?? r.post.channel}{(r.post.post_photos?.length ?? 0) > 1 ? ` · ${r.post.post_photos!.length} photos` : ''} <OpenIn post={r.post} chById={chById} /></span>
                <a className="ell stretch" style={{ fontSize: 15 }} href={`#/post/${r.post.id}`}>{firstLine(r.post.caption, 70)}</a>
              </span>
              <StatusPill status={r.post.status} />
            </div>
          ))}
          {e.day.isToday && !e.day.posts.length && !e.day.runs.length && <div className="tl-gap">Nothing goes out today</div>}
        </div>
      ))}
    </div>
  )
}

type Row = { kind: 'run'; time: string; text: string } | { kind: 'post'; time: string; post: Post }
function rowsFor(day: DayRow): Row[] {
  const rows: Row[] = [
    ...day.posts.map((post) => ({ kind: 'post' as const, time: time(post.scheduled_at!), post })),
    ...day.runs.map((r) => ({ kind: 'run' as const, ...r })),
  ]
  return rows.sort((a, b) => a.time.localeCompare(b.time))
}

function TimelineGrid({ days, chById }: { days: DayRow[]; chById: Record<string, Channel> }) {
  return (
    <div className="tl-grid">
      {days.map((d) => (
        <div key={d.key} className={`tl-cell${d.isToday ? ' today' : ''}`}>
          <div className="tl-day">{d.isToday ? 'Today · ' : ''}{shortDay(d.date.toISOString())}</div>
          {rowsFor(d).map((r) => r.kind === 'run' ? (
            <div key={`r${r.time}`} className="tl-run"><span><b>{r.time}</b> {r.text}</span></div>
          ) : (
            <a key={r.post.id} className="tl-chip" href={`#/post/${r.post.id}`}>
              <CellImage post={r.post} />
              <span className="small" style={{ color: '#000' }}><b style={{ fontWeight: 500 }}>{r.time}</b> · {chById[r.post.channel]?.label ?? r.post.channel}</span>
              <StatusPill status={r.post.status} />
            </a>
          ))}
          {!d.posts.length && !d.runs.length && <span className="small" style={{ color: 'var(--grey-600)' }}>Nothing planned</span>}
        </div>
      ))}
    </div>
  )
}

function CellImage({ post }: { post: Post }) {
  const phs = (post.post_photos ?? []).map((p) => p.photo).filter((p) => p.public_url)
  if (phs.length > 1) return <div className="cell-imgs">{phs.slice(0, 3).map((p) => <img key={p.id} src={p.public_url!} alt="" loading="lazy" />)}</div>
  if (phs.length === 1) return <img className="cell-img" src={phs[0].public_url!} alt="" loading="lazy" />
  return <div className="cell-img text">{firstLine(post.caption, 80)}</div>
}

function LimitCard({ l }: { l: Limit }) {
  const cells: string[] = []
  if (l.kind === 'queue') {
    for (let i = 0; i < l.limit; i++) cells.push(i < l.scheduled ? 'sch' : 'left')
  } else {
    for (let i = 0; i < l.limit; i++) {
      if (i < l.sent) cells.push('sent')
      else if (i < l.sent + l.scheduled) cells.push('sch')
      else if (i < l.sent + l.scheduled + l.waiting) cells.push('wait')
      else cells.push('left')
    }
  }
  return (
    <div className="limit">
      <span className="small">{l.channels} · {TOOL_LABEL[l.tool]} · {l.kind === 'queue' ? 'a queue, not a month' : `${l.limit} a month`}</span>
      <span className="limit-big">{l.kind === 'queue' ? `${l.left} of ${l.limit} spots free` : `${l.left} left this month`}</span>
      <div className="cells" style={{ gridTemplateColumns: `repeat(${l.limit}, minmax(0, 1fr))` }} aria-hidden="true">
        {cells.map((c, i) => <span key={i} className={`cell ${c}`} />)}
      </div>
      <span style={{ fontSize: 15, lineHeight: 1.45 }}>
        {l.kind === 'queue' ? `${l.scheduled} waiting in the queue now` : `${l.sent} sent · ${l.scheduled} scheduled · ${l.left} left`}
      </span>
      {l.kind === 'month' && l.waiting > 0 && <span className="small">{l.waiting} more dated this month, not in the tool yet.</span>}
      {l.kind === 'month' && l.nextMonth > 0 && <span className="small">{monthName(madridMonthStart(1))}: {l.nextMonth} already scheduled.</span>}
      {l.note && <span className="small">{l.note}</span>}
    </div>
  )
}

function Legend() {
  return (
    <div className="legend">
      <span><span className="cell sent" />Sent</span>
      <span><span className="cell sch" />Scheduled</span>
      <span><span className="cell wait" />Not in the tool yet</span>
      <span><span className="cell left" />Left</span>
    </div>
  )
}
