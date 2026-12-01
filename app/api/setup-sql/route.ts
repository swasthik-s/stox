import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Serves the workspace sync migration so the in-app setup card can copy it to
 * the clipboard. The file contains no secrets.
 */
export async function GET() {
  const file = path.join(
    process.cwd(),
    "supabase",
    "migrations",
    "202611300003_workspace_sync.sql"
  );

  try {
    const sql = await readFile(file, "utf8");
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
        path: "supabase/migrations/202611300003_workspace_sync.sql",
      },
      { status: 404 }
    );
  }
}
