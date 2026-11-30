import "server-only"

import { normalizeIngredientUnit } from "@/lib/ai/normalize-units"
import { ESTIMATE_UNIT, INGREDIENT_UNITS } from "@/lib/kitchen/constants"
import { createClient } from "@/lib/supabase/server"
import type { CompanionRelationType, RecipeCategory, RecipeVisibility } from "@/types/database"

export type CreateRecipeIngredientInput = {
  name: string
  amount: number | null
  unit: string | null
  category?: string | null
  is_hero?: boolean
}

export type CreateRecipeStepInput = {
  step_number: number
  instruction: string
}

export type CreateRecipeCompanionInput = {
  companion_id: string
  relation_type: CompanionRelationType
}

export type CreateRecipeInput = {
  title: string
  description?: string | null
  category: RecipeCategory
  prep_time_mins?: number | null
  cook_time_mins?: number | null
  base_portions: number
  calories_per_portion?: number | null
  kaloricke_tabulky_name?: string | null
  visibility?: RecipeVisibility
  is_public?: boolean
  image_url?: string | null
  source_url?: string | null
  ingredients: CreateRecipeIngredientInput[]
  steps: CreateRecipeStepInput[]
  companions?: CreateRecipeCompanionInput[]
}

export type CreateRecipeResult =
  | { ok: true; id: string }
  | { ok: false; status: number; error: string; code?: string }

function allowedUnit(unit: string | null): string | null {
  if (!unit) return null
  if (unit === ESTIMATE_UNIT) return ESTIMATE_UNIT
  if ((INGREDIENT_UNITS as readonly string[]).includes(unit)) return unit
  return null
}

function resolveVisibility(input: CreateRecipeInput): RecipeVisibility {
  if (input.visibility === "private" || input.visibility === "kitchen" || input.visibility === "public") {
    return input.visibility
  }
  if (input.is_public === true) return "public"
  return "private"
}

export function mapWriteError(code?: string, message?: string): string {
  if (code === "PGRST202" || /kitchen_insert_recipe/i.test(message ?? "")) {
    return "V databázi chybí funkce kitchen_insert_recipe. Spusťte migraci 20261130193000_kitchen_recipe_insert_fix.sql."
  }
  if (code === "42501" || code === "PGRST301") {
    return "Databáze zápis odmítla. Zkontrolujte migraci kitchen_ a oprávnění ke sdílení."
  }
  if (code === "PGRST204" || /Could not find the .* column/i.test(message ?? "")) {
    return "V databázi chybí sloupec kitchen_. Spusťte migrace supabase/migrations (včetně source_url a visibility)."
  }
  if (code === "23503") {
    return "Doprovodný recept v databázi neexistuje."
  }
  if (code === "23514") {
    return "Některá hodnota neodpovídá pravidlům databáze (kategorie, porce, čas, sdílení…)."
  }
  if (message?.includes("Sdílení s kuchyní")) {
    return "Sdílení s kuchyní potřebuje, abyste byli v nějaké kuchyni."
  }
  if (message?.includes("Nejste přihlášeni")) {
    return "Nejste přihlášeni."
  }
  if (message?.includes("Recept potřebuje název")) {
    return "Recept potřebuje název."
  }
  return "Uložení selhalo. Zkuste to znovu."
}

/**
 * Create a recipe for the signed-in user using the server Supabase client
 * (cookie session). Kitchen-sharing RLS requires household_id null and
 * created_by = auth.uid(); visibility "kitchen" needs an active membership.
 */
export async function createKitchenRecipe(input: CreateRecipeInput): Promise<CreateRecipeResult> {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  const user = auth.user
  if (!user) {
    return { ok: false, status: 401, error: "Nejste přihlášeni." }
  }

  const visibility = resolveVisibility(input)
  if (visibility === "kitchen") {
    const { data: canShare, error: shareError } = await supabase.rpc("kitchen_has_membership")
    if (shareError) {
      return {
        ok: false,
        status: 500,
        error: mapWriteError(shareError.code, shareError.message),
        code: shareError.code,
      }
    }
    if (canShare !== true) {
      return {
        ok: false,
        status: 400,
        error: "Sdílení s kuchyní potřebuje, abyste byli v nějaké kuchyni.",
      }
    }
  }

  const title = input.title.trim()
  if (!title) {
    return { ok: false, status: 400, error: "Recept potřebuje název." }
  }
  if (!input.base_portions || input.base_portions < 1) {
    return { ok: false, status: 400, error: "Základní počet porcí musí být celé číslo od 1 výš." }
  }
  if (input.ingredients.length === 0) {
    return { ok: false, status: 400, error: "Přidejte aspoň jednu surovinu." }
  }
  if (input.steps.length === 0) {
    return { ok: false, status: 400, error: "Přidejte aspoň jeden krok postupu." }
  }

  const ingredients = input.ingredients.map((ingredient) => {
    const normalized = normalizeIngredientUnit(ingredient.name, ingredient.amount, ingredient.unit)
    const unit =
      normalized.unit === ESTIMATE_UNIT
        ? ESTIMATE_UNIT
        : allowedUnit(normalized.unit) ?? (normalized.unit === null ? null : ESTIMATE_UNIT)
    return {
      name: ingredient.name.trim(),
      amount: unit === ESTIMATE_UNIT ? null : normalized.amount,
      unit,
      category: ingredient.category ?? null,
      is_hero: ingredient.is_hero === true,
    }
  })

  const sourceUrl = normalizeHttpUrl(input.source_url)

  // Direct INSERT is blocked on the shared project by drifted RLS; use the
  // SECURITY DEFINER helper (migration 20261130193000) then write children.
  const { data: createdId, error: recipeError } = await supabase.rpc("kitchen_insert_recipe", {
    recipe_title: title,
    recipe_description: input.description?.trim() || null,
    recipe_category: input.category,
    recipe_prep_time_mins: input.prep_time_mins ?? null,
    recipe_cook_time_mins: input.cook_time_mins ?? null,
    recipe_base_portions: input.base_portions,
    recipe_calories_per_portion: input.calories_per_portion ?? null,
    recipe_kaloricke_tabulky_name: input.kaloricke_tabulky_name?.trim() || null,
    recipe_visibility: visibility,
    recipe_image_url: input.image_url?.trim() || null,
    recipe_source_url: sourceUrl,
  })

  if (recipeError || !createdId) {
    return {
      ok: false,
      status: recipeError?.code === "PGRST202" ? 503 : 403,
      error: mapWriteError(recipeError?.code, recipeError?.message),
      code: recipeError?.code,
    }
  }

  const recipeId = createdId

  const { error: ingredientError } = await supabase.from("kitchen_recipe_ingredients").insert(
    ingredients.map((ingredient) => ({ ...ingredient, recipe_id: recipeId })),
  )
  const { error: stepError } = await supabase.from("kitchen_recipe_steps").insert(
    input.steps.map((step) => ({
      recipe_id: recipeId,
      step_number: step.step_number,
      instruction: step.instruction.trim(),
    })),
  )

  const companions = input.companions ?? []
  const { error: companionError } =
    companions.length > 0
      ? await supabase.from("kitchen_recipe_companions").insert(
          companions.map((companion) => ({
            recipe_id: recipeId,
            companion_id: companion.companion_id,
            relation_type: companion.relation_type,
          })),
        )
      : { error: null }

  if (ingredientError || stepError || companionError) {
    // Best-effort cleanup so a half-written recipe does not linger.
    await supabase.from("kitchen_recipes").delete().eq("id", recipeId)
    const failed = ingredientError ?? stepError ?? companionError
    return {
      ok: false,
      status: 500,
      error: mapWriteError(failed?.code, failed?.message),
      code: failed?.code,
    }
  }

  return { ok: true, id: recipeId }
}

function normalizeHttpUrl(raw: string | null | undefined) {
  const trimmed = (raw ?? "").trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null
    return parsed.href
  } catch {
    return null
  }
}
