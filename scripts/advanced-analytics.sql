begin;
alter table dmis.page_events drop constraint page_events_event_check;
alter table dmis.page_events add constraint page_events_event_check check
(event in ('session_start','page_open','section_seen','section_time','click','filter','chat','metric'));
create unique index if not exists page_events_event_id_idx
on dmis.page_events (user_id, (detail->>'event_id')) where detail ? 'event_id';
CREATE OR REPLACE FUNCTION public.dmis_track(events jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid := auth.uid(); n integer;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_typeof(events) <> 'array' then return 0; end if;
  insert into dmis.page_events (user_id, session_id, visit_id, at, event, page_no, page_id, band, target, ms, detail, device, lang)
  select uid, e.session_id, e.visit_id,
         case when e.at between now() - interval '1 day' and now() + interval '5 minutes' then e.at else now() end,
         e.event, dmis.page_no(e.page_id),
         case when dmis.page_no(e.page_id) is not null then e.page_id end,
         case when e.band between 1 and 3 and dmis.page_no(e.page_id) is not null then e.band::smallint end,
         left(e.target, 200),
         case when e.ms is null then null else least(greatest(e.ms, 0), 600000) end,
         case when e.detail is not null and pg_column_size(e.detail) <= 2000 then e.detail end,
         case when e.device in ('desktop','tablet','phone') then e.device end,
         case when e.lang in ('en','nl') then e.lang end
  from (select * from jsonb_to_recordset(events) as x(session_id uuid, visit_id uuid, at timestamptz, event text, page_id text,
          band int, target text, ms int, detail jsonb, device text, lang text) limit 300) e
  where e.session_id is not null
    and e.event in ('session_start','page_open','section_seen','section_time','click','filter','chat','metric')
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $function$;

create table if not exists dmis.analytics_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table dmis.analytics_admins enable row level security;
revoke all on dmis.analytics_admins from public, anon, authenticated;
insert into dmis.analytics_admins(user_id)
select a.id from auth.users a join dmis.users u on lower(a.email)=lower(u.email)
where u.is_admin and u.active on conflict do nothing;
create or replace function public.dmis_is_admin() returns boolean language sql stable security definer set search_path=''
as $$ select exists (
 select 1 from dmis.analytics_admins x join auth.users a on a.id=x.user_id
 join dmis.users u on lower(u.email)=lower(a.email)
 where x.user_id=auth.uid() and u.is_admin and u.active
) $$;
revoke all on function public.dmis_is_admin() from public,anon;
grant execute on function public.dmis_is_admin() to authenticated, service_role;
create or replace function public.dmis_usage_events(p_from timestamptz,p_to timestamptz,p_user uuid default null,p_after bigint default 0)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
begin
 if not public.dmis_is_admin() then raise exception 'admin only' using errcode='42501'; end if;
 if p_to<=p_from or p_to-p_from>interval '190 days' then
   raise exception 'Choose a period of at most 190 days'; end if;
 return (select coalesce(jsonb_agg(to_jsonb(e) order by e.id),'[]'::jsonb) from (
 select id,user_id,session_id,visit_id,at,event,page_id,target,ms,detail,device
 from dmis.page_events where at>=p_from and at<p_to and id>p_after
 and (p_user is null or user_id=p_user) order by id limit 1000
 ) e);
end $$;
revoke all on function public.dmis_usage_events(timestamptz,timestamptz,uuid,bigint) from public,anon;
grant execute on function public.dmis_usage_events(timestamptz,timestamptz,uuid,bigint) to authenticated,service_role;
commit;