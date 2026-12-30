"use server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
type Entry = { id: number; actor_name: string | null; action: string; resource: string; record_id: string | null; created_at: string; subject_name?: string | null; requester_name?: string | null };

export async function loadActivity(expectedUserId: string, requestedPage: number) {
  const { data: { user } } = await getCurrentUser();
  if (!user || user.id !== expectedUserId) throw new Error("Please sign in again.");
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("is_active").eq("id", user.id).single();
  if (!profile?.is_active) throw new Error("Account access restricted.");
  const page = Math.max(1, Math.min(100000, Math.floor(requestedPage) || 1));
  const range = [(page - 1) * 20, page * 20] as const;
  let result: { data: Entry[] | null; error: { code: string; message: string } | null } = await supabase.from("activity_log").select("id, actor_name, action, resource, record_id, created_at, subject_name, requester_name").order("id", { ascending: false }).range(...range);
  let detailsPending = false;
  if (result.error && ["42703", "PGRST204"].includes(result.error.code)) {
    detailsPending = true;
    result = await supabase.from("activity_log").select("id, actor_name, action, resource, record_id, created_at").order("id", { ascending: false }).range(...range);
  }
  const hasNext = (result.data?.length ?? 0) > 20;
  const data = (result.data?.slice(0, 20) ?? []) as Entry[];
  const error = result.error;
  if (error) throw new Error("Activity could not be loaded.");
  return { data, hasNext, detailsPending };
}
