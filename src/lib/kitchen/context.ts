import "server-only"

import type { User } from "@supabase/supabase-js"
import { hasSupabaseEnv } from "@/lib/supabase/env"
import { createClient } from "@/lib/supabase/server"
import type { KitchenProfile } from "@/types/database"

export type KitchenAccess =
  | { status: "unconfigured" }
  | { status: "anonymous" }
  | { status: "ready"; user: User; profile: KitchenProfile | null }

export async function getKitchenAccess(): Promise<KitchenAccess> {
  if (!hasSupabaseEnv()) return { status: "unconfigured" }

  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  const user = data.user
  if (!user) return { status: "anonymous" }

  const { data: profile } = await supabase
    .from("kitchen_profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle()

  return { status: "ready", user, profile: profile ?? null }
}
