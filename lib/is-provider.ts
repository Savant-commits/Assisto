import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Checks whether a user has a public provider row.
 * This intentionally ignores is_active: inactive providers remain providers.
 */
export async function isProvider(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("providers")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return !!data;
}
