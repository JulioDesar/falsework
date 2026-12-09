import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectContext } from "./context.js";
import { readTextIfExists, writeText } from "./fs.js";
import { FALSEWORK_DIR, type AgentTarget } from "./state.js";

export const PENDING_FILE = join(FALSEWORK_DIR, ".pending.json");

const APPROVAL_TTL_MS = 15 * 60 * 1000;
const YES = /^(sim|s|yes|y|confirmo|confirmar|confirm|pode|claro|ok)\b/i;
const NO = /^(nao|n|no|nope|cancelar|cancel)\b/i;

export type ReplySource = "submission" | "invocation";

interface PendingConfirmation {
  kind: "confirmation";
  action: string;
  question: string;
  approvedAt: string | null;
  baseline: string | null;
}

type Pending = PendingConfirmation;

export function labelled(message: string): string {
  return message.startsWith("Falsework") ? message : `Falsework: ${message}`;
}

export function usesChatReplies(targets: AgentTarget[]): boolean {
  return targets.includes("antigravity") || targets.includes("claude");
}

async function loadPending(root: string): Promise<Pending | null> {
  const text = await readTextIfExists(join(root, PENDING_FILE));
  if (text === null) {
    return null;
  }
  try {
    return JSON.parse(text) as Pending;
  } catch {
    return null;
  }
}

async function savePending(root: string, pending: Pending): Promise<void> {
  await writeText(join(root, PENDING_FILE), `${JSON.stringify(pending, null, 2)}\n`);
}

async function clearPending(root: string): Promise<void> {
  await rm(join(root, PENDING_FILE), { force: true });
}

function digest(text: string): string {
  return createHash("sha256").update(text.trim()).digest("hex");
}

function normalize(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").trim();
}

function ask(question: string): string {
  return `Ask the human this question, word for word, and add nothing else: "${question}"`;
}

export async function consumeChatApproval(root: string, action: string, now: Date): Promise<boolean> {
  const pending = await loadPending(root);
  const approved =
    pending !== null &&
    pending.action === action &&
    pending.approvedAt !== null &&
    now.getTime() - Date.parse(pending.approvedAt) < APPROVAL_TTL_MS;
  if (approved) {
    await clearPending(root);
  }
  return approved;
}

export async function askChatConfirmation(root: string, action: string, question: string): Promise<string> {
  await savePending(root, { kind: "confirmation", action, question, approvedAt: null, baseline: null });
  return [
    ask(`${question} (sim/não)`),
    "Falsework reads the human's reply directly. When they confirm, call the same tool again.",
  ].join("\n");
}

async function confirmationReply(root: string, pending: PendingConfirmation, text: string, now: Date): Promise<string> {
  const tool = pending.action.split(":")[0] ?? pending.action;
  const reply = normalize(text);
  if (YES.test(reply)) {
    pending.approvedAt = now.toISOString();
    await savePending(root, pending);
    return `The human confirmed. Call the \`${tool}\` tool again now to finish.`;
  }
  if (NO.test(reply)) {
    await clearPending(root);
    return "The human declined. Do not ask again unless they bring it up.";
  }
  await savePending(root, pending);
  return `The reply was not a clear yes or no. ${ask(`${pending.question} (sim/não)`)}`;
}

function waitingForReply(pending: Pending | null): pending is Pending {
  return pending !== null && pending.approvedAt === null;
}

async function isNewReply(root: string, pending: Pending, current: string, source: ReplySource): Promise<boolean> {
  if (source === "submission") {
    return true;
  }
  if (pending.baseline === null) {
    await savePending(root, { ...pending, baseline: current });
    return false;
  }
  return pending.baseline !== current;
}

export async function handleHumanReply(
  context: ProjectContext,
  message: string,
  source: ReplySource,
  now = new Date(),
): Promise<string | null> {
  const pending = await loadPending(context.root);
  const text = message.trim();
  if (!waitingForReply(pending) || text === "") {
    return null;
  }
  const current = digest(text);
  if (!(await isNewReply(context.root, pending, current, source))) {
    return null;
  }
  pending.baseline = current;
  return confirmationReply(context.root, pending, text, now);
}
