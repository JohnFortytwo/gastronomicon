import { NextResponse } from "next/server"
import { createKitchenRecipe, type CreateRecipeInput } from "@/lib/kitchen/create-recipe"
import { hasSupabaseEnv } from "@/lib/supabase/env"
import type { CompanionRelationType, RecipeCategory, RecipeVisibility } from "@/types/database"

export async function POST(request: Request) {
  if (!hasSupabaseEnv()) {
    return NextResponse.json(
      { error: "Supabase není nakonfigurované. Formulář si můžete prohlédnout, uložení počká." },
      { status: 503 },
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Tělo požadavku není platné JSON." }, { status: 400 })
  }

  const payload = body && typeof body === "object" ? (body as Record<string, unknown>) : {}
  const parsed = parsePayload(payload)
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const result = await createKitchenRecipe(parsed.value)
  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error,
        code: result.code,
      },
      { status: result.status },
    )
  }
  return NextResponse.json({ id: result.id })
}

function parsePayload(
  payload: Record<string, unknown>,
): { ok: true; value: CreateRecipeInput } | { ok: false; error: string } {
  const title = typeof payload.title === "string" ? payload.title : ""
  const category = asCategory(payload.category)
  const basePortions = asPositiveInt(payload.base_portions)
  if (!basePortions) {
    return { ok: false, error: "Základní počet porcí musí být celé číslo od 1 výš." }
  }

  const ingredientsRaw = Array.isArray(payload.ingredients) ? payload.ingredients : []
  const ingredients = ingredientsRaw.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Record<string, unknown>
    const name = typeof row.name === "string" ? row.name.trim() : ""
    if (!name) return []
    const amount = asAmount(row.amount)
    if (amount === undefined) return []
    return [
      {
        name,
        amount,
        unit: typeof row.unit === "string" ? row.unit : null,
        category: typeof row.category === "string" ? row.category : null,
        is_hero: row.is_hero === true,
      },
    ]
  })
  if (ingredients.length === 0) {
    return { ok: false, error: "Přidejte aspoň jednu surovinu." }
  }

  const stepsRaw = Array.isArray(payload.steps) ? payload.steps : []
  const steps = stepsRaw.flatMap((item, index) => {
    if (!item || typeof item !== "object") return []
    const row = item as Record<string, unknown>
    const instruction = typeof row.instruction === "string" ? row.instruction.trim() : ""
    if (!instruction) return []
    const stepNumber = asPositiveInt(row.step_number) ?? index + 1
    return [{ step_number: stepNumber, instruction }]
  })
  if (steps.length === 0) {
    return { ok: false, error: "Přidejte aspoň jeden krok postupu." }
  }

  const companionsRaw = Array.isArray(payload.companions) ? payload.companions : []
  const companions = companionsRaw.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const row = item as Record<string, unknown>
    const companionId = typeof row.companion_id === "string" ? row.companion_id : ""
    const relation = asRelation(row.relation_type)
    if (!companionId || !relation) return []
    return [{ companion_id: companionId, relation_type: relation }]
  })

  const prep = asOptionalNonNegInt(payload.prep_time_mins)
  const cook = asOptionalNonNegInt(payload.cook_time_mins)
  const calories = asOptionalNonNegInt(payload.calories_per_portion)
  if (prep === undefined || cook === undefined || calories === undefined) {
    return { ok: false, error: "Časy a kalorie pište jako celá čísla, nebo je nechte prázdné." }
  }

  return {
    ok: true,
    value: {
      title,
      description: typeof payload.description === "string" ? payload.description : null,
      category,
      prep_time_mins: prep,
      cook_time_mins: cook,
      base_portions: basePortions,
      calories_per_portion: calories,
      kaloricke_tabulky_name:
        typeof payload.kaloricke_tabulky_name === "string" ? payload.kaloricke_tabulky_name : null,
      visibility: asVisibility(payload.visibility, payload.is_public === true),
      is_public: asVisibility(payload.visibility, payload.is_public === true) === "public",
      image_url: typeof payload.image_url === "string" ? payload.image_url : null,
      source_url: typeof payload.source_url === "string" ? payload.source_url : null,
      ingredients,
      steps,
      companions,
    },
  }
}

function asCategory(value: unknown): RecipeCategory {
  if (value === "main" || value === "soup" || value === "side" || value === "dessert" || value === "starter") {
    return value
  }
  return "main"
}

function asVisibility(value: unknown, isPublic: boolean): RecipeVisibility {
  if (value === "private" || value === "kitchen" || value === "public") return value
  return isPublic ? "public" : "private"
}

function asRelation(value: unknown): CompanionRelationType | null {
  if (value === "side_dish" || value === "soup" || value === "dessert") return value
  return null
}

function asPositiveInt(value: unknown) {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."))
    if (Number.isInteger(parsed) && parsed >= 1) return parsed
  }
  return null
}

function asOptionalNonNegInt(value: unknown) {
  if (value == null || value === "") return null
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."))
    if (Number.isInteger(parsed) && parsed >= 0) return parsed
    return undefined
  }
  return undefined
}

function asAmount(value: unknown) {
  if (value == null || value === "") return null
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(",", "."))
    if (Number.isFinite(parsed) && parsed >= 0) return parsed
    return undefined
  }
  return undefined
}
