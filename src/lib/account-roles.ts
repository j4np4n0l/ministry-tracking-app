export const ACCOUNT_ROLES = ["publisher", "admin", "ministerial_servant", "circuit_overseer"] as const;
export type AccountRole = typeof ACCOUNT_ROLES[number];
export function isAccountRole(value: unknown): value is AccountRole {
  return typeof value === "string" && (ACCOUNT_ROLES as readonly string[]).includes(value);
}
export const accountRoleLabels: Record<AccountRole, string> = {
  publisher: "Publisher", admin: "Elder", ministerial_servant: "Ministerial Servant", circuit_overseer: "Circuit Overseer",
};
export function roleFromLabel(value: string): AccountRole | null {
  const normalized = value.trim().toLowerCase().replace(/[_\s]+/g, " ");
  return ACCOUNT_ROLES.find((role) => accountRoleLabels[role].toLowerCase() === normalized || role.replace(/_/g, " ") === normalized) ?? null;
}
