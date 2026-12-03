import type { AppInfo } from "@/services/contracts/app";

/** Web adapter: no native bridge, so report browser-level information. */
export async function getWebAppInfo(): Promise<AppInfo> {
  return {
    name: "STOX",
    version: "web",
    os: typeof navigator !== "undefined" ? navigator.platform || "browser" : "browser",
    arch: "web",
    platform: "web",
  };
}
