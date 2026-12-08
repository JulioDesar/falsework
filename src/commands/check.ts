import { exitCriteria } from "../checks/exit-criteria.js";
import { runInvariants } from "../checks/invariants.js";
import type { CheckResult } from "../checks/result.js";
import { loadContext } from "../core/context.js";
import { heading, print, style } from "../core/ui.js";
import { printResults } from "./report.js";

export interface CheckOptions {
  directory: string;
  json: boolean;
  exit: boolean;
}

export async function check(options: CheckOptions): Promise<number> {
  const context = await loadContext(options.directory);
  const invariants = await runInvariants(context);
  const criteria: CheckResult[] =
    options.exit && context.state.stage !== "complete"
      ? await exitCriteria(context, context.state.stage, { runCommands: false })
      : [];
  const failed = invariants.some((entry) => entry.status === "fail");

  if (options.json) {
    print(
      JSON.stringify({ stage: context.state.stage, ok: !failed, rules: invariants, exitCriteria: criteria }, null, 2),
    );
    return failed ? 1 : 0;
  }

  heading(`Rules · phase ${context.state.stage}`);
  printResults(invariants);
  if (criteria.length > 0) {
    heading("Exit criteria");
    printResults(criteria);
  }
  print();
  print(failed ? style.red("Rules violated.") : style.green("All rules pass."));
  return failed ? 1 : 0;
}
