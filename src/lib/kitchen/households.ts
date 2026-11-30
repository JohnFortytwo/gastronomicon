import "server-only"

import { createClient } from "@/lib/supabase/server"
import {
  isKitchenRole,
  isNoticeKind,
  type KitchenMember,
  type KitchenNotice,
  type KitchenRequest,
  type KitchenSummary,
  type MyJoinRequest,
} from "@/lib/kitchen/members"

export const kitchenMigrationError =
  "Kuchyně se nepodařila načíst. V Supabase spusťte novou migraci kitchen_."

export async function listMyKitchens(): Promise<{ kitchens: KitchenSummary[]; error: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_list_my_kitchens")
  if (error || !data) return { kitchens: [], error: kitchenMigrationError }
  return {
    error: null,
    kitchens: data.flatMap((row) => {
      if (!isKitchenRole(row.member_role)) return []
      return [
        {
          id: row.household_id,
          name: row.household_name,
          description: row.household_description,
          inviteCode: row.invite_code,
          role: row.member_role,
          consentAt: row.consent_at,
        },
      ]
    }),
  }
}

export async function listMyJoinRequests(): Promise<{ requests: MyJoinRequest[]; error: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_list_my_requests")
  if (error || !data) return { requests: [], error: kitchenMigrationError }
  return {
    error: null,
    requests: data.map((row) => ({
      id: row.request_id,
      householdId: row.household_id,
      householdName: row.household_name,
      createdAt: row.created_at,
    })),
  }
}

export async function listKitchenNotices(): Promise<{ notices: KitchenNotice[]; error: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_list_notifications")
  if (error || !data) return { notices: [], error: kitchenMigrationError }
  return {
    error: null,
    notices: data.flatMap((row) => {
      if (!isNoticeKind(row.kind)) return []
      return [
        {
          id: row.notification_id,
          kind: row.kind,
          householdName: row.household_name,
          actorName: row.actor_name,
          createdAt: row.created_at,
          readAt: row.read_at,
        },
      ]
    }),
  }
}

export async function listHouseholdMembers(
  householdId: string,
): Promise<{ members: KitchenMember[]; error: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_list_members", { target_household_id: householdId })
  if (error || !data) return { members: [], error: "Členy kuchyně se nepodařilo načíst." }
  return {
    error: null,
    members: data.flatMap((row) => {
      if (!isKitchenRole(row.member_role)) return []
      return [
        {
          userId: row.user_id,
          displayName: row.display_name,
          isSelf: row.is_self,
          role: row.member_role,
        },
      ]
    }),
  }
}

export async function listHouseholdRequests(
  householdId: string,
): Promise<{ requests: KitchenRequest[]; error: string | null }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_list_requests", { target_household_id: householdId })
  if (error || !data) return { requests: [], error: "Žádosti se nepodařilo načíst." }
  return {
    error: null,
    requests: data.map((row) => ({
      id: row.request_id,
      displayName: row.display_name,
      createdAt: row.created_at,
    })),
  }
}

export async function userCanShareWithKitchen() {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_has_membership")
  if (error) return false
  return data === true
}

export async function previewInvite(code: string): Promise<
  | {
      status: "ready"
      householdId: string
      name: string
      description: string | null
      myStatus: "none" | "active" | "pending"
    }
  | { status: "invalid" }
  | { status: "error" }
> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("kitchen_preview_invite", { invite_code: code })
  if (error) {
    if (error.message.includes("Kód kuchyně neplatí")) return { status: "invalid" }
    return { status: "error" }
  }
  const row = data?.[0]
  if (!row) return { status: "invalid" }
  const myStatus = row.my_status === "active" || row.my_status === "pending" ? row.my_status : "none"
  return {
    status: "ready",
    householdId: row.household_id,
    name: row.household_name,
    description: row.household_description,
    myStatus,
  }
}
