import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Product images are returned by the public Open *Facts databases.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "images.openfoodfacts.org" },
      { protocol: "https", hostname: "images.openbeautyfacts.org" },
      { protocol: "https", hostname: "images.openpetfoodfacts.org" },
      { protocol: "https", hostname: "images.openproductsfacts.org" },
    ],
  },
  // Ensure the in-app "Copy setup SQL" action can read the migration on
  // serverless deployments (Vercel).
  outputFileTracingIncludes: {
    "/api/setup-sql": [
      "./supabase/migrations/202611300003_workspace_sync.sql",
      "./supabase/migrations/202612030001_user_auth.sql",
    ],
  },
};

export default nextConfig;
