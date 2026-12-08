import { createAdr } from "../core/adr.js";
import { loadContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { print, style } from "../core/ui.js";

export async function adr(
  directory: string,
  title: string | undefined,
  dependencies: string | undefined,
): Promise<void> {
  if (title === undefined || title.trim() === "") {
    throw new FalseworkError('Give the decision a title: falsework adr "Use PostgreSQL"');
  }
  const context = await loadContext(directory);
  const names = (dependencies ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  const file = await createAdr(
    context.root,
    { title: title.trim(), status: "proposed", dependencies: names },
    new Date(),
  );
  print(`${style.green("+")} ${file}`);
  print(style.dim("  Fill every section. Set status: accepted only after the human agrees."));
}
