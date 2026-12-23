import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

export default [{ ignores: [".next/**", "next-env.d.ts", "public/sw.js"] }, ...next, ...ts,
  // Signing in or out and changing the workspace start the app afresh, so that
  // nothing of the previous person or workspace stays in memory.
  { rules: { "@next/next/no-location-assign-relative-destination": "off", "import/no-anonymous-default-export": "off" } }];
