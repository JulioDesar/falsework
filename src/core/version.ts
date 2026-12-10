import { readFileSync, statSync } from "node:fs";

const PACKAGE_JSON = new URL("../../package.json", import.meta.url);
const CLI_FILE = new URL("../cli.js", import.meta.url);

interface PackageJson {
  name: string;
  version: string;
}

function readPackageJson(): PackageJson {
  return JSON.parse(readFileSync(PACKAGE_JSON, "utf8")) as PackageJson;
}

function readVersion(): string {
  return readPackageJson().version;
}

export const VERSION = readVersion();
export const PACKAGE_NAME = readPackageJson().name;
export const PACKAGE_SPEC = `${PACKAGE_NAME}@${VERSION}`;

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

export interface BuildFingerprint {
  version: string;
  builtAt: number;
}

function safely<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

export function currentBuild(): BuildFingerprint {
  return {
    version: safely(readVersion, VERSION),
    builtAt: safely(() => statSync(CLI_FILE).mtimeMs, 0),
  };
}

export function buildChanged(started: BuildFingerprint, now: BuildFingerprint): boolean {
  return started.version !== now.version || started.builtAt !== now.builtAt;
}
