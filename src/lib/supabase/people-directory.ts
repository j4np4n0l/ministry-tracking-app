import { createClient } from "./server";
import { collectPages } from "./collect-pages";

export async function loadPeopleDirectory() {
  const supabase = await createClient();
  const [
    { data: contacts, error: contactsError },
    { data: publishers, error: publishersError },
    { data: territories, error: territoriesError },
  ] = await Promise.all([
    collectPages((from, to) => supabase
      .from("contacts")
      .select(`
        id,
        contact_name,
        age,
        age_range,
        province,
        city,
        address,
        latitude,
        longitude,
        bible_study,
        interest_status,
        assigned_publisher_id,
        former_publisher_name,
        territory_id,
        date_recorded,
        created_at,
        visits(date_visited)
      `)
      .eq("is_archived", false)
      .order("date_recorded", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }).order("id", { ascending: false })
      .order("date_visited", { referencedTable: "visits", ascending: false })
      .limit(1, { referencedTable: "visits" }).range(from, to)),

    supabase
      .from("profiles")
      .select("id, full_name, is_active")
      .neq("role", "circuit_overseer")
      .order("full_name", { ascending: true }),

    supabase
      .from("territories")
      .select("id, name, boundary_geojson")
      .order("name", { ascending: true }),
  ]);

  const publisherMap = Object.fromEntries(
    (publishers ?? []).map((publisher) => [
      publisher.id,
      publisher.full_name,
    ])
  );

  const contactList = (contacts ?? []).map(({ visits, ...contact }) => ({
    ...contact,
    territory_id: contact.territory_id ?? null,
    last_visited: visits?.[0]?.date_visited ?? null,
    publisher_link_id: contact.assigned_publisher_id && publisherMap[contact.assigned_publisher_id]
      ? contact.assigned_publisher_id : null,
    publisher_name: contact.assigned_publisher_id
      ? publisherMap[contact.assigned_publisher_id] ?? "Publisher unavailable"
      : contact.former_publisher_name ? `${contact.former_publisher_name} (Former Publisher)` : "Unassigned",
  }));

  if (contactsError || publishersError || territoriesError) throw new Error("Unable to load the People directory.");
  return { contacts: contactList, publishers: (publishers ?? []).filter((publisher) => publisher.is_active), territories: territories ?? [] };
}

export type PeopleDirectory = Awaited<ReturnType<typeof loadPeopleDirectory>>;
