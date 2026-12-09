import { resolve } from "node:path";
import { CLI_ENTRY, isPublishedInstall } from "./agent-hooks.js";
import { loadManifest, type Manifest } from "./manifest.js";
import { loadState, type State } from "./state.js";
import { VERSION } from "./version.js";

export const CLI = isPublishedInstall() ? `npx --yes @falsework/cli@${VERSION}` : `node "${CLI_ENTRY}"`;

export interface ProjectContext {
  root: string;
  manifest: Manifest;
  manifestIssues: string[];
  state: State;
}

export async function loadContext(directory: string): Promise<ProjectContext> {
  const root = resolve(directory);
  const state = await loadState(root);
  const { manifest, issues } = await loadManifest(root);
  return { root, manifest, manifestIssues: issues, state };
}
