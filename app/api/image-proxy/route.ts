import { NextRequest, NextResponse } from "next/server";

/**
 * Streams a remote product image through the app.
 *
 * Retail CDNs commonly reject requests that carry a localhost Referer, and many
 * record images are on hosts that cannot be allow-listed ahead of time, so the
 * Item Master previews and candidate thumbnails all read through here.
 */

const PRIVATE_HOST =
  /^(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i;

const ALLOWED_TYPES = /^image\/(jpeg|jpg|png|webp|gif|avif|bmp)\b/i;

export async function GET(request: NextRequest) {
  const target = (request.nextUrl.searchParams.get("url") ?? "").trim();
  if (!/^https?:\/\//i.test(target)) {
    return NextResponse.json({ error: "An http(s) image URL is required." }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return NextResponse.json({ error: "That image URL is not valid." }, { status: 400 });
  }
  if (PRIVATE_HOST.test(parsed.hostname)) {
    return NextResponse.json({ error: "That host is not allowed." }, { status: 400 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
        Referer: `${parsed.protocol}//${parsed.host}/`,
      },
      redirect: "follow",
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json(
        { error: `The image host returned ${upstream.status}.` },
        { status: 502 }
      );
    }

    const contentType = upstream.headers.get("content-type") ?? "";
    if (!ALLOWED_TYPES.test(contentType)) {
      return NextResponse.json(
        { error: "That URL did not return an image." },
        { status: 415 }
      );
    }

    return new Response(upstream.body, {
      headers: {
        "content-type": contentType.split(";")[0],
        "cache-control": "public, max-age=604800, immutable",
        "content-security-policy": "default-src 'none'; sandbox",
      },
    });
  } catch {
    return NextResponse.json({ error: "The image could not be loaded." }, { status: 504 });
  }
}
