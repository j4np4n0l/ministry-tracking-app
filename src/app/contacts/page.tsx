
import { createClient, getCurrentUser } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import ContactsList from "./contacts-list";
import { collectPages } from "@/lib/supabase/collect-pages";

export default async function ContactsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || !profile.is_active) {
    return (
      <main className="flex min-h-screen items-center justify-center p-8">
        <div className="text-center">
          <h1 className="text-2xl font-bold">Account Access Restricted</h1>
          <p className="mt-2 text-gray-500">
            Please contact your elder.
          </p>
        </div>
      </main>
    );
  }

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

  return (
    <AppShell
      fullName={profile.full_name}
      role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"}
      initialThemeMode={profile.theme_preference || "system"}
    >
      <div className="space-y-6">
        {contactsError || publishersError || territoriesError ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
            Unable to load some People or visit information. Please refresh the page.
          </div>
        ) : null}

        <ContactsList
          contacts={contactList}
          publishers={(publishers ?? []).filter((publisher) => publisher.is_active)}
          territories={territories ?? []}
        />
      </div>
    </AppShell>
  );
}
