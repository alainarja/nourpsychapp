import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Node-only packages loaded with native require instead of being bundled (mongodb is on Next's default list).
  serverExternalPackages: ["mongodb-memory-server", "mongodb-memory-server-core"],
  turbopack: {
    // The portal is its own project inside the app repo (each has a lockfile).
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
