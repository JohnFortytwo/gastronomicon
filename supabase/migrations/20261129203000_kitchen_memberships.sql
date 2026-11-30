-- Kitchens are many-to-many. A link only opens a request.
-- One admin approves it. Sharing a recipe with "kitchen" reaches every
-- kitchen the author currently belongs to, unless kitchen_recipe_shares
-- later names a subset. The AI monthly cap is per user.
-- This replaces the instant-join behavior of 20261129190000_kitchen_sharing.sql.
-- Do not rename kitchen_ columns.

alter table public.kitchen_profiles
  add column if not exists name_sharing_consent_at timestamptz;

alter table public.kitchen_households
  add column if not exists description text;

alter table public.kitchen_households
  add column if not exists invite_code text;

alter table public.kitchen_households
  add column if not exists created_by uuid references auth.users (id) on delete set null;

alter table public.kitchen_households
  add column if not exists listed boolean not null default false;

update public.kitchen_households
set invite_code = id::text
where invite_code is null;

alter table public.kitchen_households
  alter column invite_code set not null;

create unique index if not exists kitchen_households_invite_code_idx
  on public.kitchen_households (invite_code);

alter table public.kitchen_recipes
  add column if not exists visibility text;

update public.kitchen_recipes
set visibility = case when is_public then 'public' else 'kitchen' end
where visibility is null;

alter table public.kitchen_recipes
  alter column visibility set default 'private';

alter table public.kitchen_recipes
  alter column visibility set not null;

alter table public.kitchen_recipes
  drop constraint if exists kitchen_recipes_visibility_check;

alter table public.kitchen_recipes
  add constraint kitchen_recipes_visibility_check
  check (visibility in ('private', 'kitchen', 'public'));

alter table public.kitchen_recipes
  alter column household_id drop not null;

alter table public.kitchen_recipes
  drop constraint if exists kitchen_recipes_household_id_fkey;

alter table public.kitchen_recipes
  add constraint kitchen_recipes_household_id_fkey
  foreign key (household_id) references public.kitchen_households (id) on delete set null;

alter table public.kitchen_ai_usage_logs
  alter column household_id drop not null;

alter table public.kitchen_ai_usage_logs
  drop constraint if exists kitchen_ai_usage_logs_household_id_fkey;

alter table public.kitchen_ai_usage_logs
  add constraint kitchen_ai_usage_logs_household_id_fkey
  foreign key (household_id) references public.kitchen_households (id) on delete set null;

create index if not exists kitchen_recipes_visibility_idx
  on public.kitchen_recipes (visibility);

create index if not exists kitchen_ai_usage_logs_user_month_idx
  on public.kitchen_ai_usage_logs (user_id, created_at);

create table if not exists public.kitchen_memberships (
  household_id uuid not null references public.kitchen_households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('admin', 'member')),
  status text not null check (status in ('active', 'removed')),
  joined_at timestamptz not null default now(),
  name_sharing_consent_at timestamptz,
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  primary key (household_id, user_id)
);

create unique index if not exists kitchen_memberships_one_admin
  on public.kitchen_memberships (household_id)
  where role = 'admin' and status = 'active';

create index if not exists kitchen_memberships_user_active_idx
  on public.kitchen_memberships (user_id)
  where status = 'active';

create table if not exists public.kitchen_join_requests (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.kitchen_households (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  name_sharing_consent_at timestamptz not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references auth.users (id) on delete set null
);

create unique index if not exists kitchen_join_requests_one_open
  on public.kitchen_join_requests (household_id, user_id)
  where status = 'pending';

create table if not exists public.kitchen_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('join_requested', 'join_approved', 'join_rejected', 'removed')),
  household_id uuid not null references public.kitchen_households (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  read_at timestamptz,
  email_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists kitchen_notifications_unread_idx
  on public.kitchen_notifications (user_id, created_at desc)
  where read_at is null;

create table if not exists public.kitchen_recipe_shares (
  recipe_id uuid not null references public.kitchen_recipes (id) on delete cascade,
  household_id uuid not null references public.kitchen_households (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (recipe_id, household_id)
);

insert into public.kitchen_memberships (
  household_id,
  user_id,
  role,
  status,
  joined_at,
  name_sharing_consent_at
)
select
  profile.household_id,
  profile.id,
  case when profile.id = first_admin.admin_id then 'admin' else 'member' end,
  'active',
  profile.created_at,
  profile.name_sharing_consent_at
from public.kitchen_profiles profile
join (
  select distinct on (household_id) household_id, id as admin_id
  from public.kitchen_profiles
  where household_id is not null
  order by household_id, created_at asc, id asc
) first_admin on first_admin.household_id = profile.household_id
where profile.household_id is not null
on conflict (household_id, user_id) do nothing;

create or replace function public.kitchen_sync_recipe_visibility()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visibility is null then
    new.visibility := case when coalesce(new.is_public, false) then 'public' else 'private' end;
  end if;
  if new.visibility not in ('private', 'kitchen', 'public') then
    raise exception 'Neplatné sdílení receptu.';
  end if;
  new.is_public := new.visibility = 'public';
  if tg_op = 'UPDATE' and new.visibility is distinct from 'kitchen' then
    delete from public.kitchen_recipe_shares where recipe_id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists kitchen_recipes_visibility_sync on public.kitchen_recipes;
create trigger kitchen_recipes_visibility_sync
  before insert or update on public.kitchen_recipes
  for each row
  execute function public.kitchen_sync_recipe_visibility();

create or replace function public.kitchen_guard_name_consent()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.name_sharing_consent_at is not null then
      new.name_sharing_consent_at := now();
    end if;
  elsif new.name_sharing_consent_at is null then
    new.name_sharing_consent_at := old.name_sharing_consent_at;
  elsif new.name_sharing_consent_at is distinct from old.name_sharing_consent_at then
    new.name_sharing_consent_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists kitchen_profiles_name_consent_guard on public.kitchen_profiles;
create trigger kitchen_profiles_name_consent_guard
  before insert or update on public.kitchen_profiles
  for each row
  execute function public.kitchen_guard_name_consent();

create or replace function public.kitchen_public_name(target_user uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    nullif(trim((select nickname from public.profiles where id = target_user)), ''),
    nullif(trim((select display_name from public.kitchen_profiles where id = target_user)), ''),
    'Beze jména'
  );
$$;

create or replace function public.kitchen_can_read_recipe(target_recipe uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  recipe_author uuid;
  recipe_visibility text;
begin
  select created_by, visibility
    into recipe_author, recipe_visibility
  from public.kitchen_recipes
  where id = target_recipe;

  if recipe_author is null and recipe_visibility is null then
    return false;
  end if;
  if recipe_author = auth.uid() or recipe_visibility = 'public' then
    return true;
  end if;
  if recipe_visibility is distinct from 'kitchen' or recipe_author is null or auth.uid() is null then
    return false;
  end if;

  return exists (
    select 1
    from public.kitchen_memberships mine
    join public.kitchen_memberships author
      on author.household_id = mine.household_id
     and author.user_id = recipe_author
     and author.status = 'active'
    where mine.user_id = auth.uid()
      and mine.status = 'active'
      and (
        not exists (
          select 1 from public.kitchen_recipe_shares share_row
          where share_row.recipe_id = target_recipe
        )
        or exists (
          select 1 from public.kitchen_recipe_shares share_row
          where share_row.recipe_id = target_recipe
            and share_row.household_id = mine.household_id
        )
      )
  );
end;
$$;

create or replace function public.kitchen_require_user()
returns void
language plpgsql
stable
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Nejste přihlášeni.';
  end if;
end;
$$;

create or replace function public.kitchen_remember_consent()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.kitchen_profiles (id, name_sharing_consent_at)
  values (auth.uid(), now())
  on conflict (id) do update
    set name_sharing_consent_at = now();
end;
$$;

create or replace function public.kitchen_notify(
  target_user uuid,
  target_kind text,
  target_household uuid,
  target_actor uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.kitchen_notifications (user_id, kind, household_id, actor_id)
  values (target_user, target_kind, target_household, target_actor);
end;
$$;

create or replace function public.kitchen_actor_name(target_household uuid, target_actor uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if target_actor is null then
    return null;
  end if;
  if exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = target_household
      and membership.user_id = target_actor
      and membership.name_sharing_consent_at is not null
  ) or exists (
    select 1 from public.kitchen_join_requests request
    where request.household_id = target_household
      and request.user_id = target_actor
      and request.name_sharing_consent_at is not null
  ) then
    return public.kitchen_public_name(target_actor);
  end if;
  return null;
end;
$$;

create or replace function public.kitchen_end_membership(
  target_household uuid,
  target_user uuid,
  notify_user boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  current_role text;
begin
  select role into current_role
  from public.kitchen_memberships
  where household_id = target_household
    and user_id = target_user
    and status = 'active';

  if current_role is null then
    raise exception 'Tento člověk v kuchyni není.';
  end if;
  if current_role = 'admin' then
    raise exception 'Nejdřív předejte správu jinému členovi.';
  end if;

  update public.kitchen_memberships
  set status = 'removed',
      removed_at = now(),
      removed_by = auth.uid()
  where household_id = target_household
    and user_id = target_user
    and status = 'active';

  delete from public.kitchen_recipe_shares share_row
  using public.kitchen_recipes recipe
  where share_row.recipe_id = recipe.id
    and share_row.household_id = target_household
    and recipe.created_by = target_user;

  if notify_user then
    perform public.kitchen_notify(target_user, 'removed', target_household, auth.uid());
  end if;
end;
$$;

create or replace function public.kitchen_enforce_recipe_photo_limit()
returns trigger
language plpgsql
set search_path = public, storage
as $$
declare
  owner_folder text;
  file_name text;
  recipe_uuid uuid;
  existing_count int;
begin
  if new.bucket_id is distinct from 'kitchen-recipe-photos' then
    return new;
  end if;

  owner_folder := split_part(new.name, '/', 1);
  file_name := split_part(new.name, '/', 2);

  if owner_folder is distinct from auth.uid()::text
     or split_part(new.name, '/', 3) <> ''
     or file_name !~* '^[0-9a-f-]{36}\.jpg$'
  then
    raise exception 'kitchen_photo_path';
  end if;

  begin
    recipe_uuid := replace(file_name, '.jpg', '')::uuid;
  exception
    when others then
      raise exception 'kitchen_photo_path';
  end;

  if not exists (
    select 1
    from public.kitchen_recipes recipe
    where recipe.id = recipe_uuid
      and recipe.created_by = auth.uid()
  ) then
    raise exception 'kitchen_photo_recipe';
  end if;

  select count(*)::int
    into existing_count
  from storage.objects
  where bucket_id = 'kitchen-recipe-photos'
    and split_part(name, '/', 1) = owner_folder
    and name is distinct from new.name;

  if existing_count >= 40 then
    raise exception 'kitchen_photo_limit';
  end if;

  return new;
end;
$$;

drop function if exists public.kitchen_create_household(text, text);
drop function if exists public.kitchen_create_household(text, text, boolean);
drop function if exists public.kitchen_join_household(uuid, text);
drop function if exists public.kitchen_join_household(uuid, text, boolean);
drop function if exists public.kitchen_record_name_consent();
drop function if exists public.kitchen_list_members();

create or replace function public.kitchen_create_household(
  household_name text,
  household_description text,
  name_sharing_consent boolean
)
-- created_name, not household_name: Postgres rejects an output column
-- that reuses an input argument name, and the client sends household_name.
returns table (household_id uuid, created_name text, invite_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  created_id uuid;
  created_code text;
  clean_name text;
  clean_description text;
begin
  perform public.kitchen_require_user();
  if name_sharing_consent is distinct from true then
    raise exception 'Nejdřív potvrďte, že ostatní v kuchyni uvidí vaše jméno.';
  end if;
  clean_name := trim(coalesce(household_name, ''));
  if length(clean_name) = 0 then
    raise exception 'Název kuchyně je povinný.';
  end if;
  if length(clean_name) > 80 then
    raise exception 'Název kuchyně je moc dlouhý.';
  end if;
  clean_description := nullif(trim(coalesce(household_description, '')), '');
  if clean_description is not null and length(clean_description) > 500 then
    raise exception 'Popis kuchyně je moc dlouhý.';
  end if;

  created_code := gen_random_uuid()::text;
  insert into public.kitchen_households (name, description, invite_code, created_by, listed)
  values (clean_name, clean_description, created_code, auth.uid(), false)
  returning id into created_id;

  perform public.kitchen_remember_consent();

  insert into public.kitchen_memberships (
    household_id, user_id, role, status, joined_at, name_sharing_consent_at
  )
  values (created_id, auth.uid(), 'admin', 'active', now(), now());

  return query select created_id, clean_name, created_code;
end;
$$;

create or replace function public.kitchen_update_household(
  target_household_id uuid,
  household_name text,
  household_description text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_name text;
  clean_description text;
begin
  perform public.kitchen_require_user();
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = target_household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Název a popis mění jen správce.';
  end if;
  clean_name := trim(coalesce(household_name, ''));
  if length(clean_name) = 0 then
    raise exception 'Název kuchyně je povinný.';
  end if;
  if length(clean_name) > 80 then
    raise exception 'Název kuchyně je moc dlouhý.';
  end if;
  clean_description := nullif(trim(coalesce(household_description, '')), '');
  if clean_description is not null and length(clean_description) > 500 then
    raise exception 'Popis kuchyně je moc dlouhý.';
  end if;

  update public.kitchen_households
  set name = clean_name,
      description = clean_description
  where id = target_household_id;
end;
$$;

create or replace function public.kitchen_regenerate_invite(target_household_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  created_code text;
begin
  perform public.kitchen_require_user();
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = target_household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Odkaz obnovuje jen správce.';
  end if;
  created_code := gen_random_uuid()::text;
  update public.kitchen_households
  set invite_code = created_code
  where id = target_household_id;
  return created_code;
end;
$$;

create or replace function public.kitchen_preview_invite(invite_code text)
returns table (
  household_id uuid,
  household_name text,
  household_description text,
  my_status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  found_id uuid;
  found_name text;
  found_description text;
  found_status text;
begin
  perform public.kitchen_require_user();
  select household.id, household.name, household.description
    into found_id, found_name, found_description
  from public.kitchen_households household
  where lower(household.invite_code) = lower(trim(coalesce(invite_code, '')));

  if found_id is null then
    raise exception 'Kód kuchyně neplatí.';
  end if;

  if exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = found_id
      and membership.user_id = auth.uid()
      and membership.status = 'active'
  ) then
    found_status := 'active';
  elsif exists (
    select 1 from public.kitchen_join_requests request
    where request.household_id = found_id
      and request.user_id = auth.uid()
      and request.status = 'pending'
  ) then
    found_status := 'pending';
  else
    found_status := 'none';
  end if;

  return query select found_id, found_name, found_description, found_status;
end;
$$;

create or replace function public.kitchen_request_join(
  invite_code text,
  name_sharing_consent boolean
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  found_id uuid;
  admin_id uuid;
  request_id uuid;
begin
  perform public.kitchen_require_user();
  if name_sharing_consent is distinct from true then
    raise exception 'Nejdřív potvrďte, že ostatní v kuchyni uvidí vaše jméno.';
  end if;

  select household.id into found_id
  from public.kitchen_households household
  where lower(household.invite_code) = lower(trim(coalesce(invite_code, '')));

  if found_id is null then
    raise exception 'Kód kuchyně neplatí.';
  end if;
  if exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = found_id
      and membership.user_id = auth.uid()
      and membership.status = 'active'
  ) then
    raise exception 'V téhle kuchyni už jste.';
  end if;
  if exists (
    select 1 from public.kitchen_join_requests request
    where request.household_id = found_id
      and request.user_id = auth.uid()
      and request.status = 'pending'
  ) then
    raise exception 'Žádost už čeká na správce.';
  end if;

  perform public.kitchen_remember_consent();

  insert into public.kitchen_join_requests (household_id, user_id, status, name_sharing_consent_at)
  values (found_id, auth.uid(), 'pending', now())
  returning id into request_id;

  select membership.user_id into admin_id
  from public.kitchen_memberships membership
  where membership.household_id = found_id
    and membership.role = 'admin'
    and membership.status = 'active';

  if admin_id is not null then
    perform public.kitchen_notify(admin_id, 'join_requested', found_id, auth.uid());
  end if;

  return request_id;
end;
$$;

create or replace function public.kitchen_cancel_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  found_household uuid;
  admin_id uuid;
begin
  perform public.kitchen_require_user();
  update public.kitchen_join_requests
  set status = 'cancelled',
      resolved_at = now(),
      resolved_by = auth.uid()
  where id = target_request_id
    and user_id = auth.uid()
    and status = 'pending'
  returning household_id into found_household;

  if found_household is null then
    raise exception 'Tahle žádost už nečeká.';
  end if;

  select membership.user_id into admin_id
  from public.kitchen_memberships membership
  where membership.household_id = found_household
    and membership.role = 'admin'
    and membership.status = 'active';

  if admin_id is not null then
    delete from public.kitchen_notifications
    where user_id = admin_id
      and kind = 'join_requested'
      and household_id = found_household
      and actor_id = auth.uid()
      and read_at is null;
  end if;
end;
$$;

create or replace function public.kitchen_approve_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  found public.kitchen_join_requests;
begin
  perform public.kitchen_require_user();
  select * into found
  from public.kitchen_join_requests
  where id = target_request_id
    and status = 'pending';

  if found.id is null then
    raise exception 'Tahle žádost už nečeká.';
  end if;
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = found.household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Žádost schvaluje jen správce.';
  end if;

  insert into public.kitchen_memberships (
    household_id, user_id, role, status, joined_at, name_sharing_consent_at, removed_at, removed_by
  )
  values (
    found.household_id, found.user_id, 'member', 'active', now(), found.name_sharing_consent_at, null, null
  )
  on conflict (household_id, user_id) do update
    set role = 'member',
        status = 'active',
        joined_at = now(),
        name_sharing_consent_at = coalesce(
          public.kitchen_memberships.name_sharing_consent_at,
          excluded.name_sharing_consent_at
        ),
        removed_at = null,
        removed_by = null;

  update public.kitchen_join_requests
  set status = 'approved',
      resolved_at = now(),
      resolved_by = auth.uid()
  where id = found.id;

  perform public.kitchen_notify(found.user_id, 'join_approved', found.household_id, auth.uid());
end;
$$;

create or replace function public.kitchen_reject_request(target_request_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  found public.kitchen_join_requests;
begin
  perform public.kitchen_require_user();
  select * into found
  from public.kitchen_join_requests
  where id = target_request_id
    and status = 'pending';

  if found.id is null then
    raise exception 'Tahle žádost už nečeká.';
  end if;
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = found.household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Žádost odmítá jen správce.';
  end if;

  update public.kitchen_join_requests
  set status = 'rejected',
      resolved_at = now(),
      resolved_by = auth.uid()
  where id = found.id;

  perform public.kitchen_notify(found.user_id, 'join_rejected', found.household_id, auth.uid());
end;
$$;

create or replace function public.kitchen_remove_member(
  target_household_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.kitchen_require_user();
  if target_user_id = auth.uid() then
    raise exception 'Sami sebe odeberete odchodem, ne tímhle tlačítkem.';
  end if;
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = target_household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Člena odebírá jen správce.';
  end if;
  perform public.kitchen_end_membership(target_household_id, target_user_id, true);
end;
$$;

create or replace function public.kitchen_leave_household(target_household_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.kitchen_require_user();
  perform public.kitchen_end_membership(target_household_id, auth.uid(), false);
end;
$$;

create or replace function public.kitchen_transfer_admin(
  target_household_id uuid,
  target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.kitchen_require_user();
  if target_user_id = auth.uid() then
    raise exception 'Správa už je vaše.';
  end if;
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = target_household_id
      and user_id = auth.uid()
      and role = 'admin'
      and status = 'active'
  ) then
    raise exception 'Správu předává jen správce.';
  end if;
  if not exists (
    select 1 from public.kitchen_memberships
    where household_id = target_household_id
      and user_id = target_user_id
      and status = 'active'
  ) then
    raise exception 'Správu lze předat jen členovi téhle kuchyně.';
  end if;

  update public.kitchen_memberships
  set role = 'member'
  where household_id = target_household_id
    and user_id = auth.uid()
    and status = 'active';

  update public.kitchen_memberships
  set role = 'admin'
  where household_id = target_household_id
    and user_id = target_user_id
    and status = 'active';
end;
$$;

create or replace function public.kitchen_record_name_consent(
  target_household_id uuid,
  name_sharing_consent boolean
)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  stored timestamptz;
begin
  perform public.kitchen_require_user();
  if name_sharing_consent is distinct from true then
    raise exception 'Nejdřív potvrďte, že ostatní v kuchyni uvidí vaše jméno.';
  end if;
  perform public.kitchen_remember_consent();

  update public.kitchen_memberships
  set name_sharing_consent_at = coalesce(name_sharing_consent_at, now())
  where household_id = target_household_id
    and user_id = auth.uid()
    and status = 'active'
  returning name_sharing_consent_at into stored;

  if stored is null then
    raise exception 'Souhlas se ukládá členovi téhle kuchyně.';
  end if;
  return stored;
end;
$$;

create or replace function public.kitchen_list_my_kitchens()
returns table (
  household_id uuid,
  household_name text,
  household_description text,
  invite_code text,
  member_role text,
  consent_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    household.id,
    household.name,
    household.description,
    household.invite_code,
    membership.role,
    membership.name_sharing_consent_at
  from public.kitchen_memberships membership
  join public.kitchen_households household on household.id = membership.household_id
  where membership.user_id = auth.uid()
    and membership.status = 'active'
  order by household.name;
$$;

create or replace function public.kitchen_list_my_requests()
returns table (
  request_id uuid,
  household_id uuid,
  household_name text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select request.id, household.id, household.name, request.created_at
  from public.kitchen_join_requests request
  join public.kitchen_households household on household.id = request.household_id
  where request.user_id = auth.uid()
    and request.status = 'pending'
  order by request.created_at desc;
$$;

create or replace function public.kitchen_list_members(target_household_id uuid)
returns table (
  user_id uuid,
  display_name text,
  is_self boolean,
  member_role text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  caller_is_admin boolean;
begin
  perform public.kitchen_require_user();
  if not exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = target_household_id
      and membership.user_id = auth.uid()
      and membership.status = 'active'
  ) then
    raise exception 'Členy téhle kuchyně nevidíte.';
  end if;

  caller_is_admin := exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = target_household_id
      and membership.user_id = auth.uid()
      and membership.role = 'admin'
      and membership.status = 'active'
  );

  return query
  select listed.user_id, listed.display_name, listed.is_self, listed.member_role
  from (
    select
      membership.user_id,
      case
        when membership.name_sharing_consent_at is null and membership.user_id is distinct from auth.uid()
          then 'Beze jména'
        else public.kitchen_public_name(membership.user_id)
      end as display_name,
      (membership.user_id = auth.uid()) as is_self,
      membership.role as member_role
    from public.kitchen_memberships membership
    where membership.household_id = target_household_id
      and membership.status = 'active'
      and (
        caller_is_admin
        or membership.user_id = auth.uid()
        or membership.name_sharing_consent_at is not null
      )
  ) listed
  order by listed.member_role desc, listed.display_name;
end;
$$;

create or replace function public.kitchen_list_requests(target_household_id uuid)
returns table (
  request_id uuid,
  display_name text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.kitchen_require_user();
  if not exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = target_household_id
      and membership.user_id = auth.uid()
      and membership.role = 'admin'
      and membership.status = 'active'
  ) then
    raise exception 'Žádosti vidí jen správce.';
  end if;

  return query
  select request.id, public.kitchen_public_name(request.user_id), request.created_at
  from public.kitchen_join_requests request
  where request.household_id = target_household_id
    and request.status = 'pending'
  order by request.created_at;
end;
$$;

create or replace function public.kitchen_list_notifications()
returns table (
  notification_id uuid,
  kind text,
  household_name text,
  actor_name text,
  created_at timestamptz,
  read_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    notification.id,
    notification.kind,
    household.name,
    public.kitchen_actor_name(notification.household_id, notification.actor_id),
    notification.created_at,
    notification.read_at
  from public.kitchen_notifications notification
  join public.kitchen_households household on household.id = notification.household_id
  where notification.user_id = auth.uid()
  order by notification.created_at desc
  limit 20;
$$;

create or replace function public.kitchen_mark_notifications_read()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.kitchen_require_user();
  update public.kitchen_notifications
  set read_at = now()
  where user_id = auth.uid()
    and read_at is null;
end;
$$;

create or replace function public.kitchen_has_unread()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.kitchen_notifications
    where user_id = auth.uid()
      and read_at is null
  );
$$;

create or replace function public.kitchen_has_membership()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.kitchen_memberships
    where user_id = auth.uid()
      and status = 'active'
  );
$$;

create or replace function public.kitchen_co_member_ids()
returns table (user_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select distinct other.user_id
  from public.kitchen_memberships mine
  join public.kitchen_memberships other
    on other.household_id = mine.household_id
   and other.status = 'active'
   and other.user_id <> auth.uid()
  where mine.user_id = auth.uid()
    and mine.status = 'active';
$$;

revoke all on function public.kitchen_public_name(uuid) from public, anon, authenticated;
revoke all on function public.kitchen_require_user() from public, anon, authenticated;
revoke all on function public.kitchen_remember_consent() from public, anon, authenticated;
revoke all on function public.kitchen_notify(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.kitchen_actor_name(uuid, uuid) from public, anon, authenticated;
revoke all on function public.kitchen_end_membership(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.kitchen_sync_recipe_visibility() from public, anon, authenticated;
revoke all on function public.kitchen_guard_name_consent() from public, anon, authenticated;

revoke all on function public.kitchen_can_read_recipe(uuid) from public, anon;
revoke all on function public.kitchen_create_household(text, text, boolean) from public, anon;
revoke all on function public.kitchen_update_household(uuid, text, text) from public, anon;
revoke all on function public.kitchen_regenerate_invite(uuid) from public, anon;
revoke all on function public.kitchen_preview_invite(text) from public, anon;
revoke all on function public.kitchen_request_join(text, boolean) from public, anon;
revoke all on function public.kitchen_cancel_request(uuid) from public, anon;
revoke all on function public.kitchen_approve_request(uuid) from public, anon;
revoke all on function public.kitchen_reject_request(uuid) from public, anon;
revoke all on function public.kitchen_remove_member(uuid, uuid) from public, anon;
revoke all on function public.kitchen_leave_household(uuid) from public, anon;
revoke all on function public.kitchen_transfer_admin(uuid, uuid) from public, anon;
revoke all on function public.kitchen_record_name_consent(uuid, boolean) from public, anon;
revoke all on function public.kitchen_list_my_kitchens() from public, anon;
revoke all on function public.kitchen_list_my_requests() from public, anon;
revoke all on function public.kitchen_list_members(uuid) from public, anon;
revoke all on function public.kitchen_list_requests(uuid) from public, anon;
revoke all on function public.kitchen_list_notifications() from public, anon;
revoke all on function public.kitchen_mark_notifications_read() from public, anon;
revoke all on function public.kitchen_has_unread() from public, anon;
revoke all on function public.kitchen_has_membership() from public, anon;
revoke all on function public.kitchen_co_member_ids() from public, anon;

grant execute on function public.kitchen_can_read_recipe(uuid) to authenticated;
grant execute on function public.kitchen_create_household(text, text, boolean) to authenticated;
grant execute on function public.kitchen_update_household(uuid, text, text) to authenticated;
grant execute on function public.kitchen_regenerate_invite(uuid) to authenticated;
grant execute on function public.kitchen_preview_invite(text) to authenticated;
grant execute on function public.kitchen_request_join(text, boolean) to authenticated;
grant execute on function public.kitchen_cancel_request(uuid) to authenticated;
grant execute on function public.kitchen_approve_request(uuid) to authenticated;
grant execute on function public.kitchen_reject_request(uuid) to authenticated;
grant execute on function public.kitchen_remove_member(uuid, uuid) to authenticated;
grant execute on function public.kitchen_leave_household(uuid) to authenticated;
grant execute on function public.kitchen_transfer_admin(uuid, uuid) to authenticated;
grant execute on function public.kitchen_record_name_consent(uuid, boolean) to authenticated;
grant execute on function public.kitchen_list_my_kitchens() to authenticated;
grant execute on function public.kitchen_list_my_requests() to authenticated;
grant execute on function public.kitchen_list_members(uuid) to authenticated;
grant execute on function public.kitchen_list_requests(uuid) to authenticated;
grant execute on function public.kitchen_list_notifications() to authenticated;
grant execute on function public.kitchen_mark_notifications_read() to authenticated;
grant execute on function public.kitchen_has_unread() to authenticated;
grant execute on function public.kitchen_has_membership() to authenticated;
grant execute on function public.kitchen_co_member_ids() to authenticated;

alter table public.kitchen_memberships enable row level security;
alter table public.kitchen_join_requests enable row level security;
alter table public.kitchen_notifications enable row level security;
alter table public.kitchen_recipe_shares enable row level security;

grant select on public.kitchen_memberships to authenticated;
grant select on public.kitchen_join_requests to authenticated;
grant select on public.kitchen_notifications to authenticated;
grant select, insert, delete on public.kitchen_recipe_shares to authenticated;

revoke all on public.kitchen_memberships from anon;
revoke all on public.kitchen_join_requests from anon;
revoke all on public.kitchen_notifications from anon;
revoke all on public.kitchen_recipe_shares from anon;

drop policy if exists kitchen_households_select on public.kitchen_households;
drop policy if exists kitchen_households_insert on public.kitchen_households;
drop policy if exists kitchen_households_update on public.kitchen_households;
drop policy if exists kitchen_profiles_select on public.kitchen_profiles;
drop policy if exists kitchen_recipes_select on public.kitchen_recipes;
drop policy if exists kitchen_recipes_insert on public.kitchen_recipes;
drop policy if exists kitchen_recipes_update on public.kitchen_recipes;
drop policy if exists kitchen_recipes_delete on public.kitchen_recipes;
drop policy if exists kitchen_recipe_ingredients_select on public.kitchen_recipe_ingredients;
drop policy if exists kitchen_recipe_ingredients_write on public.kitchen_recipe_ingredients;
drop policy if exists kitchen_recipe_steps_select on public.kitchen_recipe_steps;
drop policy if exists kitchen_recipe_steps_write on public.kitchen_recipe_steps;
drop policy if exists kitchen_recipe_companions_select on public.kitchen_recipe_companions;
drop policy if exists kitchen_recipe_companions_write on public.kitchen_recipe_companions;
drop policy if exists kitchen_ai_usage_logs_select on public.kitchen_ai_usage_logs;
drop policy if exists kitchen_ai_usage_logs_insert on public.kitchen_ai_usage_logs;
drop policy if exists kitchen_memberships_select on public.kitchen_memberships;
drop policy if exists kitchen_join_requests_select on public.kitchen_join_requests;
drop policy if exists kitchen_notifications_select on public.kitchen_notifications;
drop policy if exists kitchen_recipe_shares_select on public.kitchen_recipe_shares;
drop policy if exists kitchen_recipe_shares_insert on public.kitchen_recipe_shares;
drop policy if exists kitchen_recipe_shares_delete on public.kitchen_recipe_shares;

create policy kitchen_households_select on public.kitchen_households
for select to authenticated
using (
  exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = id
      and membership.user_id = auth.uid()
      and membership.status = 'active'
  )
);

create policy kitchen_profiles_select on public.kitchen_profiles
for select to authenticated
using (id = auth.uid());

create policy kitchen_recipes_select on public.kitchen_recipes
for select to authenticated
using (public.kitchen_can_read_recipe(id));

create policy kitchen_recipes_insert on public.kitchen_recipes
for insert to authenticated
with check (
  created_by = auth.uid()
  and household_id is null
  and (
    visibility is distinct from 'kitchen'
    or exists (
      select 1 from public.kitchen_memberships membership
      where membership.user_id = auth.uid()
        and membership.status = 'active'
    )
  )
);

create policy kitchen_recipes_update on public.kitchen_recipes
for update to authenticated
using (created_by = auth.uid())
with check (
  created_by = auth.uid()
  and (
    visibility is distinct from 'kitchen'
    or exists (
      select 1 from public.kitchen_memberships membership
      where membership.user_id = auth.uid()
        and membership.status = 'active'
    )
  )
);

create policy kitchen_recipes_delete on public.kitchen_recipes
for delete to authenticated
using (created_by = auth.uid());

create policy kitchen_recipe_ingredients_select on public.kitchen_recipe_ingredients
for select to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
  )
);

create policy kitchen_recipe_ingredients_write on public.kitchen_recipe_ingredients
for all to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
);

create policy kitchen_recipe_steps_select on public.kitchen_recipe_steps
for select to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
  )
);

create policy kitchen_recipe_steps_write on public.kitchen_recipe_steps
for all to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
);

create policy kitchen_recipe_companions_select on public.kitchen_recipe_companions
for select to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
  )
);

create policy kitchen_recipe_companions_write on public.kitchen_recipe_companions
for all to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
)
with check (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
  and exists (
    select 1 from public.kitchen_recipes companion
    where companion.id = companion_id
  )
);

create policy kitchen_ai_usage_logs_select on public.kitchen_ai_usage_logs
for select to authenticated
using (user_id = auth.uid());

create policy kitchen_ai_usage_logs_insert on public.kitchen_ai_usage_logs
for insert to authenticated
with check (user_id = auth.uid());

create policy kitchen_memberships_select on public.kitchen_memberships
for select to authenticated
using (user_id = auth.uid());

create policy kitchen_join_requests_select on public.kitchen_join_requests
for select to authenticated
using (user_id = auth.uid());

create policy kitchen_notifications_select on public.kitchen_notifications
for select to authenticated
using (user_id = auth.uid());

create policy kitchen_recipe_shares_select on public.kitchen_recipe_shares
for select to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
);

create policy kitchen_recipe_shares_insert on public.kitchen_recipe_shares
for insert to authenticated
with check (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
      and recipe.visibility = 'kitchen'
  )
  and exists (
    select 1 from public.kitchen_memberships membership
    where membership.household_id = kitchen_recipe_shares.household_id
      and membership.user_id = auth.uid()
      and membership.status = 'active'
  )
);

create policy kitchen_recipe_shares_delete on public.kitchen_recipe_shares
for delete to authenticated
using (
  exists (
    select 1 from public.kitchen_recipes recipe
    where recipe.id = recipe_id
      and recipe.created_by = auth.uid()
  )
);
