export function roleLabel(role: string) {
  return ({ admin: "Elder", publisher: "Publisher", ministerial_servant: "Ministerial Servant", circuit_overseer: "Circuit Overseer" } as Record<string, string>)[role] ?? role;
}

export function elderWording(text: string) {
  return text.replace(/\b(administrators?|admins?)\b/gi, (word) => {
    const replacement = word.toLowerCase().endsWith("s") ? "elders" : "elder";
    return word[0] === word[0].toUpperCase() ? replacement[0].toUpperCase() + replacement.slice(1) : replacement;
  });
}
