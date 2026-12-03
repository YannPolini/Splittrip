import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // Vinext checks multipart POSTs against this limit before dispatching to API routes.
  // Leave room for the form envelope around a 15 MB receipt photo.
  experimental: { serverActions: { bodySizeLimit: "16mb" } },
};

export default nextConfig;
