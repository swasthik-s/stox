import { invoke } from "@tauri-apps/api/core";
import type { AppInfo } from "@/services/contracts/app";

/** Calls the real Rust `get_app_info` command. */
export async function getDesktopAppInfo(): Promise<AppInfo> {
  return invoke<AppInfo>("get_app_info");
}
