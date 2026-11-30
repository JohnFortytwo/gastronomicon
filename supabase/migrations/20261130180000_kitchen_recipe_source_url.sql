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

-- NOTE: An earlier draft of this migration recreated kitchen_recipes_insert with
-- household_id = kitchen_current_household_id(), which broke memberships sharing
-- (creates use household_id null). Do not recreate that policy here.
-- Correct INSERT policy + kitchen_insert_recipe() live in
-- 20261130193000_kitchen_recipe_insert_fix.sql.
