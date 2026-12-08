export type CheckStatus = "pass" | "fail" | "pending" | "skip";

export interface CheckResult {
  id: string;
  title: string;
  status: CheckStatus;
  details: string[];
}

const MAX_DETAILS = 20;

function limit(details: string[]): string[] {
  if (details.length <= MAX_DETAILS) {
    return details;
  }
  return [...details.slice(0, MAX_DETAILS), `...and ${details.length - MAX_DETAILS} more`];
}

export function result(id: string, title: string, problems: string[], failStatus: CheckStatus = "fail"): CheckResult {
  return {
    id,
    title,
    status: problems.length === 0 ? "pass" : failStatus,
    details: limit(problems),
  };
}

export function skipped(id: string, title: string, reason: string): CheckResult {
  return { id, title, status: "skip", details: [reason] };
}

export function hasFailures(results: CheckResult[]): boolean {
  return results.some((entry) => entry.status === "fail" || entry.status === "pending");
}
