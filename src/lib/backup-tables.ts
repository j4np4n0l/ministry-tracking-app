// Public application tables and their stable pagination keys.
export const backupTables: Record<string, string[]> = {
  audit_logs: ["id"], cities: ["id"], congregation_settings: ["id"], contacts: ["id"],
  deletion_requests: ["id"], groups: ["id"], profiles: ["id"], territories: ["id"],
  visits: ["id"], visit_participants: ["id"], territory_history: ["id"],
  user_notifications: ["id"], profile_change_requests: ["id"], congregation_name_requests: ["id"],
  sensitive_change_requests: ["id"], activity_log: ["id"], territory_assignment_requests: ["id"],
  profile_photo_cleanup: ["path"], congregation_photo_cleanup: ["path"], live_locations: ["user_id"],
  personal_entries: ["id"], app_feedback: ["id"], installation_owner: ["singleton"],
  data_imports: ["id"], data_import_people: ["import_id", "source_key"],
};
export const backupBuckets = ["contact-photos", "profile-photos", "congregation-photos"];

export const backupSections = [
  { id: "people", label: "People", tables: ["contacts"], buckets: [] },
  { id: "visits", label: "Visits and Partners", tables: ["visits", "visit_participants"], buckets: [] },
  { id: "publishers", label: "Publishers and Accounts", tables: ["profiles"], buckets: [], auth: true },
  { id: "territories", label: "Territories, Groups and Cities", tables: ["territories", "territory_history", "groups", "cities"], buckets: [] },
  { id: "settings", label: "Congregation Settings", tables: ["congregation_settings", "installation_owner"], buckets: [] },
  { id: "approvals", label: "Requests and Approvals", tables: ["deletion_requests", "profile_change_requests", "congregation_name_requests", "sensitive_change_requests", "territory_assignment_requests"], buckets: [] },
  { id: "activity", label: "Activity and Notifications", tables: ["activity_log", "audit_logs", "user_notifications", "live_locations"], buckets: [] },
  { id: "notes", label: "Private Notes and Reminders", tables: ["personal_entries"], buckets: [] },
  { id: "feedback", label: "Feedback", tables: ["app_feedback"], buckets: [] },
  { id: "imports", label: "Import Records and Photo Cleanup", tables: ["data_imports", "data_import_people", "profile_photo_cleanup", "congregation_photo_cleanup"], buckets: [] },
  { id: "peoplePhotos", label: "People Photos", tables: [], buckets: ["contact-photos"] },
  { id: "publisherPhotos", label: "Publisher Photos", tables: [], buckets: ["profile-photos"] },
  { id: "congregationPhotos", label: "Congregation Photos", tables: [], buckets: ["congregation-photos"] },
] as const satisfies readonly { id: string; label: string; tables: readonly string[]; buckets: readonly string[]; auth?: boolean }[];
