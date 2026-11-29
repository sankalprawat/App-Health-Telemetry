import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const FRONTEND_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_ORIGIN = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8100"
).replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  turbopack: {
    root: FRONTEND_DIR,
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${BACKEND_ORIGIN}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
