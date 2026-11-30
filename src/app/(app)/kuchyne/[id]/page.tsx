import { Suspense } from "react"
import type { Metadata } from "next"
import { connection } from "next/server"
import { notFound, redirect } from "next/navigation"
import { GalacticLoader } from "@/components/galactic-loader"
import { KitchenDetail } from "@/components/kitchen-detail"
import { SetupCard } from "@/components/setup-card"
import { getKitchenAccess } from "@/lib/kitchen/context"
import { listHouseholdMembers, listHouseholdRequests, listMyKitchens } from "@/lib/kitchen/households"
import { isUuid } from "@/lib/kitchen/paths"

export const metadata: Metadata = {
  title: "Kuchyně",
}

export default function KitchenDetailPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<GalacticLoader />}>
      <KitchenDetailContent params={params} />
    </Suspense>
  )
}

async function KitchenDetailContent({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  if (!isUuid(id)) notFound()

  const access = await getKitchenAccess()
  if (access.status === "anonymous") redirect("/login")
  if (access.status === "unconfigured") return <SetupCard />

  const kitchens = await listMyKitchens()
  const kitchen = kitchens.kitchens.find((item) => item.id === id)
  if (!kitchen) notFound()

  const members = await listHouseholdMembers(id)
  const requests = kitchen.role === "admin" ? await listHouseholdRequests(id) : { requests: [], error: null }

  return (
    <KitchenDetail
      kitchen={kitchen}
      members={members.members}
      membersError={members.error}
      requests={requests.requests}
      requestsError={requests.error}
    />
  )
}
