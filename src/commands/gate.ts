import { CLI, loadContext } from "../core/context.js";
import { runGate } from "../core/gates.js";
import type { Prompter } from "../core/prompt.js";
import { print, style } from "../core/ui.js";

export async function gate(directory: string, prompter: Prompter, now = new Date()): Promise<void> {
  const context = await loadContext(directory);
  if (context.state.stage === "complete") {
    print(
      `All phase gates are done. The final gate runs during eject (${style.cyan("eject")} tool or ${style.cyan(`${CLI} eject`)}).`,
    );
    return;
  }
  const file = await runGate(context, context.state.stage, prompter, now);
  print();
  print(`${style.green("✓")} Gate passed. Answers saved in ${file}.`);
  print(`  Next: advance the phase (${style.cyan("advance")} tool in the chat, or ${style.cyan(`${CLI} advance`)}).`);
}
