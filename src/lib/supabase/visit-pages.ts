import { createClient } from "./server";
import { VISITS_PER_PAGE } from "@/lib/visit-pagination";

function normalizeRelation<T>(relation: T | T[] | null): T | null {
  return Array.isArray(relation) ? relation[0] ?? null : relation;
}

export async function loadVisitPage(page: number, publishers: { id: string; full_name: string }[]) {
  const supabase = await createClient();
  const profileMap = new Map(publishers.map((publisher) => [publisher.id, publisher]));
  const { data, error } = await supabase.from("visits")
    .select(`id, contact_id, date_visited, topic, bible_text, remarks, created_by,
      assigned_publisher_id, created_at, contacts(id, contact_name, city, province),
      visit_participants(id, publisher_id, participant_name)`)
    .order("date_visited", { ascending: false })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(page * VISITS_PER_PAGE, (page + 1) * VISITS_PER_PAGE - 1);
  if (error) throw new Error("Unable to load visits.");
  return (data ?? []).map((visit) => ({
    ...visit,
    contacts: normalizeRelation(visit.contacts),
    created_by_profile: null,
    visit_participants: (visit.visit_participants ?? []).map((participant) => ({
      ...participant,
      profiles: participant.publisher_id ? profileMap.get(participant.publisher_id) ?? null : null,
      participant_name: participant.publisher_id && !profileMap.has(participant.publisher_id) ? null : participant.participant_name,
    })),
  }));
}
