export const ageRanges = ["18 and below", "19-29", "30-39", "40-49", "50-59", "60-69", "70 and above"] as const;
export type AgeRange = typeof ageRanges[number];
export const legacyAgeRanges = ["13 below", "14-19", "20-29", "60 above"] as const;

export function importedAgeRange(value: string | null | undefined) {
  const cleaned = (value ?? "").trim().replace(/[–—]/g, "-").replace(/\s+/g, " ").toLowerCase();
  return [...ageRanges, ...legacyAgeRanges].find((range) => range === cleaned) ?? null;
}

export function ageRangeFromAge(age: number | null | undefined): AgeRange | "" {
  if (age == null || !Number.isFinite(age) || age < 0) return "";
  if (age <= 18) return ageRanges[0];
  if (age <= 29) return ageRanges[1];
  if (age <= 39) return ageRanges[2];
  if (age <= 49) return ageRanges[3];
  if (age <= 59) return ageRanges[4];
  if (age <= 69) return ageRanges[5];
  return ageRanges[6];
}

export function displayAgeRange(range: string | null | undefined, age: number | null | undefined) {
  return range || ageRangeFromAge(age);
}
