import { isDesktop } from "@/services/platform";

/**
 * Routes a remote image through the app so host Referer rules cannot block it.
 *
 * The proxy is a Next.js API route, which the packaged desktop app does not
 * serve, so there the original https URL is used directly instead of a request
 * that would come back as an HTML page.
 */
export function proxiedImageUrl(url: string | null | undefined): string | undefined {
  if (!url || !/^https?:\/\//i.test(url)) return undefined;
  if (isDesktop()) return url;
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}
