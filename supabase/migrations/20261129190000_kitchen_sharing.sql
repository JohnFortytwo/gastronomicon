-- Recipe visibility and the name-sharing consent timestamp.
-- Existing kitchen recipes stay visible to the kitchen. New ones default to private.
-- is_public stays, and is true only when visibility is public.

alter table public.kitchen_profiles
  add column if not exists name_sharing_consent_at timestamptz;

comment on column public.kitchen_profiles.name_sharing_consent_at is
  'UTC time the member agreed their user name is visible to other kitchen members.';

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

create index if not exists kitchen_recipes_visibility_idx
  on public.kitchen_recipes (visibility);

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
  if tg_op = 'UPDATE' and old.name_sharing_consent_at is not null then
    new.name_sharing_consent_at := old.name_sharing_consent_at;
  elsif new.name_sharing_consent_at is not null then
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

drop function if exists public.kitchen_create_household(text, text);
drop function if exists public.kitchen_join_household(uuid, text);

create or replace function public.kitchen_create_household(
  household_name text,
  display_name text,
  name_sharing_consent boolean
)
returns public.kitchen_households
language plpgsql
security definer
set search_path = public
as $$
declare
  created public.kitchen_households;
begin
  if auth.uid() is null then
    raise exception 'Nejste přihlášeni.';
  end if;
  if name_sharing_consent is distinct from true then
    raise exception 'Nejdřív potvrďte, že ostatní v kuchyni uvidí vaše jméno.';
  end if;
  if length(trim(coalesce(household_name, ''))) = 0 then
    raise exception 'Název kuchyně je povinný.';
  end if;

  insert into public.kitchen_households (name)
  values (trim(household_name))
  returning * into created;

  insert into public.kitchen_profiles (id, household_id, display_name, name_sharing_consent_at)
  values (auth.uid(), created.id, nullif(trim(coalesce(display_name, '')), ''), now())
  on conflict (id) do update
    set household_id = excluded.household_id,
        display_name = coalesce(excluded.display_name, public.kitchen_profiles.display_name),
        name_sharing_consent_at = coalesce(public.kitchen_profiles.name_sharing_consent_at, now());

  return created;
end;
$$;

create or replace function public.kitchen_join_household(
  target_household_id uuid,
  display_name text,
  name_sharing_consent boolean
)
returns public.kitchen_households
language plpgsql
security definer
set search_path = public
as $$
declare
  found public.kitchen_households;
begin
  if auth.uid() is null then
    raise exception 'Nejste přihlášeni.';
  end if;
  if name_sharing_consent is distinct from true then
    raise exception 'Nejdřív potvrďte, že ostatní v kuchyni uvidí vaše jméno.';
  end if;

  select * into found from public.kitchen_households where id = target_household_id;
  if found.id is null then
    raise exception 'Kuchyně neexistuje.';
  end if;

  insert into public.kitchen_profiles (id, household_id, display_name, name_sharing_consent_at)
  values (auth.uid(), found.id, nullif(trim(coalesce(display_name, '')), ''), now())
  on conflict (id) do update
    set household_id = excluded.household_id,
        display_name = coalesce(excluded.display_name, public.kitchen_profiles.display_name),
        name_sharing_consent_at = coalesce(public.kitchen_profiles.name_sharing_consent_at, now());

  return found;
end;
$$;

create or replace function public.kitchen_record_name_consent()
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  stamped timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Nejste přihlášeni.';
  end if;

  update public.kitchen_profiles
  set name_sharing_consent_at = coalesce(name_sharing_consent_at, now())
  where id = auth.uid()
    and household_id is not null
  returning name_sharing_consent_at into stamped;

  if stamped is null then
    raise exception 'Nejste v kuchyni.';
  end if;

  return stamped;
end;
$$;

create or replace function public.kitchen_list_members()
returns table (display_name text, is_self boolean)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(
      nullif(trim(shared.nickname), ''),
      nullif(trim(member.display_name), ''),
      'Beze jména'
    ) as display_name,
    member.id = auth.uid() as is_self
  from public.kitchen_profiles member
  left join public.profiles shared on shared.id = member.id
  where member.household_id = public.kitchen_current_household_id()
    and member.name_sharing_consent_at is not null
  order by 1
$$;

revoke all on function public.kitchen_create_household(text, text, boolean) from public, anon;
revoke all on function public.kitchen_join_household(uuid, text, boolean) from public, anon;
revoke all on function public.kitchen_record_name_consent() from public, anon;
revoke all on function public.kitchen_list_members() from public, anon;
revoke all on function public.kitchen_sync_recipe_visibility() from public, anon;
revoke all on function public.kitchen_guard_name_consent() from public, anon;

grant execute on function public.kitchen_create_household(text, text, boolean) to authenticated;
grant execute on function public.kitchen_join_household(uuid, text, boolean) to authenticated;
grant execute on function public.kitchen_record_name_consent() to authenticated;
grant execute on function public.kitchen_list_members() to authenticated;

drop policy if exists kitchen_profiles_select on public.kitchen_profiles;
create policy kitchen_profiles_select on public.kitchen_profiles
for select to authenticated
using (id = auth.uid());

drop policy if exists kitchen_recipes_select on public.kitchen_recipes;
drop policy if exists kitchen_recipes_insert on public.kitchen_recipes;
drop policy if exists kitchen_recipes_update on public.kitchen_recipes;
drop policy if exists kitchen_recipes_delete on public.kitchen_recipes;

create policy kitchen_recipes_select on public.kitchen_recipes
for select to authenticated
using (
  created_by = auth.uid()
  or visibility = 'public'
  or (
    household_id = public.kitchen_current_household_id()
    and visibility = 'kitchen'
  )
);

create policy kitchen_recipes_insert on public.kitchen_recipes
for insert to authenticated
with check (
  household_id = public.kitchen_current_household_id()
  and created_by = auth.uid()
);

create policy kitchen_recipes_update on public.kitchen_recipes
for update to authenticated
using (created_by = auth.uid() and household_id = public.kitchen_current_household_id())
with check (created_by = auth.uid() and household_id = public.kitchen_current_household_id());

create policy kitchen_recipes_delete on public.kitchen_recipes
for delete to authenticated
using (created_by = auth.uid() and household_id = public.kitchen_current_household_id());

drop policy if exists kitchen_recipe_ingredients_select on public.kitchen_recipe_ingredients;
drop policy if exists kitchen_recipe_ingredients_write on public.kitchen_recipe_ingredients;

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

drop policy if exists kitchen_recipe_steps_select on public.kitchen_recipe_steps;
drop policy if exists kitchen_recipe_steps_write on public.kitchen_recipe_steps;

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

drop policy if exists kitchen_recipe_companions_select on public.kitchen_recipe_companions;
drop policy if exists kitchen_recipe_companions_write on public.kitchen_recipe_companions;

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
