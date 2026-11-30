"use client"

import { useMemo, useState } from "react"
import { RECIPE_CATEGORIES } from "@/lib/kitchen/constants"
import { foldCzech } from "@/lib/kitchen/format"
import type { RecipeCategory } from "@/types/database"
import type { RecipeFeedItem } from "@/types/recipe-view"
import { RecipeCard } from "@/components/recipe-card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type Mode = "hero" | "menu"
type Scope = "mine" | "kitchen" | "public"

function sharesKitchen(recipe: RecipeFeedItem, userId: string, coMembers: Set<string>) {
  if (recipe.visibility === "kitchen") return true
  return (
    recipe.visibility === "public" &&
    recipe.createdBy !== userId &&
    recipe.createdBy != null &&
    coMembers.has(recipe.createdBy)
  )
}

function matchesQuery(recipe: RecipeFeedItem, folded: string) {
  return (
    recipe.heroIngredients.some((hero) => foldCzech(hero).includes(folded)) ||
    foldCzech(recipe.title).includes(folded)
  )
}

export function HomeGuide({
  userId,
  recipes,
  coMemberIds,
  error,
}: {
  userId: string
  recipes: RecipeFeedItem[]
  coMemberIds: string[]
  error: string | null
}) {
  const [mode, setMode] = useState<Mode>("hero")
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<RecipeCategory | "all">("all")
  const [scope, setScope] = useState<Scope>("mine")

  const coMembers = useMemo(() => new Set(coMemberIds), [coMemberIds])

  const heroes = useMemo(() => {
    const names = new Set<string>()
    for (const recipe of recipes) {
      if (recipe.createdBy !== userId && !sharesKitchen(recipe, userId, coMembers)) continue
      for (const hero of recipe.heroIngredients) names.add(hero)
    }
    return [...names].sort((a, b) => a.localeCompare(b, "cs")).slice(0, 16)
  }, [coMembers, recipes, userId])

  const visible = recipes.filter((recipe) => {
    if (mode === "hero") {
      const folded = foldCzech(query)
      const pool = recipe.createdBy === userId || sharesKitchen(recipe, userId, coMembers)
      if (!folded) return pool
      return (pool || recipe.visibility === "public") && matchesQuery(recipe, folded)
    }
    const inScope =
      scope === "mine"
        ? recipe.createdBy === userId
        : scope === "kitchen"
          ? sharesKitchen(recipe, userId, coMembers)
          : recipe.visibility === "public" && recipe.createdBy !== userId
    const inCategory = category === "all" || recipe.category === category
    return inScope && inCategory
  })

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <p className="font-mono text-[11px] tracking-[0.28em] text-primary">PRŮVODCE</p>
        <h1 className="font-heading text-4xl leading-none">Co uvařit?</h1>
        <p className="text-base text-muted-foreground">Dvě cesty, jeden stůl.</p>
      </header>

      <div className="grid gap-3">
        <button
          type="button"
          className={cn(
            "min-h-11 rounded-2xl border p-4 text-left",
            mode === "hero" ? "border-primary bg-primary/10" : "bg-card",
          )}
          onClick={() => setMode("hero")}
        >
          <span className="block font-heading text-xl">Hledám podle suroviny</span>
          <span className="text-sm text-muted-foreground">Hrdina v lednici rozhodne.</span>
        </button>
        <button
          type="button"
          className={cn(
            "min-h-11 rounded-2xl border p-4 text-left",
            mode === "menu" ? "border-primary bg-primary/10" : "bg-card",
          )}
          onClick={() => setMode("menu")}
        >
          <span className="block font-heading text-xl">Stavím menu od hlavy</span>
          <span className="text-sm text-muted-foreground">Nejdřív chod, potom zbytek stolu.</span>
        </button>
      </div>

      {mode === "hero" ? (
        <div className="flex flex-col gap-3">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Např.: kuře, paprika, dýně"
            aria-label="Hledat podle hrdinské suroviny"
          />
          <div className="flex flex-wrap gap-2">
            {heroes.map((hero) => (
              <Button
                key={hero}
                type="button"
                variant={foldCzech(query) === foldCzech(hero) ? "default" : "outline"}
                className="rounded-full"
                onClick={() => setQuery(hero)}
              >
                {hero}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant={scope === "mine" ? "default" : "outline"} onClick={() => setScope("mine")}>
              Moje
            </Button>
            <Button type="button" variant={scope === "kitchen" ? "default" : "outline"} onClick={() => setScope("kitchen")}>
              Kuchyně
            </Button>
            <Button type="button" variant={scope === "public" ? "default" : "outline"} onClick={() => setScope("public")}>
              Veřejné
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={category === "all" ? "default" : "outline"}
              className="rounded-full"
              onClick={() => setCategory("all")}
            >
              Vše
            </Button>
            {RECIPE_CATEGORIES.map((item) => (
              <Button
                key={item.value}
                type="button"
                variant={category === item.value ? "default" : "outline"}
                className="rounded-full"
                onClick={() => setCategory(item.value)}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>
      )}

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        <p className="font-mono text-xs tracking-widest text-muted-foreground">
          {visible.length} {visible.length === 1 ? "recept" : visible.length > 1 && visible.length < 5 ? "recepty" : "receptů"}
        </p>
        {visible.length === 0 ? (
          <div className="rounded-2xl border border-dashed px-4 py-8 text-center">
            <p className="font-heading text-2xl">V tomhle sektoru je ticho</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {mode === "hero"
                ? "Zkuste jiného hrdinu, nebo hvězdičkou označte hlavní surovinu v novém receptu."
                : scope === "public"
                  ? "Veřejné recepty tu zatím nejsou."
                  : scope === "kitchen"
                    ? "V kuchyni zatím nikdo nesdílí recept k náhledu."
                    : "Začněte prvním receptem. Základní stůl má rád konkrétní jídlo."}
            </p>
          </div>
        ) : (
          visible.map((recipe) => (
            <RecipeCard key={recipe.id} recipe={recipe} userId={userId} />
          ))
        )}
      </div>
    </div>
  )
}
