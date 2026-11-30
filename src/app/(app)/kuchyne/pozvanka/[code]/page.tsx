import { Suspense } from "react"
import type { Metadata } from "next"
import { connection } from "next/server"
import { redirect } from "next/navigation"
import { GalacticLoader } from "@/components/galactic-loader"
import { KitchenInvite } from "@/components/kitchen-invite"
import { SetupCard } from "@/components/setup-card"
import { getKitchenAccess } from "@/lib/kitchen/context"
import { previewInvite } from "@/lib/kitchen/households"
import { isUuid } from "@/lib/kitchen/paths"

export const metadata: Metadata = {
  title: "Pozvánka do kuchyně",
}

export default function KitchenInvitePage({ params }: { params: Promise<{ code: string }> }) {
  return (
    <Suspense fallback={<GalacticLoader />}>
      <InviteContent params={params} />
    </Suspense>
  )
}

async function InviteContent({ params }: { params: Promise<{ code: string }> }) {
  await connection()
  const { code } = await params
  if (!isUuid(code)) {
    return <InviteMissing />
  }

  const access = await getKitchenAccess()
  if (access.status === "anonymous") redirect("/login")
  if (access.status === "unconfigured") return <SetupCard />

  const invite = await previewInvite(code)
  if (invite.status === "invalid") return <InviteMissing />
  if (invite.status === "error") {
    return (
      <p className="rounded-xl border border-destructive/40 px-4 py-3 text-sm">
        Pozvánku se nepodařilo načíst. Zkontrolujte migraci kitchen_.
      </p>
    )
  }

  return (
    <KitchenInvite
      code={code}
      name={invite.name}
      description={invite.description}
      myStatus={invite.myStatus}
      householdId={invite.householdId}
    />
  )
}

function InviteMissing() {
  return (
    <div className="flex flex-col gap-3">
      <p className="font-mono text-[11px] tracking-[0.28em] text-primary">POZVÁNKA</p>
      <h1 className="font-heading text-4xl leading-none">Kód kuchyně neplatí</h1>
      <p className="text-base text-muted-foreground">Odkaz mohl správce obnovit. Požádejte o nový.</p>
    </div>
  )
}
