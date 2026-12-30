import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Reuse recently visited dynamic pages during navigation. Mutations still
  // refresh the router, and the cache is scoped to the browser session.
  experimental: { staleTimes: { dynamic: 30, static: 60 } },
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
