import { ESTIMATE_UNIT, INGREDIENT_UNITS } from "@/lib/kitchen/constants"

export type AllowedIngredientUnit = (typeof INGREDIENT_UNITS)[number] | typeof ESTIMATE_UNIT

export type NormalizedIngredientAmount = {
  amount: number | null
  unit: AllowedIngredientUnit | null
}

/** Fold for lookup: trim, lower-case, strip diacritics. */
function fold(raw: string) {
  return raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\.$/, "")
    .replace(/\s+/g, " ")
}

function factorMap(entries: Array<[string, number]>) {
  const map: Record<string, number> = {}
  for (const [label, factor] of entries) {
    map[fold(label)] = factor
  }
  return map
}

const ESTIMATE_ALIASES = new Set(
  [
    "podle chuti",
    "dle chuti",
    "podle úvahy",
    "dle úvahy",
    "to taste",
    "taste",
    "špetka",
    "špetku",
    "špetky",
    "špetek",
    "trocha",
    "trochu",
    "trošku",
    "kousek",
    "čapka",
    "čapku",
  ].map(fold),
)

/** Informal / alternate volume unit → millilitres per 1 unit. */
const VOLUME_FACTOR_ML = factorMap([
  ["ml", 1],
  ["mililitr", 1],
  ["mililitry", 1],
  ["mililitru", 1],
  ["mililitrů", 1],
  ["cl", 10],
  ["dl", 100],
  ["l", 1000],
  ["litr", 1000],
  ["litry", 1000],
  ["litru", 1000],
  ["litrů", 1000],
  ["lžíce", 15],
  ["lžice", 15],
  ["polévková lžíce", 15],
  ["polévkové lžíce", 15],
  ["polévkových lžic", 15],
  ["lžic", 15],
  ["lžička", 5],
  ["lžičky", 5],
  ["lžiček", 5],
  ["čajová lžička", 5],
  ["čajové lžičky", 5],
  ["hrnek", 250],
  ["hrnky", 250],
  ["hrnků", 250],
  ["hrnku", 250],
  ["šálek", 250],
  ["šálky", 250],
  ["šálků", 250],
  ["sklenice", 250],
  ["sklenici", 250],
  ["sklenic", 250],
  ["kelímek", 200],
  ["kelímku", 200],
])

/** Informal / alternate mass unit → grams per 1 unit. */
const MASS_FACTOR_G = factorMap([
  ["g", 1],
  ["gr", 1],
  ["gram", 1],
  ["gramy", 1],
  ["gramu", 1],
  ["gramů", 1],
  ["kg", 1000],
  ["dkg", 10],
  ["dekagram", 10],
  ["dekagramy", 10],
  ["dekagramů", 10],
  ["hrst", 30],
  ["hrsti", 30],
  ["hrstí", 30],
  ["hrstek", 30],
])

const COUNT_ALIASES = new Set(
  [
    "ks",
    "kus",
    "kusy",
    "kusu",
    "kusů",
    "stroužek",
    "stroužky",
    "stroužků",
    "plátek",
    "plátky",
    "plátků",
    "balíček",
    "balíčky",
    "balíčků",
    "balení",
    "svazek",
    "svazky",
    "svazků",
    "konzerva",
    "konzervy",
    "konzerv",
    "plechovka",
    "plechovky",
    "plechovek",
  ].map(fold),
)

const LIQUID_NAME_HINT =
  /(olej|oliv|voda|vodou|mlek|smetan|vino|ocet|stav|bujon|vyvar|polevk|omack|sirup|liker|rum|pivo|slivov|konak|whisky|gin|limonad|napoj|tekutin)/i

function roundAmount(value: number) {
  if (!Number.isFinite(value) || value < 0) return null
  if (value >= 100) return Math.round(value)
  if (value >= 10) return Math.round(value * 10) / 10
  return Math.round(value * 100) / 100
}

function isLiquidIngredient(name: string) {
  return LIQUID_NAME_HINT.test(fold(name))
}

/**
 * Map informal Czech cooking units (lžíce, hrst, špetka, …) onto the app allow-list:
 * g | ml | ks | "podle chuti" | null. Amounts become approximate metric values.
 */
export function normalizeIngredientUnit(
  name: string,
  amount: number | null,
  unit: string | null | undefined,
): NormalizedIngredientAmount {
  const trimmedUnit = (unit ?? "").trim()
  if (!trimmedUnit) {
    return { amount, unit: null }
  }

  const key = fold(trimmedUnit)

  if (key === fold(ESTIMATE_UNIT) || ESTIMATE_ALIASES.has(key)) {
    return { amount: null, unit: ESTIMATE_UNIT }
  }

  if ((INGREDIENT_UNITS as readonly string[]).includes(trimmedUnit)) {
    return { amount, unit: trimmedUnit as (typeof INGREDIENT_UNITS)[number] }
  }

  if (COUNT_ALIASES.has(key)) {
    return { amount: amount == null ? null : roundAmount(amount), unit: "ks" }
  }

  const massFactor = MASS_FACTOR_G[key]
  if (massFactor != null) {
    if (massFactor === 1 && key === "g") return { amount, unit: "g" }
    if (amount == null) return { amount: null, unit: "g" }
    return { amount: roundAmount(amount * massFactor), unit: "g" }
  }

  const volumeFactor = VOLUME_FACTOR_ML[key]
  if (volumeFactor != null) {
    if (volumeFactor === 1 && key === "ml") return { amount, unit: "ml" }
    if (amount == null) {
      return { amount: null, unit: isLiquidIngredient(name) ? "ml" : "g" }
    }
    const metric = roundAmount(amount * volumeFactor)
    if (isLiquidIngredient(name) || key === "l" || key === "dl" || key === "cl" || key.startsWith("litr")) {
      return { amount: metric, unit: "ml" }
    }
    // Spoons / cups of dry goods → grams at the same approximate volume factor.
    return { amount: metric, unit: "g" }
  }

  // Unknown informal unit → cook judges the amount.
  return { amount: null, unit: ESTIMATE_UNIT }
}

export function normalizeExtractedIngredients<
  T extends { name: string; amount: number | null; unit: string | null },
>(ingredients: T[]): T[] {
  return ingredients.map((ingredient) => {
    const normalized = normalizeIngredientUnit(ingredient.name, ingredient.amount, ingredient.unit)
    return { ...ingredient, amount: normalized.amount, unit: normalized.unit }
  })
}
