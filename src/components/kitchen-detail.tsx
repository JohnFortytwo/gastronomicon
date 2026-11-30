"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Copy } from "lucide-react"
import { NameConsent } from "@/components/name-consent"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { kitchenCall } from "@/lib/kitchen/call"
import type { KitchenMember, KitchenRequest, KitchenSummary } from "@/lib/kitchen/members"

function formatWhen(value: string) {
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "Europe/Prague",
  }).format(new Date(value))
}

export function KitchenDetail({
  kitchen,
  members,
  membersError,
  requests,
  requestsError,
}: {
  kitchen: KitchenSummary
  members: KitchenMember[]
  membersError: string | null
  requests: KitchenRequest[]
  requestsError: string | null
}) {
  const router = useRouter()
  const [name, setName] = useState(kitchen.name)
  const [description, setDescription] = useState(kitchen.description ?? "")
  const [consent, setConsent] = useState(false)
  const [inviteCode, setInviteCode] = useState(kitchen.inviteCode)
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isAdmin = kitchen.role === "admin"
  const invitePath = `/kuchyne/pozvanka/${inviteCode}`

  async function run(action: () => Promise<string | null>) {
    setError(null)
    setPending(true)
    const message = await action()
    setPending(false)
    setError(message)
    if (!message) {
      setConfirm(null)
      router.refresh()
    }
  }

  async function copyLink() {
    const href = `${window.location.origin}/kuchyne/pozvanka/${inviteCode}`
    try {
      await navigator.clipboard.writeText(href)
      setCopied(true)
    } catch {
      setCopied(false)
      setError("Odkaz se nepodařilo zkopírovat. Zkopírujte ho ručně.")
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <Link href="/kuchyne" className="min-h-11 text-base text-primary">
          Všechny kuchyně
        </Link>
        <p className="font-mono text-[11px] tracking-[0.28em] text-primary">KUCHYNĚ</p>
        <h1 className="font-heading text-4xl leading-none">{kitchen.name}</h1>
        {kitchen.description ? <p className="text-base text-muted-foreground">{kitchen.description}</p> : null}
        <p className="text-sm text-muted-foreground">{isAdmin ? "Jste správce." : "Jste člen."}</p>
      </header>

      {error ? (
        <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm" role="alert">
          {error}
        </p>
      ) : null}

      {kitchen.consentAt ? (
        <p className="text-sm text-muted-foreground">
          Souhlas se zobrazením jména uložen {formatWhen(kitchen.consentAt)}.
        </p>
      ) : (
        <section className="grid gap-3 rounded-2xl border bg-card p-4">
          <p className="text-base">Než se vaše jméno ukáže ostatním, potvrďte to.</p>
          <NameConsent checked={consent} onChange={setConsent} />
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                if (!consent) return "Potvrďte, že ostatní v kuchyni uvidí vaše jméno."
                return kitchenCall(
                  (supabase) =>
                    supabase.rpc("kitchen_record_name_consent", {
                      target_household_id: kitchen.id,
                      name_sharing_consent: true,
                    }),
                  "Souhlas se nepodařilo uložit.",
                )
              })
            }
          >
            Uložit souhlas
          </Button>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-2xl">Odkaz</h2>
        <p className="break-all rounded-2xl border bg-card px-4 py-3 font-mono text-sm">
          {invitePath}
        </p>
        <p className="text-sm text-muted-foreground">Kód pro ruční zadání: {inviteCode}</p>
        <Button type="button" variant="outline" onClick={copyLink}>
          <Copy />
          {copied ? "Zkopírováno" : "Kopírovat odkaz"}
        </Button>
        {isAdmin ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (confirm !== "invite") {
                setConfirm("invite")
                return
              }
              void run(async () => {
                const supabaseMessage = await kitchenCall(async (supabase) => {
                  const result = await supabase.rpc("kitchen_regenerate_invite", {
                    target_household_id: kitchen.id,
                  })
                  if (!result.error && result.data) setInviteCode(result.data)
                  return result
                }, "Odkaz se nepodařilo obnovit.")
                return supabaseMessage
              })
            }}
          >
            {confirm === "invite" ? "Starý odkaz přestane platit" : "Obnovit odkaz"}
          </Button>
        ) : null}
      </section>

      {isAdmin ? (
        <section className="flex flex-col gap-4 rounded-2xl border bg-card p-4">
          <h2 className="font-heading text-2xl">Název a popis</h2>
          <div className="grid gap-2">
            <Label htmlFor="edit-kitchen-name">Název</Label>
            <Input id="edit-kitchen-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-kitchen-description">Popis</Label>
            <Textarea
              id="edit-kitchen-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              run(() =>
                kitchenCall(
                  (supabase) =>
                    supabase.rpc("kitchen_update_household", {
                      target_household_id: kitchen.id,
                      household_name: name.trim(),
                      household_description: description.trim(),
                    }),
                  "Úpravu se nepodařilo uložit.",
                ),
              )
            }
          >
            Uložit
          </Button>
        </section>
      ) : null}

      {isAdmin ? (
        <section className="flex flex-col gap-3">
          <h2 className="font-heading text-2xl">Žádosti</h2>
          {requestsError ? <p className="text-sm text-destructive">{requestsError}</p> : null}
          {requests.length === 0 ? (
            <p className="text-base text-muted-foreground">Žádná žádost nečeká.</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {requests.map((request) => (
                <li key={request.id} className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-4">
                  <p className="text-base">
                    {request.displayName} · {formatWhen(request.createdAt)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          kitchenCall(
                            (supabase) => supabase.rpc("kitchen_approve_request", { target_request_id: request.id }),
                            "Žádost se nepodařilo schválit.",
                          ),
                        )
                      }
                    >
                      Přijmout
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          kitchenCall(
                            (supabase) => supabase.rpc("kitchen_reject_request", { target_request_id: request.id }),
                            "Žádost se nepodařilo odmítnout.",
                          ),
                        )
                      }
                    >
                      Odmítnout
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-2xl">Členové</h2>
        {membersError ? <p className="text-sm text-destructive">{membersError}</p> : null}
        <ul className="flex flex-col gap-3">
          {members.map((member) => (
            <li key={member.userId} className="flex flex-col gap-3 rounded-2xl border bg-card px-4 py-4">
              <p className="text-base">
                {member.displayName}
                {member.isSelf ? " · vy" : ""}
                {member.role === "admin" ? " · správce" : ""}
              </p>
              {isAdmin && !member.isSelf ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (confirm !== `remove:${member.userId}`) {
                        setConfirm(`remove:${member.userId}`)
                        return
                      }
                      void run(() =>
                        kitchenCall(
                          (supabase) =>
                            supabase.rpc("kitchen_remove_member", {
                              target_household_id: kitchen.id,
                              target_user_id: member.userId,
                            }),
                          "Člena se nepodařilo odebrat.",
                        ),
                      )
                    }}
                  >
                    {confirm === `remove:${member.userId}` ? "Opravdu odebrat" : "Odebrat"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={pending}
                    onClick={() => {
                      if (confirm !== `transfer:${member.userId}`) {
                        setConfirm(`transfer:${member.userId}`)
                        return
                      }
                      void run(() =>
                        kitchenCall(
                          (supabase) =>
                            supabase.rpc("kitchen_transfer_admin", {
                              target_household_id: kitchen.id,
                              target_user_id: member.userId,
                            }),
                          "Správu se nepodařilo předat.",
                        ),
                      )
                    }}
                  >
                    {confirm === `transfer:${member.userId}` ? "Opravdu předat správu" : "Předat správu"}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-2xl">Odchod</h2>
        {isAdmin ? (
          <p className="text-base text-muted-foreground">Nejdřív předejte správu jinému členovi. Pak můžete odejít.</p>
        ) : (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => {
              if (confirm !== "leave") {
                setConfirm("leave")
                return
              }
              void run(async () => {
                const message = await kitchenCall(
                  (supabase) => supabase.rpc("kitchen_leave_household", { target_household_id: kitchen.id }),
                  "Z kuchyně se nepodařilo odejít.",
                )
                if (!message) router.push("/kuchyne")
                return message
              })
            }}
          >
            {confirm === "leave" ? "Opravdu odejít" : "Odejít z kuchyně"}
          </Button>
        )}
      </section>
    </div>
  )
}
