import { readFileSync, writeFileSync } from "node:fs";
const tokens = JSON.parse(readFileSync("design/tokens.json", "utf8"));
const entries = Object.entries;
const render = (template, fn) =>
  entries(tokens)
    .map(([name, values]) =>
      template(
        name,
        entries(values)
          .map(([k, v]) => fn(k, v))
          .join("\n"),
      ),
    )
    .join("\n") + "\n";
writeFileSync(
  "app/tokens.css",
  render(
    (name, items) =>
      (name === "light" ? ":root" : "[data-theme=dark]") +
      "{color-scheme:" +
      name +
      ";\n" +
      items +
      "\n}",
    (k, v) => "--" + k + ":#" + v + ";",
  ),
);
writeFileSync(
  "mobile/lib/tokens.dart",
  "import 'package:material_ui/material_ui.dart';\n" +
    render(
      (name, items) =>
        "const " + name + " = <String,Color>{\n" + items + "\n};",
      (k, v) => "  '" + k + "': Color(0xFF" + v + "),",
    ),
);
writeFileSync(
  "watch/Tokens.swift",
  "import SwiftUI\n" +
    render(
      (name, items) =>
        "enum " +
        name[0].toUpperCase() +
        name.slice(1) +
        " {\n" +
        items +
        "\n}",
      (k, v) =>
        "  static let " +
        k +
        " = Color(" +
        ["red", "green", "blue"]
          .map(
            (c, i) =>
              c + ": " + parseInt(v.slice(i * 2, i * 2 + 2), 16) + "/255.0",
          )
          .join(", ") +
        ")",
    ),
);
