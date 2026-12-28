
import { redirect } from "next/navigation";
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import AppShell from "@/components/app-shell";
import VisitsList from "./visits-list";
import { collectPages } from "@/lib/supabase/collect-pages";

function normalizeRelation<T>(
  relation: T | T[] | null
): T | null {
  if (Array.isArray(relation)) {
    return relation[0] ?? null;
  }

  return relation;
}

export default async function VisitsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (!profile || !profile.is_active) {
    redirect("/login");
  }

  const visitQuery = () => supabase
    .from("visits")
    .select(`
      id,
      contact_id,
      date_visited,
      topic,
      bible_text,
      remarks,
      created_by,
      assigned_publisher_id,
      created_at,
      contacts (
        id,
        contact_name,
        city,
        province
      ),
      visit_participants (
        id,
        publisher_id,
        participant_name
      )
    `)
    .order("date_visited", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  const { data: visits } = await collectPages((from, to) => visitQuery().range(from, to));

  const { data: contacts } = await collectPages((from, to) => supabase
    .from("contacts")
    .select("id, contact_name")
    .eq("is_archived", false)
    .order("contact_name").order("id").range(from, to));

  const { data: publishers, error: publishersError } = await supabase
    .from("profiles")
    .select("id, full_name")
    .neq("role", "circuit_overseer")
    .eq("is_active", true)
    .order("full_name");

  if (publishersError) {
    console.error("Error loading publishers:", publishersError.message);
  }

  const profileMap = new Map((publishers ?? []).map((p) => [p.id, p]));
  const visibleVisits = visits.map((visit) => ({
    ...visit,
    contacts: normalizeRelation(visit.contacts),
    created_by_profile: null,
    visit_participants: (visit.visit_participants ?? []).map((participant) => ({
      ...participant,
      profiles: participant.publisher_id ? profileMap.get(participant.publisher_id) ?? null : null,
      // Keep historical unlinked names, while hiding Circuit Overseer identities.
      participant_name: participant.publisher_id && !profileMap.has(participant.publisher_id) ? null : participant.participant_name,
    })),
  }));

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color}
      initialThemeMode={profile.theme_preference}
    >
      <VisitsList
        initialVisits={visibleVisits}
        contacts={contacts ?? []}
        publishers={publishers ?? []}
        currentUserId={user.id}
        role={profile.role}
      />
    </AppShell>
  );
}
