import { resolve } from "node:path";
import { loadManifest, type Manifest } from "./manifest.js";
import { loadState, type State } from "./state.js";

export const CLI = "npx @falsework/cli";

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
