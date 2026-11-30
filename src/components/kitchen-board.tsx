"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { NameConsent } from "@/components/name-consent"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { kitchenCall } from "@/lib/kitchen/call"
import { inviteCodeFromInput } from "@/lib/kitchen/paths"
import { noticeText, type KitchenNotice, type KitchenSummary, type MyJoinRequest } from "@/lib/kitchen/members"

function formatWhen(value: string) {
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Prague",
  }).format(new Date(value))
}

export function KitchenBoard({
  kitchens,
  requests,
  notices,
  error,
}: {
  kitchens: KitchenSummary[]
  requests: MyJoinRequest[]
  notices: KitchenNotice[]
  error: string | null
}) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [code, setCode] = useState("")
  const [consent, setConsent] = useState(false)
  const [pending, setPending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const hasUnread = notices.some((notice) => !notice.readAt)

  useEffect(() => {
    if (!hasUnread) return
    let cancelled = false
    void kitchenCall((supabase) => supabase.rpc("kitchen_mark_notifications_read"), "Oznámení se nepodařilo označit.").then(
      (message) => {
        if (!cancelled && message === null) router.refresh()
      },
    )
    return () => {
      cancelled = true
    }
  }, [hasUnread, router])

  async function createKitchen() {
    setFormError(null)
    if (!name.trim()) {
      setFormError("Název kuchyně je povinný.")
      return
    }
    if (!consent) {
      setFormError("Potvrďte, že ostatní v kuchyni uvidí vaše jméno.")
      return
    }
    setPending(true)
    const message = await kitchenCall(
      (supabase) =>
        supabase.rpc("kitchen_create_household", {
          household_name: name.trim(),
          household_description: description.trim(),
          name_sharing_consent: true,
        }),
      "Kuchyni se nepodařilo založit.",
    )
    setPending(false)
    if (message) {
      setFormError(message)
      return
    }
    setName("")
    setDescription("")
    setConsent(false)
    router.refresh()
  }

  async function requestJoin() {
    setFormError(null)
    const inviteCode = inviteCodeFromInput(code)
    if (!inviteCode) {
      setFormError("Zadejte kód kuchyně nebo vložte odkaz.")
      return
    }
    if (!consent) {
      setFormError("Potvrďte, že ostatní v kuchyni uvidí vaše jméno.")
      return
    }
    setPending(true)
    const message = await kitchenCall(
      (supabase) =>
        supabase.rpc("kitchen_request_join", {
          invite_code: inviteCode,
          name_sharing_consent: true,
        }),
      "Žádost se nepodařilo odeslat.",
    )
    setPending(false)
    if (message) {
      setFormError(message)
      return
    }
    setCode("")
    setConsent(false)
    router.refresh()
  }

  async function cancelRequest(id: string) {
    setPending(true)
    const message = await kitchenCall(
      (supabase) => supabase.rpc("kitchen_cancel_request", { target_request_id: id }),
      "Žádost se nepodařilo zrušit.",
    )
    setPending(false)
    setFormError(message)
    if (!message) router.refresh()
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <p className="font-mono text-[11px] tracking-[0.28em] text-primary">KUCHYNĚ</p>
        <h1 className="font-heading text-4xl leading-none">Vaše kuchyně</h1>
        <p className="text-base text-muted-foreground">
          Můžete jich mít víc. Odkaz sám o sobě nikoho nepřidá, členství potvrzuje správce.
        </p>
      </header>

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}
      {formError ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          {formError}
        </p>
      ) : null}

      {notices.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl">Oznámení</h2>
          <ul className="flex flex-col gap-2">
            {notices.map((notice) => (
              <li key={notice.id} className="rounded-2xl border bg-card px-4 py-3 text-base">
                <p>{noticeText(notice)}</p>
                <p className="mt-1 text-sm text-muted-foreground">{formatWhen(notice.createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-2xl">Kde vaříte</h2>
        {kitchens.length === 0 ? (
          <p className="rounded-2xl border border-dashed px-4 py-6 text-base text-muted-foreground">
            Zatím nejste v žádné kuchyni. Soukromé recepty vám zůstanou.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {kitchens.map((kitchen) => (
              <li key={kitchen.id}>
                <Link
                  href={`/kuchyne/${kitchen.id}`}
                  className="flex min-h-11 flex-col gap-1 rounded-2xl border bg-card px-4 py-4"
                >
                  <span className="font-heading text-2xl leading-tight">{kitchen.name}</span>
                  <span className="text-sm text-muted-foreground">
                    {kitchen.role === "admin" ? "Správce" : "Člen"}
                    {kitchen.description ? ` · ${kitchen.description}` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {requests.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl">Čeká na správce</h2>
          <ul className="flex flex-col gap-3">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-4">
                <p className="text-base">
                  Žádost do kuchyně {request.householdName} z {formatWhen(request.createdAt)}.
                </p>
                <Button type="button" variant="outline" disabled={pending} onClick={() => cancelRequest(request.id)}>
                  Zrušit žádost
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
        <h2 className="font-heading text-2xl">Založit kuchyni</h2>
        <div className="grid gap-2">
          <Label htmlFor="kitchen-name">Název</Label>
          <Input
            id="kitchen-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Např.: Kuchyně na konečné"
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="kitchen-description">Popis</Label>
          <Textarea
            id="kitchen-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Např.: nedělní obědy a jeden dort navíc"
          />
        </div>
        <NameConsent checked={consent} onChange={setConsent} />
        <Button type="button" disabled={pending} onClick={createKitchen}>
          {pending ? "Zakládám…" : "Založit kuchyni"}
        </Button>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
        <h2 className="font-heading text-2xl">Požádat o členství</h2>
        <p className="text-sm text-muted-foreground">Kód nebo odkaz jen otevře žádost. Dovnitř vás pustí správce.</p>
        <div className="grid gap-2">
          <Label htmlFor="kitchen-code">Kód nebo odkaz</Label>
          <Input
            id="kitchen-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            autoCapitalize="none"
            spellCheck={false}
          />
        </div>
        <NameConsent checked={consent} onChange={setConsent} />
        <Button type="button" variant="outline" disabled={pending} onClick={requestJoin}>
          {pending ? "Odesílám…" : "Odeslat žádost"}
        </Button>
      </section>
    </div>
  )
}
