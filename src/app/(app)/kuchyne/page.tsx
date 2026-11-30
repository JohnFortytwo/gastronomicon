import { Suspense } from "react"
import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { GalacticLoader } from "@/components/galactic-loader"
import { KitchenBoard } from "@/components/kitchen-board"
import { SetupCard } from "@/components/setup-card"
import { getKitchenAccess } from "@/lib/kitchen/context"
import { listKitchenNotices, listMyJoinRequests, listMyKitchens } from "@/lib/kitchen/households"

export const metadata: Metadata = {
  title: "Kuchyně",
}

export default function KitchenPage() {
  return (
    <Suspense fallback={<GalacticLoader />}>
      <KitchenContent />
    </Suspense>
  )
}

async function KitchenContent() {
  await connection()
  const access = await getKitchenAccess()
  if (access.status === "anonymous") redirect("/login")
  if (access.status === "unconfigured") return <SetupCard />

  const [kitchens, requests, notices] = await Promise.all([
    listMyKitchens(),
    listMyJoinRequests(),
    listKitchenNotices(),
  ])
  const error = kitchens.error ?? requests.error ?? notices.error

  return (
    <KitchenBoard
      kitchens={kitchens.kitchens}
      requests={requests.requests}
      notices={notices.notices}
      error={error}
    />
  )
}
