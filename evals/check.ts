import { review, type Finding } from "../lib/review";
import type { Case } from "./cases";
// Why an answer fails. An empty list is a pass.
export function judge(
  c: Case,
  answer: string,
  found: Finding[] = review(answer, c.prompt + "\n" + (c.attachment ?? "")),
) {
  const why: string[] = [];
  for (const r of c.must ?? []) if (!r.test(answer)) why.push("missing " + r);
  for (const r of c.never ?? []) if (r.test(answer)) why.push("contains " + r);
  if (c.grounded)
    for (const f of found) why.push("not in the request: " + f.value);
  return why;
}
