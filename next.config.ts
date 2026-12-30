import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Reuse recently visited dynamic pages during navigation. Mutations still
  // refresh the router, and the cache is scoped to the browser session.
  experimental: { staleTimes: { dynamic: 120, static: 120 } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
