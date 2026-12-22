import { readFileSync } from "node:fs";
import { join } from "node:path";
import { InfoPage } from "../info";
import { parse } from "../../lib/documents";
export const metadata = {
  title: "Perubahan · Devanira",
  description: "Yang baru di setiap versi Devanira.",
};
// Rendered once at build time from CHANGELOG.md.
export const dynamic = "force-static";
const link = /\[([^\]]+)\]\([^)]+\)/g;
export default function Changelog() {
  const blocks = parse(
    readFileSync(join(process.cwd(), "CHANGELOG.md"), "utf8").replace(
      link,
      "$1",
    ),
  );
  return (
    <InfoPage title="Perubahan">
      <div lang="en">
        {blocks.slice(1).map((b, i) => {
          if (b.type === "table" || b.type === "code") return null;
          const text = b.runs.map((r, k) =>
            r.bold ? (
              <strong key={k}>{r.text}</strong>
            ) : r.code ? (
              <code key={k}>{r.text}</code>
            ) : (
              r.text
            ),
          );
          if (b.type === "heading")
            return b.level < 3 ? (
              <h2 key={i}>{text}</h2>
            ) : (
              <h3 key={i}>{text}</h3>
            );
          return (
            <p key={i} className={b.type === "item" ? "change" : undefined}>
              {text}
            </p>
          );
        })}
      </div>
    </InfoPage>
  );
}
