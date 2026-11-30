import type { RecipeVisibility } from "@/types/database"

export const RECIPE_VISIBILITY_OPTIONS: {
  value: RecipeVisibility
  label: string
  hint: string
}[] = [
  { value: "private", label: "Soukromý", hint: "Vidíte jen vy." },
  { value: "kitchen", label: "Kuchyně", hint: "Uvidí ho členové všech vašich kuchyní. Měnit ho můžete jen vy." },
  { value: "public", label: "Veřejný", hint: "Uvidí ho kdokoli s účtem v aplikaci." },
]

export function isRecipeVisibility(value: string): value is RecipeVisibility {
  return value === "private" || value === "kitchen" || value === "public"
}

export function visibilityLabel(visibility: RecipeVisibility) {
  return RECIPE_VISIBILITY_OPTIONS.find((option) => option.value === visibility)?.label ?? "Soukromý"
}
