import { createInterface } from "node:readline/promises";
import { FalseworkError } from "./errors.js";

export interface Prompter {
  readonly interactive: boolean;
  ask(question: string, defaultValue?: string): Promise<string>;
  answer?(question: string, feedback: string | null): Promise<string>;
  close(): void;
}

function cancelled(error: unknown): never {
  if (error instanceof Error && error.name === "AbortError") {
    throw new FalseworkError("Cancelled. Nothing was saved.", 130);
  }
  throw error;
}

export function createTerminalPrompter(): Prompter {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return {
    interactive: Boolean(process.stdin.isTTY),
    async ask(question, defaultValue) {
      const suffix = defaultValue === undefined ? "" : ` (${defaultValue})`;
      const answer = (await terminal.question(`${question}${suffix} `).catch(cancelled)).trim();
      return answer === "" && defaultValue !== undefined ? defaultValue : answer;
    },
    close() {
      terminal.close();
    },
  };
}

export async function choose<T extends string>(
  prompter: Prompter,
  question: string,
  options: readonly T[],
  defaultValue: T,
): Promise<T> {
  for (;;) {
    const answer = await prompter.ask(`${question} [${options.join("/")}]`, defaultValue);
    const match = options.find((option) => option === answer.toLowerCase());
    if (match !== undefined) {
      return match;
    }
  }
}
