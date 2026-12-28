import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { collectPages } from "@/lib/supabase/collect-pages";
import { normalizeLoginName, suggestLoginName } from "@/lib/login-name";

export async function POST(request: Request) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { data: actor } = await client.from("profiles").select("role,is_active").eq("id", user.id).maybeSingle();
  if (!actor?.is_active || actor.role !== "admin") return NextResponse.json({ error: "Active elder required." }, { status: 403 });
  try {
    const body = await request.json() as { first?: unknown; last?: unknown; email?: unknown; exclude?: unknown };
    const first = typeof body.first === "string" ? body.first.trim().slice(0, 80) : "";
    const last = typeof body.last === "string" ? body.last.trim().slice(0, 80) : "";
    const email = typeof body.email === "string" ? body.email.trim().slice(0, 160) : "";
    if (!first || !last) return NextResponse.json({ suggestion: "" });
    const { data } = await collectPages((from, to) => client.from("profiles").select("id,login_name").order("id").range(from, to));
    const taken = new Set(data.filter((p) => p.id !== body.exclude).map((p) => normalizeLoginName(p.login_name ?? "")).filter(Boolean));
    return NextResponse.json({ suggestion: suggestLoginName(first, last, email, taken) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not suggest a login name." }, { status: 503 });
  }
}
