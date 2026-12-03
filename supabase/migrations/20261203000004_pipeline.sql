-- Pipeline v3 (3 Dec 2026): the HQ shows every post as To approve → Approved → Scheduled → Published,
-- and keeps the results of a published post.
--
-- Three things were missing:
--   1. Nothing recorded WHEN a post was approved, so "approved but never sent" was invisible.
--   2. Nothing recorded when a post actually went live, or that a send had failed.
--   3. There was nowhere to put views / likes / comments / shares.

-- ───────────── Posts: the moments that matter ─────────────
alter table public.posts add column if not exists approved_at  timestamptz;
alter table public.posts add column if not exists published_at timestamptz;
-- Why the last send failed, in plain words for the HQ ("Buffer's queue is full (10 of 10)").
-- Set by Claude's publishing run; cleared as soon as a send works.
alter table public.posts add column if not exists send_error   text;

-- Stamp the two moments automatically, so the HQ can say "approved 6 days ago, still not sent".
create or replace function public.posts_stamp_steps()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'approved' and (old.status is null or old.status <> 'approved') then
    new.approved_at := coalesce(new.approved_at, now());
  end if;
  if new.status in ('draft', 'change') then
    new.approved_at := null;                      -- back to review: it is not approved any more
  end if;
  if new.status = 'published' and (old.status is null or old.status <> 'published') then
    new.published_at := coalesce(new.published_at, now());
  end if;
  if new.status in ('scheduled', 'published') then
    new.send_error := null;                       -- it went somewhere, so the last error is stale
  end if;
  return new;
end;
$$;

drop trigger if exists posts_stamp_steps on public.posts;
create trigger posts_stamp_steps before insert or update on public.posts
  for each row execute function public.posts_stamp_steps();

-- Backfill from the history the triggers have been writing since 25 November.
update public.posts p set approved_at = h.at
  from (select id, max((e ->> 'at')::timestamptz) as at from public.posts,
               lateral jsonb_array_elements(history) e
        where e ->> 'event' = 'status' and e ->> 'to' = 'approved' group by id) h
  where h.id = p.id and p.status = 'approved' and p.approved_at is null;

update public.posts p set published_at = h.at
  from (select id, max((e ->> 'at')::timestamptz) as at from public.posts,
               lateral jsonb_array_elements(history) e
        where e ->> 'event' = 'status' and e ->> 'to' = 'published' group by id) h
  where h.id = p.id and p.status = 'published' and p.published_at is null;

-- ───────────── Results of a published post ─────────────
-- One row per reading, so a post can be read the morning after and again after a week
-- and the HQ can show both the early and the settled numbers.
create table if not exists public.post_metrics (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts (id) on delete cascade,
  fetched_at timestamptz not null default now(),
  source text not null check (source in ('buffer', 'metricool', 'typefully', 'manual')),
  views int, likes int, comments int, shares int, saves int, clicks int, followers int,
  raw jsonb,                                     -- what the tool actually returned
  created_at timestamptz not null default now(),
  constraint post_metrics_once unique (post_id, fetched_at)
);
create index if not exists post_metrics_post_idx on public.post_metrics (post_id, fetched_at desc);

comment on table public.post_metrics is
  'Results per post, one row per reading. A number the tool does not give stays null: the HQ shows a dash, never a zero.';

-- Newest reading per post: what the Published column shows.
create or replace view public.post_metrics_latest with (security_invoker = true) as
  select distinct on (post_id) * from public.post_metrics order by post_id, fetched_at desc;

alter table public.post_metrics enable row level security;
drop policy if exists "team all" on public.post_metrics;
create policy "team all" on public.post_metrics for all to authenticated
  using ((select private.is_allowed())) with check ((select private.is_allowed()));
