export function getProfileNameParts(fullName: string, firstName?: string | null, lastName?: string | null) {
  if (firstName?.trim() && lastName?.trim()) return { firstName, lastName };
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts.slice(0, -1).join(" ") || parts[0] || "", lastName: parts.length > 1 ? parts.at(-1)! : "" };
}
