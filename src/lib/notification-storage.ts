import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";

export type AppNotification = { id: string; title: string; message: string; href: string; created_at: string; read_at: string | null };
type Store = { items: AppNotification[]; expired: Record<string, number> };
const DAY = 86400000;
const root = path.resolve(process.env.APP_NOTIFICATION_STORAGE_DIR || ".app-data/notifications");
let queue: Promise<unknown> = Promise.resolve();
let lastSweep = 0;

// One writer per application instance. Use a persistent volume for this directory.
function exclusive<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work, work);
  queue = next.catch(() => undefined);
  return next;
}
async function readStore(id: string): Promise<Store> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new Error("Invalid user.");
  try { return JSON.parse(await readFile(path.join(root, id + ".json"), "utf8")) as Store; }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { items: [], expired: {} };
    throw error;
  }
}
function clean(store: Store, now: number) {
  store.items = store.items.filter((item) => {
    if (item.read_at && now - Date.parse(item.read_at) >= 3 * DAY) {
      store.expired[item.id] = Math.max(now + DAY, Date.parse(item.created_at) + 31 * DAY);
      return false;
    }
    return true;
  });
  for (const [id, expires] of Object.entries(store.expired)) if (expires <= now) delete store.expired[id];
}
async function save(id: string, store: Store) {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const file = path.join(root, id + ".json");
  await writeFile(file + ".tmp", JSON.stringify(store), { mode: 0o600 });
  await rename(file + ".tmp", file);
}
async function sweep(now: number, except?: string) {
  try {
    for (const name of await readdir(root)) {
      if (!/^[0-9a-f-]{36}\.json$/i.test(name)) continue;
      const id = name.slice(0, -5);
      if (id === except) continue;
      const store = await readStore(id);
      const before = JSON.stringify(store);
      clean(store, now);
      if (before !== JSON.stringify(store)) await save(id, store);
    }
  } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
  lastSweep = now;
}
export function cleanNotificationStorage() { return exclusive(() => sweep(Date.now())); }
export function updateNotificationStore(userId: string, incoming: AppNotification[], read?: string | "all") {
  return exclusive(async () => {
    const now = Date.now();
    // Clean inactive users' files as well whenever the app handles notifications.
    if (now - lastSweep >= 60 * 60 * 1000) await sweep(now, userId);
    const store = await readStore(userId);
    clean(store, now);
    const known = new Set(store.items.map((item) => item.id));
    for (const item of incoming) if (!known.has(item.id) && !store.expired[item.id]) {
      store.items.push(item); known.add(item.id);
    }
    if (read) for (const item of store.items) if (!item.read_at && (read === "all" || item.id === read)) item.read_at = new Date(now).toISOString();
    store.items.sort((a, b) => b.created_at.localeCompare(a.created_at));
    await save(userId, store);
    return store.items;
  });
}

export async function collectNotifications(client: SupabaseClient, userId: string, role: string): Promise<AppNotification[]> {
  const since = new Date(Date.now() - 30 * DAY).toISOString();
  const now = new Date().toISOString();
  const items: AppNotification[] = [];
  function add(id: string, title: string, message: string, href: string, date: unknown) {
    if (typeof date === "string" && !Number.isNaN(Date.parse(date)))
      items.push({ id, title, message, href, created_at: date, read_at: null });
  }
  // Read application records under the signed-in user's existing RLS permissions.
  const [visits, deletions, changes, territories, feedback, reminders, accounts, congregation] = await Promise.all([
    client.from("visits").select("id,created_at,created_by,contacts!inner(contact_name,assigned_publisher_id)")
      .eq("contacts.assigned_publisher_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(500),
    client.from("deletion_requests").select("id,status,record_type,reviewed_at").eq("requested_by", userId).eq("status", "approved").gte("reviewed_at", since).limit(200),
    client.from("profile_change_requests").select("id,status,reviewed_at").eq("requested_by", userId).in("status", ["approved", "rejected"]).gte("reviewed_at", since).limit(200),
    client.from("territory_assignment_requests").select("id,status,reviewed_at").eq("requested_by", userId).in("status", ["approved", "rejected"]).gte("reviewed_at", since).limit(200),
    client.from("app_feedback").select("id,title,status,updated_at").eq("author_id", userId).neq("status", "open").gte("updated_at", since).limit(200),
    client.from("personal_entries").select("id,title,reminder_at").eq("owner_id", userId).eq("kind", "reminder").is("completed_at", null).lte("reminder_at", now).gte("reminder_at", since).limit(200),
    client.from("sensitive_change_requests").select("id,status,reviewed_at").eq("requested_by", userId).in("status", ["approved", "rejected"]).gte("reviewed_at", since).limit(200),
    client.from("congregation_name_requests").select("id,status,reviewed_at").eq("requested_by", userId).in("status", ["approved", "rejected"]).gte("reviewed_at", since).limit(200),
  ]);
  for (const r of visits.data ?? []) {
    const person = Array.isArray(r.contacts) ? r.contacts[0] : r.contacts;
    if (r.created_by !== userId) add("visit:" + r.id, "New Visit Recorded", "A visit was added for " + (person?.contact_name ?? "a person assigned to you") + ".", "/visits", r.created_at);
  }
  for (const r of deletions.data ?? []) add("deletion:" + r.id, "Deletion Request Approved", "Your " + r.record_type + " deletion request was approved.", "/settings", r.reviewed_at);
  for (const r of changes.data ?? []) add("profile:" + r.id, "Profile Change Reviewed", "Your profile change was " + r.status + ".", "/settings", r.reviewed_at);
  for (const r of territories.data ?? []) add("territory:" + r.id, "Territory Request Reviewed", "Your territory request was " + r.status + ".", "/territories", r.reviewed_at);
  for (const r of feedback.data ?? []) add("feedback:" + r.id + ":" + r.status, "Feedback Status Updated", r.title + " · " + r.status, "/feedback", r.updated_at);
  for (const r of reminders.data ?? []) add("reminder:" + r.id + ":" + r.reminder_at, "Personal Reminder", r.title, "/planner", r.reminder_at);
  for (const r of accounts.data ?? []) add("account-review:" + r.id, "Account Request Reviewed", "Your account change was " + r.status + ".", "/settings", r.reviewed_at);
  for (const r of congregation.data ?? []) add("congregation:" + r.id, "Congregation Request Reviewed", "Your congregation change was " + r.status + ".", "/settings", r.reviewed_at);
  if (role === "admin") {
    const [accounts, requests] = await Promise.all([
      client.from("sensitive_change_requests").select("id,requested_by,created_at").eq("status", "pending").neq("requested_by", userId).gte("created_at", since).limit(200),
      client.from("territory_assignment_requests").select("id,requested_by,created_at").eq("status", "pending").neq("requested_by", userId).gte("created_at", since).limit(200),
    ]);
    for (const r of accounts.data ?? []) add("account:" + r.id, "Account Approval Requested", "An account change needs review.", "/settings", r.created_at);
    for (const r of requests.data ?? []) add("territory-request:" + r.id, "Territory Assignment Requested", "A group requested a territory assignment.", "/settings", r.created_at);
  }
  if (role === "ministerial_servant") {
    const { data } = await client.from("deletion_requests").select("id,created_at")
      .eq("record_type", "visit").eq("status", "pending").neq("requested_by", userId).gte("created_at", since).limit(200);
    for (const r of data ?? []) add("visit-review:" + r.id, "Visit Deletion Requested", "A visit deletion request needs review.", "/settings", r.created_at);
  }
  return items;
}
