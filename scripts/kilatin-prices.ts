// Prints a KILATIN_PRICES value from Kilatin's public IDR catalog.
// You choose the exchange rate: nothing here assumes one.
// Usage: npx tsx scripts/kilatin-prices.ts --idr-per-usd 17000 [--margin 1.25] [--days 30] [--models gpt-4o-mini,gemini-flash]
import { z } from "zod";
const args = new Map<string, string>();
for (let i = 2; i < process.argv.length; i += 2)
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1] ?? "");
const rate = Number(args.get("idr-per-usd"));
const margin = Number(args.get("margin") ?? 1.25);
const days = Number(args.get("days") ?? 30);
const wanted = (args.get("models") ?? "gpt-4o-mini").split(",").filter(Boolean);
if (!(rate > 0) || !(margin >= 1) || !(days > 0 && days <= 90))
  throw Error("Give --idr-per-usd (> 0), --margin (>= 1) and --days (1-90)");
const catalog = z
  .object({
    models: z.array(
      z
        .object({
          name: z.string(),
          input_idr_per_m: z.number().nonnegative(),
          output_idr_per_m: z.number().nonnegative(),
          price_variable: z.boolean().optional(),
        })
        .loose(),
    ),
  })
  .parse(
    await (
      await fetch("https://api.kilatin.store/api/models", {
        redirect: "error",
        signal: AbortSignal.timeout(15000),
      })
    ).json(),
  );
// Integer micro-USD per million tokens, rounded up after the safety margin.
const usd = (idr: number) => Math.ceil((idr / rate) * 1e6 * margin);
const until = new Date(Date.now() + days * 86400000).toISOString();
const out: Record<string, object> = {};
for (const name of wanted) {
  const m = catalog.models.find((x) => x.name === name);
  if (!m) throw Error("Not in the public catalog: " + name);
  if (m.price_variable)
    throw Error(name + " has variable pricing. Choose a fixed-price model.");
  out[name] = {
    input: usd(m.input_idr_per_m),
    output: usd(m.output_idr_per_m),
    validUntil: until,
  };
}
console.log(JSON.stringify(out));
