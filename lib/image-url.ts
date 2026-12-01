/** Routes a remote image through the app so host Referer rules cannot block it. */
export function proxiedImageUrl(url: string | null | undefined): string | undefined {
  if (!url || !/^https?:\/\//i.test(url)) return undefined;
  return `/api/image-proxy?url=${encodeURIComponent(url)}`;
}
