import { AsyncLocalStorage } from "node:async_hooks";

const colorEnabled = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;
const capture = new AsyncLocalStorage<string[]>();
let defaultStream: NodeJS.WritableStream = process.stdout;

function paint(code: number, reset: number): (text: string) => string {
  return (text) => (colorEnabled ? `\u001b[${code}m${text}\u001b[${reset}m` : text);
}

export const style = {
  bold: paint(1, 22),
  dim: paint(2, 22),
  red: paint(31, 39),
  green: paint(32, 39),
  yellow: paint(33, 39),
  cyan: paint(36, 39),
};

export function useStandardErrorForOutput(): void {
  defaultStream = process.stderr;
}

export function print(line = ""): void {
  const buffer = capture.getStore();
  if (buffer === undefined) {
    defaultStream.write(`${line}\n`);
    return;
  }
  buffer.push(line);
}

export function printError(line: string): void {
  process.stderr.write(`${style.red("error")} ${line}\n`);
}

export function heading(text: string): void {
  print();
  print(style.bold(text));
}

export async function captureOutput<T>(action: () => Promise<T>): Promise<{ value: T; output: string }> {
  const buffer: string[] = [];
  const value = await capture.run(buffer, action);
  return { value, output: buffer.join("\n").trim() };
}
