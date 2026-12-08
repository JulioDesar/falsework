const colorEnabled = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;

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

export function print(line = ""): void {
  process.stdout.write(`${line}\n`);
}

export function printError(line: string): void {
  process.stderr.write(`${style.red("error")} ${line}\n`);
}

export function heading(text: string): void {
  print();
  print(style.bold(text));
}
