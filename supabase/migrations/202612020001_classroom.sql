begin;

create schema if not exists quiz_private;
revoke all on schema quiz_private from public, anon, authenticated;
create table quiz_private.teachers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table quiz_private.teachers enable row level security;
revoke all on quiz_private.teachers from public, anon, authenticated;

create function public.quiz_is_teacher() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'is_anonymous', 'false') = 'false'
    and exists (select 1 from quiz_private.teachers where user_id = auth.uid());
$$;

create table public.quiz_runs (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  username text not null check (length(btrim(username)) between 1 and 64 and username = btrim(username)),
  question integer not null check (question between 1 and 50),
  visibility text not null check (visibility in ('visible','hidden')),
  hidden_count integer not null default 0 check (hidden_count >= 0),
  finished boolean not null default false,
  reported_at timestamptz not null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  check (not finished or question = 50)
);
create index quiz_runs_owner on public.quiz_runs(owner_id);
create index quiz_runs_created on public.quiz_runs(created_at desc, id);

create table public.quiz_visibility_events (
  id uuid primary key,
  run_id uuid not null references public.quiz_runs(id) on delete cascade,
  question integer not null check (question between 1 and 50),
  visibility text not null check (visibility in ('visible','hidden')),
  occurred_at timestamptz not null
);
create index quiz_events_timeline on public.quiz_visibility_events(run_id, occurred_at, id);

alter table public.quiz_runs enable row level security;
alter table public.quiz_visibility_events enable row level security;
revoke all on public.quiz_runs, public.quiz_visibility_events from public, anon, authenticated;
grant select on public.quiz_runs, public.quiz_visibility_events to authenticated;
create policy teacher_reads_runs on public.quiz_runs for select to authenticated using ((select public.quiz_is_teacher()));
create policy teacher_reads_events on public.quiz_visibility_events for select to authenticated using ((select public.quiz_is_teacher()));

-- All writes go through these two narrow operations. The caller cannot supply an owner or role.
create function public.quiz_start(p_run uuid, p_name text, p_question integer, p_visibility text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or (auth.jwt()->>'is_anonymous') is distinct from 'true' then
    raise insufficient_privilege;
  end if;
  insert into public.quiz_runs(id, owner_id, username, question, visibility, reported_at)
    values (p_run, auth.uid(), btrim(p_name), p_question, p_visibility, '-infinity')
    on conflict (id) do nothing;
  if not exists (select from public.quiz_runs where id=p_run and owner_id=auth.uid() and username=btrim(p_name)) then
    raise insufficient_privilege;
  end if;
end;
$$;

create function public.quiz_report(p_run uuid, p_id uuid, p_kind text, p_question integer,
                                   p_visibility text, p_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.quiz_runs%rowtype;
  added integer := 0;
begin
  select * into r from public.quiz_runs where id=p_run and owner_id=auth.uid() for update;
  if not found or (auth.jwt()->>'is_anonymous') is distinct from 'true' then
    raise insufficient_privilege;
  end if;
  if p_kind is null or p_kind not in ('snapshot','transition','finish') or p_question is null
     or p_question not between 1 and 50 or p_visibility is null or p_visibility not in ('visible','hidden')
     or p_id is null or p_at is null or not isfinite(p_at) or (p_kind='finish' and p_question<>50) then
    raise exception 'Invalid report' using errcode='22023';
  end if;
  if r.finished then return; end if;
  if p_kind='transition' then
    insert into public.quiz_visibility_events(id,run_id,question,visibility,occurred_at)
      values (p_id,p_run,p_question,p_visibility,p_at) on conflict (id) do nothing;
    if not found then return; end if;
    if p_visibility='hidden' then added := 1; end if;
  end if;
  update public.quiz_runs set
    question=greatest(question,p_question), hidden_count=hidden_count+added,
    visibility=case when p_at>=reported_at then p_visibility else visibility end,
    reported_at=greatest(reported_at,p_at), updated_at=clock_timestamp(), finished=(p_kind='finish')
    where id=p_run;
end;
$$;

revoke all on function public.quiz_is_teacher(), public.quiz_start(uuid,text,integer,text),
  public.quiz_report(uuid,uuid,text,integer,text,timestamptz) from public, anon, authenticated;
grant execute on function public.quiz_is_teacher(), public.quiz_start(uuid,text,integer,text),
  public.quiz_report(uuid,uuid,text,integer,text,timestamptz) to authenticated;
commit;
