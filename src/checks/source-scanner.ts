import { extname } from "node:path";

export interface CommentSyntax {
  line: string[];
  block?: [string, string];
  quotes: string[];
}

const C_LIKE: CommentSyntax = { line: ["//"], block: ["/*", "*/"], quotes: ['"', "'", "`"] };
const HASH: CommentSyntax = { line: ["#"], quotes: ['"', "'"] };
const PYTHON: CommentSyntax = { line: ["#"], quotes: ['"""', "'''", '"', "'"] };
const DASH: CommentSyntax = { line: ["--"], quotes: ["'"] };
const PHP: CommentSyntax = { line: ["//", "#"], block: ["/*", "*/"], quotes: ['"', "'"] };

const SYNTAX_BY_EXTENSION: Record<string, CommentSyntax> = {
  ".ts": C_LIKE,
  ".tsx": C_LIKE,
  ".mts": C_LIKE,
  ".cts": C_LIKE,
  ".js": C_LIKE,
  ".jsx": C_LIKE,
  ".mjs": C_LIKE,
  ".cjs": C_LIKE,
  ".java": C_LIKE,
  ".kt": C_LIKE,
  ".kts": C_LIKE,
  ".scala": C_LIKE,
  ".go": C_LIKE,
  ".rs": C_LIKE,
  ".c": C_LIKE,
  ".h": C_LIKE,
  ".cpp": C_LIKE,
  ".hpp": C_LIKE,
  ".cs": C_LIKE,
  ".swift": C_LIKE,
  ".dart": C_LIKE,
  ".vue": C_LIKE,
  ".svelte": C_LIKE,
  ".php": PHP,
  ".py": PYTHON,
  ".rb": HASH,
  ".sh": HASH,
  ".ex": HASH,
  ".exs": HASH,
  ".r": HASH,
  ".sql": DASH,
  ".lua": DASH,
};

export function syntaxFor(file: string): CommentSyntax | undefined {
  return SYNTAX_BY_EXTENSION[extname(file).toLowerCase()];
}

export interface ScannedLine {
  number: number;
  code: string;
  comment: string | null;
}

interface ScanState {
  inBlock: boolean;
  quote: string | null;
}

interface LineCursor {
  text: string;
  index: number;
  code: string;
  comment: string | null;
}

function appendComment(cursor: LineCursor, text: string): void {
  cursor.comment = cursor.comment === null ? text : `${cursor.comment} ${text}`;
}

function consumeBlock(cursor: LineCursor, syntax: CommentSyntax, state: ScanState): void {
  const end = syntax.block?.[1] ?? "";
  const closing = cursor.text.indexOf(end, cursor.index);
  if (closing === -1) {
    appendComment(cursor, cursor.text.slice(cursor.index));
    cursor.index = cursor.text.length;
    return;
  }
  appendComment(cursor, cursor.text.slice(cursor.index, closing));
  cursor.index = closing + end.length;
  state.inBlock = false;
}

function consumeString(cursor: LineCursor, state: ScanState): void {
  const quote = state.quote ?? "";
  if (cursor.text[cursor.index] === "\\") {
    cursor.index += 2;
    return;
  }
  if (cursor.text.startsWith(quote, cursor.index)) {
    cursor.index += quote.length;
    cursor.code += quote;
    state.quote = null;
    return;
  }
  cursor.index += 1;
}

function consumeCode(cursor: LineCursor, syntax: CommentSyntax, state: ScanState): void {
  const lineMarker = syntax.line.find((marker) => cursor.text.startsWith(marker, cursor.index));
  if (lineMarker !== undefined) {
    appendComment(cursor, cursor.text.slice(cursor.index + lineMarker.length));
    cursor.index = cursor.text.length;
    return;
  }
  if (syntax.block !== undefined && cursor.text.startsWith(syntax.block[0], cursor.index)) {
    state.inBlock = true;
    cursor.comment ??= "";
    cursor.index += syntax.block[0].length;
    return;
  }
  const quote = syntax.quotes.find((candidate) => cursor.text.startsWith(candidate, cursor.index));
  if (quote !== undefined) {
    state.quote = quote;
    cursor.code += quote;
    cursor.index += quote.length;
    return;
  }
  cursor.code += cursor.text[cursor.index] ?? "";
  cursor.index += 1;
}

function scanLine(text: string, number: number, syntax: CommentSyntax, state: ScanState): ScannedLine {
  const cursor: LineCursor = { text, index: 0, code: "", comment: state.inBlock ? "" : null };
  while (cursor.index < text.length) {
    if (state.inBlock) {
      consumeBlock(cursor, syntax, state);
    } else if (state.quote !== null) {
      consumeString(cursor, state);
    } else {
      consumeCode(cursor, syntax, state);
    }
  }
  if (state.quote !== null && state.quote.length === 1 && state.quote !== "`") {
    state.quote = null;
  }
  return { number, code: cursor.code, comment: cursor.comment };
}

export function scanSource(text: string, syntax: CommentSyntax): ScannedLine[] {
  const state: ScanState = { inBlock: false, quote: null };
  return text.split(/\r?\n/).map((line, index) => scanLine(line, index + 1, syntax, state));
}
