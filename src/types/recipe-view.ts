import type {
  CompanionRelationType,
  RecipeCategory,
  RecipeVisibility,
} from "@/types/database"

export type RecipeFeedItem = {
  id: string
  householdId: string | null
  title: string
  description: string | null
  category: RecipeCategory
  prepTimeMins: number | null
  cookTimeMins: number | null
  basePortions: number
  caloriesPerPortion: number | null
  visibility: RecipeVisibility
  createdBy: string | null
  imageUrl: string | null
  heroIngredients: string[]
}

export type PickerRecipe = {
  id: string
  title: string
  category: RecipeCategory
}

export type StudioIngredient = {
  id: string
  name: string
  amount: number | null
  unit: string | null
  category: string | null
  isHero: boolean
}

export type StudioStep = {
  id: string
  stepNumber: number
  instruction: string
}

export type StudioRecipe = {
  id: string
  title: string
  description: string | null
  category: RecipeCategory
  prepTimeMins: number | null
  cookTimeMins: number | null
  basePortions: number
  caloriesPerPortion: number | null
  calorieTableName: string | null
  imageUrl: string | null
  sourceUrl: string | null
  visibility: RecipeVisibility
  createdBy: string | null
  ingredients: StudioIngredient[]
  steps: StudioStep[]
}

export type StudioCompanion = {
  relationType: CompanionRelationType
  recipe: StudioRecipe
}

export type TableDefaults = {
  adults: number
  kids: number
  gourmands: number
}
