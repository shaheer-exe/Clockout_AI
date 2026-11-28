import type { NextConfig } from "next";

// STATIC_DEMO=1 builds the browser-only version that GitHub Pages serves (see scripts/build-static.mjs).
const staticDemo = process.env.STATIC_DEMO === "1";

const common: NextConfig = {
  devIndicators: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

const nextConfig: NextConfig = staticDemo
  ? {
      ...common,
      output: "export",
      trailingSlash: true,
      basePath: process.env.STATIC_BASE_PATH ?? "",
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_STATIC_DEMO: "1" },
    }
  : {
      ...common,
      cacheComponents: true,
      partialPrefetching: true,
      // Let phones on the local network load the dev server (the /phone page). Private IPv4 ranges only.
      allowedDevOrigins: ["192.168.*.*", "10.*.*.*", ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`)],
    };

export default nextConfig;
