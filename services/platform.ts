import { isTauri } from "@tauri-apps/api/core";
import type { AppInfo, PlatformCapabilities, PlatformKind } from "@/services/contracts/app";
import { getDesktopAppInfo } from "@/services/desktop/app-service";
import { getWebAppInfo } from "@/services/web/app-service";

/** True when the UI is running inside the Tauri shell. */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && isTauri();
}

export function platformKind(): PlatformKind {
  return isDesktop() ? "desktop" : "web";
}

/**
 * Capabilities are feature-availability signals for the UI. They are not
 * authorization: every privileged operation is checked again in Rust or on the
 * server in later phases.
 */
export function getPlatformCapabilities(): PlatformCapabilities {
  const desktop = isDesktop();
  return {
    localDatabase: true, // IndexedDB replica exists on both surfaces
    nativePrinting: desktop,
    serialDevices: desktop,
    usbDevices: desktop,
    localFileSystem: desktop,
    offlineOperations: true,
    backgroundSync: true,
  };
}

export async function loadAppInfo(): Promise<AppInfo> {
  return isDesktop() ? getDesktopAppInfo() : getWebAppInfo();
}
