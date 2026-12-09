import { exitCriteria } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import { CLI, loadContext } from "../core/context.js";
import { PHASE_DEFINITIONS, phasesFor, isPast } from "../core/phases.js";
import { heading, print, style } from "../core/ui.js";
import { printResults } from "./report.js";

export async function status(directory: string): Promise<void> {
  const context = await loadContext(directory);
  const { state, manifest } = context;

  heading(`${manifest.name} · ${state.profile}${state.adopted ? " · adopted" : ""}`);
  const track = phasesFor(state.profile).map((phase) => {
    const title = PHASE_DEFINITIONS[phase].title;
    if (state.stage === phase) {
      return style.cyan(style.bold(`▶ ${title}`));
    }
    return isPast(state.stage, phase) ? style.green(`✓ ${title}`) : style.dim(`· ${title}`);
  });
  print(`  ${track.join("  ")}`);

  const failures = (await runInvariants(context)).filter((entry) => entry.status === "fail");
  if (failures.length > 0) {
    heading("Rule violations (CI fails)");
    printResults(failures);
  }

  if (state.stage === "complete") {
    heading("All phases complete");
    print(
      `  Remove the falsework with the ${style.cyan("eject")} tool or ${style.cyan(`${CLI} eject`)}. The human answers a final gate first.`,
    );
    return;
  }

  const phase = PHASE_DEFINITIONS[state.stage];
  heading(`Current phase: ${phase.title}`);
  print(`  ${phase.goal}`);
  print(`  ${style.dim(`Guide: .falsework/phases/${phase.id}.md`)}`);

  heading("Exit criteria");
  const criteria = await exitCriteria(context, state.stage, { runCommands: false });
  printResults(criteria);

  const open = criteria.filter((entry) => entry.status === "pending");
  print();
  if (open.length === 0 && failures.length === 0) {
    print(`  Ready. The human confirms with the ${style.cyan("advance")} tool or ${style.cyan(`${CLI} advance`)}.`);
  } else if (open.length === 1 && open[0]?.id === `gate:${phase.id}`) {
    print(
      `  Only the gate is left. The human answers it with the ${style.cyan("gate")} tool or ${style.cyan(`${CLI} gate`)}.`,
    );
  } else {
    print(`  ${open.length + failures.length} item(s) open.`);
  }
}
