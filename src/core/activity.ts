import { join } from "node:path";
import { FALSEWORK_DIR } from "./state.js";
import { readTextIfExists, writeText } from "./fs.js";

export const ACTIVITY_FILE = join(FALSEWORK_DIR, ".activity.json");

export type Activity = Record<string, string>;

export async function readActivity(root: string): Promise<Activity> {
  try {
    return JSON.parse((await readTextIfExists(join(root, ACTIVITY_FILE))) ?? "{}") as Activity;
  } catch {
    return {};
  }
}

export async function recordActivity(root: string, key: string, now = new Date()): Promise<void> {
  try {
    const activity = await readActivity(root);
    activity[key] = now.toISOString();
    await writeText(join(root, ACTIVITY_FILE), `${JSON.stringify(activity, null, 2)}\n`);
  } catch {
    return;
  }
}
