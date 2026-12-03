import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const repoRoot = fileURLToPath(new URL(".", import.meta.url));

/**
 * Desktop frontend entry (Phase 1).
 *
 * Renders the shared STOX shell in a Vite build loaded by Tauri. The web app
 * keeps `next build`; this config only serves `desktop/`.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, repoRoot, "");
  return {
    root: path.resolve(repoRoot, "desktop"),
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { "@": repoRoot },
    },
    define: {
      // The shared Supabase client reads Next-style public variables; inline the
      // same values for the desktop bundle so the shared code stays unchanged.
      "process.env.NEXT_PUBLIC_SUPABASE_URL": JSON.stringify(
        env.NEXT_PUBLIC_SUPABASE_URL ?? ""
      ),
      "process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
        env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ""
      ),
      "process.env.NEXT_PUBLIC_STOX_WORKSPACE": JSON.stringify(
        env.NEXT_PUBLIC_STOX_WORKSPACE ?? ""
      ),
    },
    server: {
      host: "127.0.0.1",
      port: 1420,
      strictPort: true,
      fs: { allow: [repoRoot] },
    },
    build: {
      outDir: path.resolve(repoRoot, "desktop-dist"),
      emptyOutDir: true,
    },
  };
});
