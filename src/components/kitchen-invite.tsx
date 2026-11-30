"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { NameConsent } from "@/components/name-consent"
import { Button } from "@/components/ui/button"
import { kitchenCall } from "@/lib/kitchen/call"

export function KitchenInvite({
  code,
  name,
  description,
  myStatus,
  householdId,
}: {
  code: string
  name: string
  description: string | null
  myStatus: "none" | "active" | "pending"
  householdId: string
}) {
  const router = useRouter()
  const [consent, setConsent] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function requestJoin() {
    setError(null)
    if (!consent) {
      setError("Potvrďte, že ostatní v kuchyni uvidí vaše jméno.")
      return
    }
    setPending(true)
    const message = await kitchenCall(
      (supabase) =>
        supabase.rpc("kitchen_request_join", {
          invite_code: code,
          name_sharing_consent: true,
        }),
      "Žádost se nepodařilo odeslat.",
    )
    setPending(false)
    if (message) {
      setError(message)
      return
    }
    router.refresh()
  }

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-[11px] tracking-[0.28em] text-primary">POZVÁNKA</p>
        <h1 className="font-heading text-4xl leading-none">{name}</h1>
        {description ? <p className="text-base text-muted-foreground">{description}</p> : null}
      </header>

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      {myStatus === "active" ? (
        <div className="flex flex-col gap-3">
          <p className="text-base">V téhle kuchyni už jste.</p>
          <Link href={`/kuchyne/${householdId}`} className="min-h-11 text-base text-primary">
            Otevřít kuchyni
          </Link>
        </div>
      ) : null}

      {myStatus === "pending" ? (
        <p className="rounded-2xl border bg-card px-4 py-4 text-base">Žádost čeká na správce.</p>
      ) : null}

      {myStatus === "none" ? (
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
          <p className="text-base">Odkaz vás členem neudělá. Správce musí žádost potvrdit.</p>
          <NameConsent checked={consent} onChange={setConsent} />
          <Button type="button" disabled={pending} onClick={requestJoin}>
            {pending ? "Odesílám…" : "Požádat o členství"}
          </Button>
        </section>
      ) : null}
    </div>
  )
}
