import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Node-only packages loaded with native require instead of being bundled (mongodb is on Next's default list).
  // The demo data is read from disk at run time (demo mode), so ship it with every route.
  outputFileTracingIncludes: { "/**": ["./seed-data/**/*"] },
  serverExternalPackages: ["mongodb-memory-server", "mongodb-memory-server-core"],
  turbopack: {
    // The portal is its own project (its own repo and lockfile), even when cloned inside the app folder.
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
