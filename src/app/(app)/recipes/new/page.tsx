import { Suspense } from "react"
import { redirect } from "next/navigation"
import { GalacticLoader } from "@/components/galactic-loader"
import { RecipeCreator } from "@/components/recipe-creator"
import { SetupCard } from "@/components/setup-card"
import { getKitchenAccess } from "@/lib/kitchen/context"
import { userCanShareWithKitchen } from "@/lib/kitchen/households"
import { AI_MONTHLY_LIMIT } from "@/lib/kitchen/constants"
import { listPickerRecipes, monthlyAiCallCount } from "@/lib/kitchen/queries"

export default function NewRecipePage() {
  return (
    <Suspense fallback={<GalacticLoader />}>
      <NewRecipeContent />
    </Suspense>
  )
}

async function NewRecipeContent() {
  const access = await getKitchenAccess()
  if (access.status === "anonymous") redirect("/login")
  if (access.status === "unconfigured") {
    return (
      <div className="flex flex-col gap-6">
        <SetupCard />
        <RecipeCreator canShareKitchen={false} recipes={[]} locked />
      </div>
    )
  }
  const [recipes, usedCalls, canShareKitchen] = await Promise.all([
    listPickerRecipes(),
    monthlyAiCallCount(access.user.id),
    userCanShareWithKitchen(),
  ])
  const aiRemaining = usedCalls == null ? null : Math.max(0, AI_MONTHLY_LIMIT - usedCalls)
  return <RecipeCreator canShareKitchen={canShareKitchen} recipes={recipes} aiRemaining={aiRemaining} />
}
