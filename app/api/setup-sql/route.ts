import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Serves the setup migrations so the in-app setup card can copy them to the
 * clipboard: the workspace sync tables and the user auth tables/RPCs. Both files
 * are idempotent; the auth file also seeds the bootstrap administrator. The
 * files contain no secrets.
 */
const SETUP_FILES = [
  "supabase/migrations/202611300003_workspace_sync.sql",
  "supabase/migrations/202612030001_user_auth.sql",
];

export async function GET() {
  try {
    const parts = await Promise.all(
      SETUP_FILES.map((relative) =>
        readFile(path.join(process.cwd(), relative), "utf8")
      )
    );
    const sql = parts.join("\n\n-- ---- next setup migration ----\n\n");
    return new NextResponse(sql, {
      headers: {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      {
        error: "Setup SQL file not found.",
        paths: SETUP_FILES,
      },
      { status: 404 }
    );
  }
}
