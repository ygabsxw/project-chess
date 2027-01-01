-- Execute no banco de um projeto Supabase antes de habilitar CHESS_STORAGE=supabase.
begin;

create table public.chess_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection text collate "C" not null check (collection in (
    'games', 'profiles', 'accounts', 'runs', 'attempts', 'lines', 'sessions',
    'threads', 'goals', 'studies', 'syncs', 'exercises', 'repertoires', 'positions'
  )),
  id text collate "C" not null check (id ~ '^[a-zA-Z0-9_.:-]{1,200}$'),
  data jsonb not null check (octet_length(data::text) <= 1048576),
  updated_at timestamptz not null default now(),
  primary key (user_id, collection, id)
);

alter table public.chess_records enable row level security;
revoke all on public.chess_records from public, anon, authenticated;
grant select on public.chess_records to authenticated;
grant select, insert, update, delete on public.chess_records to service_role;

create policy chess_records_owner on public.chess_records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create function public.chess_write_records(p_owner uuid, p_upserts jsonb, p_deletes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $function$
declare owner_id uuid := p_owner;
begin
  if owner_id is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  if p_upserts is null or p_deletes is null
    or jsonb_typeof(p_upserts) <> 'array' or jsonb_typeof(p_deletes) <> 'array'
  then
    raise exception 'invalid record batch' using errcode = '22023';
  end if;
  if jsonb_array_length(p_upserts) + jsonb_array_length(p_deletes) > 100
    or octet_length(p_upserts::text) + octet_length(p_deletes::text) > 3145728
  then
    raise exception 'record batch too large' using errcode = '22023';
  end if;

  insert into public.chess_records(user_id, collection, id, data)
    select owner_id, entry->>'collection', entry->>'id', entry->'data'
    from jsonb_array_elements(p_upserts) as entries(entry)
  on conflict (user_id, collection, id) do update
    set data = excluded.data, updated_at = now();

  delete from public.chess_records as records
  using jsonb_to_recordset(p_deletes) as entry(collection text, id text)
  where records.user_id = owner_id and records.collection = entry.collection and records.id = entry.id;
end;
$function$;

create function public.chess_list_records(
  p_collection text default null, p_id text default null,
  p_limit integer default 100, p_offset integer default 0
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $function$
  with limits as (
    select least(greatest(p_limit, 1), 100) as page_limit, least(greatest(p_offset, 0), 1000000) as page_offset
  ), candidates as materialized (
    select collection, id, data, updated_at
    from public.chess_records
    where user_id = (select auth.uid())
      and (p_collection is null or collection = p_collection)
      and (p_id is null or id = p_id)
    order by collection, id
    limit (select page_limit + 1 from limits) offset (select page_offset from limits)
  ), sized as (
    select *,
      row_number() over (order by collection, id) as position,
      sum(octet_length(data::text) + 512) over (order by collection, id) as bytes
    from candidates
  ), page as (
    select coalesce(jsonb_agg(
      jsonb_build_object('collection', collection, 'id', id, 'data', data, 'updatedAt', updated_at)
      order by collection, id
    ), '[]'::jsonb) as records, count(*) as size
    from sized
    where position <= (select page_limit from limits) and bytes <= 4194304
  )
  select jsonb_build_object(
    'records', records,
    'nextOffset', case when size < (select count(*) from candidates) then size + page_offset else null end
  )
  from page cross join limits;
$function$;

revoke all on function public.chess_list_records(text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.chess_write_records(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.chess_list_records(text, text, integer, integer) to authenticated;
grant execute on function public.chess_write_records(uuid, jsonb, jsonb) to service_role;

commit;
