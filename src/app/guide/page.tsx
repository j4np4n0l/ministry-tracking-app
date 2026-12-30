import Link from "next/link";
import { redirect } from "next/navigation";
import AppShell from "@/components/app-shell";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

const sections = [
  {
    title: "Getting Started",
    href: "/",
    action: "Open Dashboard",
    steps: [
      "Sign in with your login name or email and your PIN. If you have an existing password-based account, use Existing Account on the login screen.",
      "The Dashboard summarizes ministry activity and follow-ups. Use the menu to open each workspace. On a phone, tap the hamburger menu.",
      "If you cannot sign in with a PIN, ask an elder to regenerate it. Use Forgot Password for an email and password account.",
    ],
  },
  {
    title: "People and Follow-Ups",
    href: "/contacts",
    action: "Open People",
    steps: [
      "Switch between Map and List to find people. Search or filter the list and select a person to see their details and visit history.",
      "People syncs in the background and reuses the recent copy while you navigate. A recent copy is automatically stored on this device, including names, addresses and map locations. Use a trusted device. Log out or clear the app cache to remove it. Use Refresh People to fetch the latest records.",
      "Choose Add Person to enter their name and location. Place the pin on the map and complete the available details. Territory links are based on the pin location.",
      "Use Record Visit from a person's details to add a visit. Under two months, regular people are blue and Bible studies are green. Any person becomes yellow at two months, orange at six months and red at one year. Not Interested stays gray. Without a visit, the Date Recorded is used.",
    ],
  },
  {
    title: "Visits",
    href: "/visits",
    action: "Open Visits",
    steps: [
      "Choose Record Visit, select the person and date, and enter the topic and notes. Select the assigned publisher and any partners who participated.",
      "Search or filter visit records by date. Select a person's or publisher's name to open their details. Select notes to read the full visit details.",
      "People, Visits, Publishers, Dashboard, Groups, Territories, Reports, Activity and Planner follow-ups reuse a saved copy on this device after reopening. Older copies refresh in the background. Use the refresh buttons for the latest records. Log out or clear the app cache to remove local copies.",
      "Use Edit Visit to correct a record when permitted. Deletion may require a request and review, depending on your role.",
    ],
  },
  {
    title: "Territories",
    href: "/territories",
    action: "Open Territories",
    steps: [
      "Check the assigned territory for your group. Use the city and group filters to narrow the directory.",
      "Where your role permits, choose Log Work to record when the territory was worked. Use Complete when the work is finished and you have permission.",
      "Open a territory to view its boundary, associated People and work history. Elders can manage assignments and boundaries.",
    ],
  },
  {
    title: "Publishers and Groups",
    href: "/publishers",
    action: "Open Publishers",
    steps: [
      "Search for a publisher and select their name to view their profile, assigned People and visit history, subject to your access.",
      "Use Groups to view group membership. Elders can manage publisher accounts and group assignments according to their permissions.",
    ],
  },
  {
    title: "Personal Planner",
    href: "/planner",
    action: "Open Personal Planner",
    steps: [
      "Use the calendar to review recorded activities. Add personal notes or reminders to organize your own ministry.",
      "Follow-Up Notifications lists your assigned People who are yellow, orange or red. Open a name to view the person, mark notifications read, clear them, or disable notifications on this device. Your notification choices are saved for your account on this device.",
      "Personal notes are private to your account. Avoid putting sensitive information in shared visit notes unless it is needed for ministry coordination.",
    ],
  },
  {
    title: "Reports and Activity",
    href: "/reports",
    action: "Open Reports",
    steps: [
      "Choose a date range and available filters to review ministry summaries.",
      "Elders can review the full Activity log and pending approvals. Other users may see only their own activity. Notifications let you know about relevant updates and reviewed requests.",
    ],
  },
  {
    title: "Settings and Feedback",
    href: "/settings",
    action: "Open Settings",
    steps: [
      "View your profile and group, edit your details, and manage your personal appearance settings. Publisher profile changes may require an elder's approval.",
      "Use Show PIN to view your own PIN when available. Log out on shared devices when you finish.",
      "Use Feedback to request a feature or report a bug. Include the screen and what happened so it can be investigated.",
    ],
  },
];

export default async function GuidePage() {
  const supabase = await createClient();
  const { data: { user } } = await getCurrentUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("full_name, role, is_active, accent_color, theme_preference").eq("id", user.id).single();
  if (!profile?.is_active) redirect("/login");

  return (
    <AppShell fullName={profile.full_name} role={profile.role}
      initialAccentColor={profile.accent_color || "#2563EB"} initialThemeMode={profile.theme_preference || "system"}>
      <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6">
        <header>
          <h1 className="text-2xl font-bold">Publisher User Guide</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">Learn how to use JW Field Ministry. Available actions depend on your account role.</p>
        </header>
        <nav aria-label="Guide Contents" className="flex flex-wrap gap-2">
          {sections.map((section, index) => <a key={section.title} href={`#section-${index}`}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-slate-700">{section.title}</a>)}
        </nav>
        {sections.map((section, index) => (
          <section key={section.title} id={`section-${index}`}
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-slate-700 dark:text-slate-300">
              {section.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
            <Link href={section.href} className="mt-4 inline-block rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ backgroundColor: "var(--accent-color)" }}>{section.action}</Link>
          </section>
        ))}
      </main>
    </AppShell>
  );
}
