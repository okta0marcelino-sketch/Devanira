import type { NextConfig } from "next";

// nginx sends /v1 to the API. API_URL does the same without nginx, for
// development and the browser tests.
const api = process.env.API_URL;
const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: import.meta.dirname,
  poweredByHeader: false,
  rewrites: async () => (api ? [{ source: "/v1/:path*", destination: `${api}/v1/:path*` }] : []),
};
export default config;
