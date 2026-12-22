// Checks an AI answer against what it was given. It cannot say whether a
// statement is true; it lists what the owner should check before using it.
export type Finding = { kind: "link" | "price" | "contact"; value: string };

const digits = (s: string) => s.replace(/\D/g, "");
export function review(answer: string, given: string): Finding[] {
  const known = given.toLowerCase();
  const numbers = new Set(
    (given.match(/\d[\d.,\s-]*\d|\d/g) ?? []).map(digits).filter(Boolean),
  );
  const found: Finding[] = [];
  const add = (kind: Finding["kind"], value: string) => {
    const v = value.trim().replace(/[.,;:)\]]+$/, "");
    if (v && !found.some((f) => f.value === v)) found.push({ kind, value: v });
  };
  // Code is an example to run, not a claim about the business.
  const text = answer.replace(/```[\s\S]*?```/g, " ");
  for (const [link] of text.matchAll(/(?:https?:\/\/|www\.)[^\s<>"'`)\]]+/gi)) {
    const host = link.replace(/^https?:\/\//i, "").split(/[/?#]/)[0];
    if (!known.includes(host.toLowerCase())) add("link", link);
  }
  // Prices, discounts and percentages the owner never mentioned.
  for (const [value] of text.matchAll(
    /(?:Rp\.?|IDR|US\$|USD|\$|€)\s?\d[\d.,]*(?:\s?(?:rb|ribu|jt|juta|k)\b)?|\d[\d.,]*\s?%/gi,
  ))
    if (!numbers.has(digits(value))) add("price", value);
  for (const [value] of text.matchAll(
    /(?:\+62|\b0)8\d(?:[\s-]?\d){7,11}\b|\b[\w.+-]+@[\w-]+\.[\w.]+\b/g,
  )) {
    if (value.includes("@")) {
      if (!known.includes(value.toLowerCase())) add("contact", value);
    } else if (![...numbers].some((n) => n.endsWith(digits(value).slice(-9))))
      add("contact", value);
  }
  return found.slice(0, 12);
}
