import type { SupabaseClient } from "@supabase/supabase-js";

export function getLatestApplication(supabase: SupabaseClient, userId: string) {
  return supabase
    .from("provider_applications")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
}