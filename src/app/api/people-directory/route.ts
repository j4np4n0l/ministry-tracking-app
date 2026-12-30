import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { loadPeopleDirectory } from "@/lib/supabase/people-directory";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const { data: { user } } = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401, headers });
  const client = await createClient();
  const { data: profile } = await client.from("profiles").select("is_active").eq("id", user.id).maybeSingle();
  if (!profile?.is_active) return Response.json({ error: "Account access restricted." }, { status: 403, headers });
  try {
    return Response.json(await loadPeopleDirectory(), { headers: { ...headers, "X-Viewer-Id": user.id } });
  } catch {
    return Response.json({ error: "Unable to sync People. Please retry." }, { status: 503, headers });
  }
}
