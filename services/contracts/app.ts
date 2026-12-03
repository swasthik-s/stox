export type PlatformKind = "web" | "desktop";

/** UI feature-availability flags. Never an authorization mechanism. */
export type PlatformCapabilities = {
  localDatabase: boolean;
  nativePrinting: boolean;
  serialDevices: boolean;
  usbDevices: boolean;
  localFileSystem: boolean;
  offlineOperations: boolean;
  backgroundSync: boolean;
};

export type AppInfo = {
  name: string;
  version: string;
  os: string;
  arch: string;
  platform: PlatformKind;
};

/** Mirrors the Rust error contract for later phases. */
export type CommandError = {
  code: string;
  message: string;
  retryable: boolean;
  correlationId: string;
};

export type JobAccepted = {
  jobId: string;
  state: "queued" | "running";
};
