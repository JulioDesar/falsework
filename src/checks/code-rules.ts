import { join } from "node:path";
import type { ProjectContext } from "../core/context.js";
import { listFiles, readText } from "../core/fs.js";
import { result, type CheckResult } from "./result.js";
import { scanSource, syntaxFor, type ScannedLine } from "./source-scanner.js";

const DIRECTIVE =
  /^\s*(!|eslint|@ts-|prettier-ignore|istanbul|c8 |v8 |biome-ignore|noqa|type:\s*ignore|pylint:|mypy:|go:|nolint|#region|#endregion|SPDX-License-Identifier|-\*-|@vitest-environment|@jest-environment|<reference)/;

const UNREFERENCED_TASK = /\b(TODO|FIXME|HACK|XXX)\b(?!\s*\((#\d+|[A-Z][A-Z0-9]+-\d+|https?:\/\/[^)\s]+)\))/;

const CODE_KEYWORD_LINE =
  /^(const|let|var|import|export|return|if|else|for|while|switch|function|class|def|async|await|from|package|public|private|protected|func|fn|val|try|catch|throw)\b.*[;{}()=:\]]\s*$/;

const CALL_LINE = /^[\w$.]+\s*\(.*\)\s*;?$/;
const ASSIGNMENT_LINE = /^[\w$.[\]"']+\s*(=|\+=|-=|:=)\s*(\S.*)$/;
const CLOSING_LINE = /^([})\]]+[;,]?|}\s*(else|catch|finally)\b.*)$/;
const PROSE_RUN = /[a-z]+\s+[a-z]+\s+[a-z]+/i;

export function looksLikeCode(comment: string): boolean {
  const text = comment.replace(/^\s*\*+\s?/, "").trim();
  if (text === "") {
    return false;
  }
  if (CODE_KEYWORD_LINE.test(text) || CALL_LINE.test(text) || CLOSING_LINE.test(text)) {
    return true;
  }
  const assignment = ASSIGNMENT_LINE.exec(text);
  if (assignment !== null) {
    return text.endsWith(";") || !PROSE_RUN.test(assignment[2] ?? "");
  }
  return /[;{]\s*$/.test(text) && /[=(]/.test(text);
}

function isDirective(comment: string): boolean {
  return DIRECTIVE.test(comment);
}

function meaningfulComment(line: ScannedLine): string | null {
  if (line.comment === null) {
    return null;
  }
  const text = line.comment.replace(/^\s*\*+\s?/, "").trim();
  if (text === "" || text === "/" || isDirective(text)) {
    return null;
  }
  return text;
}

export interface FileFindings {
  commentedCode: number[];
  unreferencedTasks: number[];
  commentLines: number;
  nonBlankLines: number;
  nonAsciiCode: number[];
}

export function analyzeSource(text: string, file: string): FileFindings | null {
  const syntax = syntaxFor(file);
  if (syntax === undefined) {
    return null;
  }
  const findings: FileFindings = {
    commentedCode: [],
    unreferencedTasks: [],
    commentLines: 0,
    nonBlankLines: 0,
    nonAsciiCode: [],
  };
  for (const line of scanSource(text, syntax)) {
    const comment = meaningfulComment(line);
    const hasCode = line.code.trim() !== "";
    if (hasCode || comment !== null) {
      findings.nonBlankLines += 1;
    }
    if (/\P{ASCII}/u.test(line.code)) {
      findings.nonAsciiCode.push(line.number);
    }
    if (comment === null) {
      continue;
    }
    findings.commentLines += 1;
    if (looksLikeCode(comment)) {
      findings.commentedCode.push(line.number);
    }
    if (UNREFERENCED_TASK.test(comment)) {
      findings.unreferencedTasks.push(line.number);
    }
  }
  return findings;
}

async function sourceFiles(context: ProjectContext): Promise<string[]> {
  const directories = [...context.manifest.paths.source, ...context.manifest.paths.tests];
  const nested = await Promise.all(
    directories.map(async (directory) =>
      (await listFiles(context.root, join(context.root, directory))).filter((file) => syntaxFor(file) !== undefined),
    ),
  );
  return [...new Set(nested.flat())].sort();
}

function lineList(lines: number[]): string {
  return lines.length > 5 ? `${lines.slice(0, 5).join(", ")}, ...` : lines.join(", ");
}

export async function checkCodeRules(context: ProjectContext): Promise<CheckResult[]> {
  const maxDensity = context.manifest.conventions.maxCommentDensity;
  const comments: string[] = [];
  const english: string[] = [];

  for (const file of await sourceFiles(context)) {
    if (/\P{ASCII}/u.test(file)) {
      english.push(`${file}: file name has non-ASCII characters`);
    }
    const findings = analyzeSource(await readText(join(context.root, file)), file);
    if (findings === null) {
      continue;
    }
    if (findings.commentedCode.length > 0) {
      comments.push(`${file}:${lineList(findings.commentedCode)}: commented-out code`);
    }
    if (findings.unreferencedTasks.length > 0) {
      comments.push(`${file}:${lineList(findings.unreferencedTasks)}: TODO/FIXME without issue reference`);
    }
    const density = findings.commentLines / Math.max(1, findings.nonBlankLines);
    if (findings.commentLines >= 3 && density > maxDensity) {
      comments.push(
        `${file}: ${Math.round(density * 100)}% of lines are comments (limit ${Math.round(maxDensity * 100)}%)`,
      );
    }
    if (findings.nonAsciiCode.length > 0) {
      english.push(`${file}:${lineList(findings.nonAsciiCode)}: non-ASCII characters outside strings and comments`);
    }
  }

  return [
    result("comments", "Comments explain why, not what", comments),
    result("english", "Identifiers and file names are ASCII/English", english),
  ];
}
