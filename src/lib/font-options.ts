export const fontOptions = [
  { value: "geist", label: "Geist" },
  { value: "lato", label: "Lato" },
  { value: "playfair", label: "Playfair Display" },
  { value: "dancing-script", label: "Dancing Script" },
] as const;

export type FontChoice = typeof fontOptions[number]["value"];
export function isFontChoice(value: unknown): value is FontChoice {
  return fontOptions.some((option) => option.value === value);
}
