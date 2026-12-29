import { createClient } from "@/lib/supabase/server";
import { isInstallationOwner } from "@/lib/installation-owner";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const client = await createClient();
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return Response.json({ error: "Please sign in again." }, { status: 401, headers });
    const { data: profile } = await client.from("profiles").select("role, is_active").eq("id", user.id).maybeSingle();
    if (!profile?.is_active || profile.role !== "admin" || !await isInstallationOwner(client, user.id)) {
      return Response.json({ error: "Super admin access required." }, { status: 403, headers });
    }
    const { data, error } = await client.rpc("online_users").abortSignal(AbortSignal.timeout(10000));
    if (error) return Response.json({ error: `${error.code || "Database Error"}: ${error.message}` }, { status: 503, headers });
    return Response.json({ users: data ?? [] }, { headers });
  } catch {
    return Response.json({ error: "The online list could not be reached. Please retry." }, { status: 503, headers });
  }
}
