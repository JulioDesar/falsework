import type { CheckResult, CheckStatus } from "../checks/result.js";
import { print, style } from "../core/ui.js";

const ICONS: Record<CheckStatus, string> = {
  pass: style.green("✓"),
  fail: style.red("✗"),
  pending: style.yellow("○"),
  skip: style.dim("–"),
};

export function printResults(results: CheckResult[], showPassingDetails = false): void {
  for (const entry of results) {
    print(`  ${ICONS[entry.status]} ${entry.status === "skip" ? style.dim(entry.title) : entry.title}`);
    if (entry.status === "pass" && !showPassingDetails) {
      continue;
    }
    for (const detail of entry.details) {
      print(`      ${style.dim(detail)}`);
    }
  }
}
