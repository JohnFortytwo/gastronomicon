"use client"

import type { SupabaseClient } from "@supabase/supabase-js"
import { createClient } from "@/lib/supabase/client"
import { readableRpcError } from "@/lib/kitchen/rpc-error"
import type { Database } from "@/types/database"

type Client = SupabaseClient<Database>

export async function kitchenCall(
  run: (supabase: Client) => PromiseLike<{ error: { message: string } | null }>,
  fallback: string,
) {
  const supabase = createClient()
  const { error } = await run(supabase)
  return error ? readableRpcError(error.message, fallback) : null
}
