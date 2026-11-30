-- Fix kitchen_recipes INSERT after 20261130180000 recreated a household-bound
-- policy that conflicts with memberships sharing (household_id null on create).
-- Also provide a SECURITY DEFINER insert helper so saves work even if policy
-- cache drifts on the shared project.

drop policy if exists kitchen_recipes_insert on public.kitchen_recipes;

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

create or replace function public.kitchen_insert_recipe(
  recipe_title text,
  recipe_description text,
  recipe_category text,
  recipe_prep_time_mins integer,
  recipe_cook_time_mins integer,
  recipe_base_portions integer,
  recipe_calories_per_portion integer,
  recipe_kaloricke_tabulky_name text,
  recipe_visibility text,
  recipe_image_url text,
  recipe_source_url text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
  resolved_visibility text;
begin
  if auth.uid() is null then
    raise exception 'Nejste přihlášeni.';
  end if;

  resolved_visibility := coalesce(nullif(trim(recipe_visibility), ''), 'private');
  if resolved_visibility not in ('private', 'kitchen', 'public') then
    raise exception 'Neplatné sdílení receptu.';
  end if;

  if resolved_visibility = 'kitchen'
     and not exists (
       select 1 from public.kitchen_memberships membership
       where membership.user_id = auth.uid()
         and membership.status = 'active'
     )
  then
    raise exception 'Sdílení s kuchyní potřebuje, abyste byli v nějaké kuchyni.';
  end if;

  if length(trim(coalesce(recipe_title, ''))) = 0 then
    raise exception 'Recept potřebuje název.';
  end if;

  if recipe_base_portions is null or recipe_base_portions < 1 then
    raise exception 'Základní počet porcí musí být celé číslo od 1 výš.';
  end if;

  insert into public.kitchen_recipes (
    household_id,
    title,
    description,
    category,
    prep_time_mins,
    cook_time_mins,
    base_portions,
    calories_per_portion,
    kaloricke_tabulky_name,
    visibility,
    is_public,
    image_url,
    source_url,
    created_by
  )
  values (
    null,
    trim(recipe_title),
    nullif(trim(coalesce(recipe_description, '')), ''),
    coalesce(nullif(trim(recipe_category), ''), 'main'),
    recipe_prep_time_mins,
    recipe_cook_time_mins,
    recipe_base_portions,
    recipe_calories_per_portion,
    nullif(trim(coalesce(recipe_kaloricke_tabulky_name, '')), ''),
    resolved_visibility,
    resolved_visibility = 'public',
    nullif(trim(coalesce(recipe_image_url, '')), ''),
    nullif(trim(coalesce(recipe_source_url, '')), ''),
    auth.uid()
  )
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.kitchen_insert_recipe(
  text, text, text, integer, integer, integer, integer, text, text, text, text
) from public, anon;

grant execute on function public.kitchen_insert_recipe(
  text, text, text, integer, integer, integer, integer, text, text, text, text
) to authenticated;
