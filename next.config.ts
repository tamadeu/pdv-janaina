import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // As migrações são lidas do disco quando o servidor sobe.
  outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
