import { createHash } from "node:crypto";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectContext } from "./context.js";
import { readTextIfExists, writeText } from "./fs.js";
import { GATES, MAX_ATTEMPTS, saveGate, validateAnswer, type GateId } from "./gates.js";
import { FALSEWORK_DIR, type AgentTarget } from "./state.js";

export const PENDING_FILE = join(FALSEWORK_DIR, "gates", ".pending.json");

const APPROVAL_TTL_MS = 15 * 60 * 1000;
const CANCEL = /^(cancel|cancelar|parar|stop)[.!]*$/i;
const YES = /^(sim|s|yes|y|confirmo|confirmar|confirm|pode|claro|ok)\b/i;
const NO = /^(nao|n|no|nope|cancelar|cancel)\b/i;

export type ReplySource = "submission" | "invocation";

interface PendingGate {
  kind: "gate";
  gate: GateId;
  index: number;
  attempts: number;
  answers: string[];
  baseline: string | null;
}

interface PendingConfirmation {
  kind: "confirmation";
  action: string;
  question: string;
  approvedAt: string | null;
  baseline: string | null;
}

type Pending = PendingGate | PendingConfirmation;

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

export async function startChatGate(context: ProjectContext, gate: GateId): Promise<string> {
  await savePending(context.root, { kind: "gate", gate, index: 0, attempts: 0, answers: [], baseline: null });
  const first = GATES[gate][0]?.prompt ?? "";
  return [
    `Falsework started the ${gate} gate in the chat. Falsework reads the human's next messages directly; you do not.`,
    "Do not answer, suggest, rephrase or hint. The human can reply `cancelar` to stop, or start a message with `?` to ask you something first.",
    ask(first),
  ].join("\n");
}

export async function consumeChatApproval(root: string, action: string, now: Date): Promise<boolean> {
  const pending = await loadPending(root);
  const approved =
    pending?.kind === "confirmation" &&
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

async function gateReply(context: ProjectContext, pending: PendingGate, text: string, now: Date): Promise<string> {
  const questions = GATES[pending.gate];
  const question = questions[pending.index];
  if (question === undefined || CANCEL.test(normalize(text))) {
    await clearPending(context.root);
    return "The human cancelled the gate. Nothing was saved. Do not start it again unless they ask.";
  }
  if (text.startsWith("?")) {
    await savePending(context.root, pending);
    return `The human asked something before answering. Reply briefly without suggesting what to answer. Then: ${ask(question.prompt)}`;
  }
  const problem = validateAnswer(question, text, context);
  if (problem !== null) {
    pending.attempts += 1;
    if (pending.attempts >= MAX_ATTEMPTS) {
      await clearPending(context.root);
      return "The gate was not passed after three attempts. Nothing was saved. Suggest the human review the project docs and try again later.";
    }
    await savePending(context.root, pending);
    return `Falsework did not accept the answer: ${problem} ${ask(question.prompt)}`;
  }
  pending.answers.push(text);
  pending.index += 1;
  pending.attempts = 0;
  const next = questions[pending.index];
  if (next !== undefined) {
    await savePending(context.root, pending);
    return `Falsework recorded the answer. ${ask(next.prompt)}`;
  }
  await clearPending(context.root);
  const file = await saveGate(context, pending.gate, pending.answers, now);
  return `The human passed the ${pending.gate} gate; answers saved in ${file}. Tell them, and offer the next step.`;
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
  return pending !== null && !(pending.kind === "confirmation" && pending.approvedAt !== null);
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
  return pending.kind === "gate"
    ? gateReply(context, pending, text, now)
    : confirmationReply(context.root, pending, text, now);
}
