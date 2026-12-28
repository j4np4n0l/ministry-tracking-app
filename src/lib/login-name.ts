export function normalizeLoginName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

export function validLoginName(value: string) {
  return value.length >= 2 && value.length <= 160 &&
    (/^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(value) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
}

export function suggestLoginName(first: string, last: string, email: string, taken: Set<string>) {
  const candidates = [email || first, first + " " + last];
  for (const candidate of candidates) {
    const name = normalizeLoginName(candidate);
    if (validLoginName(name) && !taken.has(name)) return name;
  }
  const base = normalizeLoginName(first + " " + last).slice(0, 150).trim();
  for (let i = 2; i <= 10000; i++) {
    const name = base + " " + i;
    if (validLoginName(name) && !taken.has(name)) return name;
  }
  return "";
}
