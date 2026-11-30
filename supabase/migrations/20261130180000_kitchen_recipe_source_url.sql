-- Optional link back to the original recipe page (manual create + AI confirm).
-- Also re-assert recipe write grants so a drifted shared project still allows
-- authenticated household members to insert into kitchen_recipes.

alter table public.kitchen_recipes
  add column if not exists source_url text;

comment on column public.kitchen_recipes.source_url is
  'Optional URL of the original recipe (odkaz na originální recept).';

grant select, insert, update, delete on public.kitchen_recipes to authenticated;
grant select, insert, update, delete on public.kitchen_recipe_ingredients to authenticated;
grant select, insert, update, delete on public.kitchen_recipe_steps to authenticated;
grant select, insert, update, delete on public.kitchen_recipe_companions to authenticated;

-- Recreate insert policy so WITH CHECK always ties the row to the caller's household.
drop policy if exists kitchen_recipes_insert on public.kitchen_recipes;
create policy kitchen_recipes_insert on public.kitchen_recipes
for insert to authenticated
with check (household_id = public.kitchen_current_household_id());
