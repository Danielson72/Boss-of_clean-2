import { createBrowserClient } from '@supabase/ssr'
import type { SupabaseClient } from '@supabase/supabase-js'

// Typed explicitly: ReturnType<typeof createBrowserClient> resolves to `any`
// (the function is overloaded and generic), which hid every browser-client type.
let client: SupabaseClient | null = null

export function createClient(): SupabaseClient {
  if (client) return client

  client = createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )

  return client
}
