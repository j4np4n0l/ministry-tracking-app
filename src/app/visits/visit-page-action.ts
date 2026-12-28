"use server";

import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { loadVisitPage } from "@/lib/supabase/visit-pages";

export async function fetchVisitPage(page: number) {
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new Error("Invalid page.");
  const { data: { user } } = await getCurrentUser();
  if (!user) throw new Error("Sign in again to load visits.");
  const supabase = await createClient();
  const { data: viewer } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!viewer?.is_active) throw new Error("Account access restricted.");
  const { data: publishers, error } = await supabase.from("profiles")
    .select("id, full_name").neq("role", "circuit_overseer").eq("is_active", true).order("full_name");
  if (error) throw new Error("Unable to load publishers.");
  return loadVisitPage(page, publishers ?? []);
}
