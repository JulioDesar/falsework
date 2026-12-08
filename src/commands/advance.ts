import { exitCriteria } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import { hasFailures } from "../checks/result.js";
import { CLI, loadContext } from "../core/context.js";
import { nextStage, PHASE_DEFINITIONS } from "../core/phases.js";
import { saveState } from "../core/state.js";
import { heading, print, style } from "../core/ui.js";
import { printResults } from "./report.js";

export interface AdvanceOptions {
  directory: string;
  runCommands: boolean;
}

export async function advance(options: AdvanceOptions, now = new Date()): Promise<number> {
  const context = await loadContext(options.directory);
  const { state } = context;
  if (state.stage === "complete") {
    print(`All phases are complete. Run ${style.cyan(`${CLI} eject`)}.`);
    return 0;
  }

  const current = PHASE_DEFINITIONS[state.stage];
  if (options.runCommands) {
    print(style.dim("Running project commands..."));
  }
  const results = [
    ...(await runInvariants(context)),
    ...(await exitCriteria(context, state.stage, { runCommands: options.runCommands })),
  ];
  if (hasFailures(results)) {
    heading(`Cannot leave ${current.title} yet`);
    printResults(results.filter((entry) => entry.status === "fail" || entry.status === "pending"));
    return 1;
  }

  state.stage = nextStage(state.stage, state.profile);
  state.history.push({ stage: state.stage, enteredAt: now.toISOString() });
  await saveState(context.root, state);

  heading(`${style.green("✓")} ${current.title} complete`);
  if (state.stage === "complete") {
    print(`  Every phase is done. Run ${style.cyan(`${CLI} eject`)} to remove the falsework.`);
    return 0;
  }
  const next = PHASE_DEFINITIONS[state.stage];
  print(`  Now in ${style.bold(next.title)}: ${next.goal}`);
  print(`  Tell your agent: ${style.cyan(`"We are in the ${next.id} phase. Read .falsework/phases/${next.id}.md."`)}`);
  return 0;
}
