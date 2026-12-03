# How posts go out

Every account is a row in `channels`. Its `tool` says how an approved post leaves the HQ.
Adding Irina's Instagram, a second Metricool or a new page means changing one row, not the app.

| tool | What happens to an `approved` post | Who presses Publish |
| --- | --- | --- |
| `typefully` / `buffer` / `metricool` | The publishing run schedules it through the tool; writes back `scheduled` + `external_url` | The tool, at the scheduled time |
| `browser` | Goes into the **Ready to post** queue (`ready_to_post` view). When Arcadie or Irina is at the computer and says "post it", Claude opens `post_url` in their browser, pastes the caption, uploads the photos and stops on the Publish button | The person (or Claude, if they say "you press it" for that post) |
| `manual` | Same queue; the HQ shows the caption with a Copy button and the photos to save | The person, in the app |

## Today's channels

| Channel | Tool now | Next step to automate |
| --- | --- | --- |
| BF IG + FB, BF TikTok | Metricool | — |
| BF LinkedIn page | Buffer | — |
| Arcadie LinkedIn | Typefully (372499) | — |
| Arcadie IG (@arkyk) | manual | Check whether Buffer can still post to it (Creator account), else `browser` |
| Arcadie FB | manual | `browser` once Arcadie says posting through his browser is OK |
| Irina LinkedIn / IG / FB | manual | Irina connects her own Metricool (or Buffer/Typefully) and shares access → set `tool`, `tool_ref`, `connected = true` |

## Browser posting: the rules
- Only for channels set to `browser`, and only while the person is there. The publishing run never posts through a browser on its own: it sends "2 posts ready to post in your browser" instead.
- Claude fills the post and stops at Publish. It presses Publish only when the person says so for that post.
- Never typing passwords or one-time codes: the browser must already be signed in.
- After posting, the post's `external_url` is saved and its status becomes `published`.

## The four steps the HQ shows (v3, 3 Dec 2026)

Home is a pipeline, not a list. A story (every copy sharing a `pair_id`) is one card, and it sits in
the step of its **least advanced** copy, so nothing is approved twice.

| Step | A post is here when | What the card says |
| --- | --- | --- |
| **To approve** | `draft` or `change` | Either "Goes out <when> through <tool>, once you approve", or what is still missing |
| **Approved** | `approved` | Where it is going and when Claude's next run sends it. Normally a few minutes; `approved_at` older than an hour is flagged |
| **Scheduled** | `scheduled` (the tool accepted it, `external_id` set) | "Goes out <when> through <tool>" and a link into the tool |
| **Published** | `published` (confirmed live) | Views, likes, comments and shares from `post_metrics` |

**No Approve button until the post can really go out.** The card lists what is missing instead:
an open question from a change note (`Open: …`), a photo for a visual channel, a photo record with no
`public_url`, `VIDEO:` or `CAROUSEL:` in the change note, or a `[? …]` gap left in the caption.

**A time that has passed is settled on the spot.** The button becomes "Approve for <next free slot>",
which sets the new time and approves in one tap. The slot offered is the next day the channel already
posts on, at the same time of day, with nothing else on it.

**Approved but missed.** If the post's time falls before Claude's next publishing run, the card says so
and offers the next free slot instead of letting it go out late or not at all.

## Results

`post_metrics` holds one row per reading of a post (`views`, `likes`, `comments`, `shares`, `saves`,
`clicks`, `followers`, plus the tool's raw answer). The HQ reads `post_metrics_latest`, the newest row
per post, and sums the copies of a story. A number the tool does not give stays `null` and the card
shows a dash, never a zero. Read a post the morning after it goes out and again after seven days.

## Adding a channel later
```sql
update channels set tool = 'metricool', tool_ref = '<brand id>', connected = true
where id = 'irina_ig';
```
New networks or accounts: `insert into channels (id, owner, network, label, tool, ...)`.
