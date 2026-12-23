// A stand-in for the Kilatin gateway: a price list and one obedient model.
import { createServer } from "node:http";

createServer(async (req, res) => {
  const send = (status, body) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
  if (req.url === "/api/models") {
    return send(200, { models: [["gpt-4o-mini", "GPT-4o Mini", 0.21, 0.84], ["other/large-model", "Large Model", 3, 15]].map(([name, label, input_usd_per_m, output_usd_per_m]) => ({ name, label, input_usd_per_m, output_usd_per_m, capabilities: ["chat"] })) });
  }
  if (req.headers.authorization !== "Bearer sk-kilat-good") return send(401, { error: { code: "invalid_api_key" } });
  let raw = "";
  for await (const part of req) raw += part;
  const { model, messages } = JSON.parse(raw);
  const [subject, ...body] = messages[1].content.replace(/<\/?draft>/g, "").trim().split("\n\n");
  send(200, { model, usage: { prompt_tokens: 300, completion_tokens: 200 }, choices: [{ message: { content: JSON.stringify({ subject, body: body.join("\n\n").replace("Hello", "Dear") }) } }] });
}).listen(8102, "127.0.0.1");
