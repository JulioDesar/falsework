import { CLI, loadContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { isPast } from "../core/phases.js";
import { heading, print, style } from "../core/ui.js";
import { applyTypescriptPreset, type PresetReport } from "../presets/typescript.js";
import type { ProjectContext } from "../core/context.js";

type PresetApplier = (context: ProjectContext, now: Date) => Promise<PresetReport>;

const PRESETS: Record<string, PresetApplier> = {
  typescript: applyTypescriptPreset,
};

export async function preset(directory: string, name: string | undefined, force: boolean): Promise<void> {
  const available = Object.keys(PRESETS).join(", ");
  const apply = name === undefined ? undefined : PRESETS[name.toLowerCase()];
  if (apply === undefined) {
    throw new FalseworkError(`Choose a preset: ${CLI} preset <name>. Available: ${available}`);
  }
  const context = await loadContext(directory);
  if (!isPast(context.state.stage, "architecture") && !force) {
    throw new FalseworkError(
      "Presets are applied in the foundation phase, after the stack is decided. Use --force to apply it anyway.",
    );
  }
  const report = await apply(context, new Date());
  heading(`Preset ${name} applied`);
  for (const file of report.created) {
    print(`  ${style.green("+")} ${file}`);
  }
  for (const file of report.skipped) {
    print(`  ${style.dim(`= ${file} (kept existing)`)}`);
  }
  heading("Next");
  for (const note of report.notes) {
    print(`  · ${note}`);
  }
}
