// Dependency order for application records. Account and permission tables require manual recovery.
export const restoreTables = ["cities", "groups", "territories", "contacts", "visits", "visit_participants", "territory_history", "personal_entries", "app_feedback"] as const;
export const restoreBuckets = ["contact-photos", "profile-photos", "congregation-photos"] as const;
export const isRestoreTable = (value: string): value is typeof restoreTables[number] => (restoreTables as readonly string[]).includes(value);
export const isRestoreBucket = (value: string): value is typeof restoreBuckets[number] => (restoreBuckets as readonly string[]).includes(value);
