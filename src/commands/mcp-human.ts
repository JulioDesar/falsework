import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { askChatConfirmation, consumeChatApproval, startChatGate, usesChatReplies } from "../core/chat-steps.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { runGate, type GateId } from "../core/gates.js";
import type { Prompter } from "../core/prompt.js";
import { print } from "../core/ui.js";
import { advance } from "./advance.js";
import { eject } from "./eject.js";
import { gate } from "./gate.js";
import { HumanInputPending, inProject, PROJECT, SLICE_NAME, type ProjectInput } from "./mcp-shared.js";
import { slice } from "./slice.js";

const HUMAN_WAIT_MS = 60 * 60 * 1000;

const NO_FORMS =
  "This client cannot show forms and has no Falsework chat hooks, so this step cannot run from the chat. Ask the human to run it in a terminal:";

class FormClosedError extends FalseworkError {}

export class HumanForms {
  constructor(private readonly server: McpServer) {}

  get available(): boolean {
    return this.server.server.getClientCapabilities()?.elicitation !== undefined;
  }

  async confirm(message: string): Promise<boolean> {
    const result = await this.server.server.elicitInput(
      {
        message,
        requestedSchema: {
          type: "object",
          properties: { confirm: { type: "boolean", title: "Confirm", description: "Check to confirm." } },
          required: ["confirm"],
        },
      },
      { timeout: HUMAN_WAIT_MS },
    );
    if (result.action !== "accept") {
      throw new FormClosedError("The confirmation form was closed.");
    }
    return result.content?.confirm === true;
  }

  async text(message: string): Promise<string> {
    const result = await this.server.server.elicitInput(
      {
        message,
        requestedSchema: {
          type: "object",
          properties: {
            answer: { type: "string", title: "Your answer", description: "In your own words. Any language is fine." },
          },
          required: ["answer"],
        },
      },
      { timeout: HUMAN_WAIT_MS },
    );
    if (result.action !== "accept") {
      throw new FormClosedError("The human closed the form. Nothing was saved.");
    }
    return String(result.content?.answer ?? "");
  }

  prompter(): Prompter {
    return {
      interactive: true,
      ask: (question) => this.text(question),
      answer: (question, feedback) => this.text(feedback === null ? question : `${feedback}\n\n${question}`),
      close: () => undefined,
    };
  }
}

interface HumanRoute<T> {
  forms: HumanForms;
  context: ProjectContext;
  terminalCommand: string;
  viaForm: () => Promise<T>;
  viaChat: () => Promise<string>;
}

async function viaFormOrChat<T>({ forms, context, terminalCommand, viaForm, viaChat }: HumanRoute<T>): Promise<T> {
  const chat = usesChatReplies(context.state.agentTargets);
  if (forms.available) {
    try {
      return await viaForm();
    } catch (error) {
      if (!(error instanceof FormClosedError) || !chat) {
        throw error;
      }
    }
  }
  if (!chat) {
    throw new FalseworkError(`${NO_FORMS} \`${terminalCommand}\``);
  }
  throw new HumanInputPending(await viaChat());
}

function askGate(
  forms: HumanForms,
  context: ProjectContext,
  gateId: GateId,
  terminalCommand: string,
): Promise<unknown> {
  return viaFormOrChat({
    forms,
    context,
    terminalCommand,
    viaForm: () => runGate(context, gateId, forms.prompter(), new Date()),
    viaChat: () => startChatGate(context, gateId),
  });
}

function humanConfirmation(
  forms: HumanForms,
  context: ProjectContext,
  action: string,
  terminalCommand: string,
): (message: string) => Promise<boolean> {
  return async (message) => {
    if (await consumeChatApproval(context.root, action, new Date())) {
      return true;
    }
    return viaFormOrChat({
      forms,
      context,
      terminalCommand,
      viaForm: () => forms.confirm(message),
      viaChat: () => askChatConfirmation(context.root, action, message),
    });
  };
}

function registerGateTools(server: McpServer, forms: HumanForms, start: string): void {
  server.registerTool(
    "gate",
    {
      title: "Comprehension gate (human)",
      description:
        "Asks the human the gate questions of the current phase, in a form or in the chat. The human answers in their own words. Never suggest answers.",
      inputSchema: PROJECT,
    },
    inProject(server, start, async (directory) => {
      const context = await loadContext(directory);
      if (context.state.stage === "complete") {
        return gate(directory, forms.prompter());
      }
      await askGate(forms, context, context.state.stage, "falsework gate");
      print(`Gate passed. Next: advance the phase with the \`advance\` tool.`);
      return 0;
    }),
  );
  registerEjectTool(server, forms, start);
}

function registerConfirmationTools(server: McpServer, forms: HumanForms, start: string): void {
  server.registerTool(
    "advance",
    {
      title: "Advance the phase (human confirms)",
      description: "Runs the exit criteria and the project's commands, then asks the human to confirm the move.",
      inputSchema: PROJECT,
    },
    inProject(server, start, async (directory) => {
      const context = await loadContext(directory);
      return advance({
        directory,
        runCommands: true,
        confirm: humanConfirmation(forms, context, "advance", "falsework advance"),
      });
    }),
  );
  server.registerTool(
    "slice_merge",
    {
      title: "Merge a slice (human confirms)",
      description: "Verifies the slice, shows the human the change and merges it only if they confirm.",
      inputSchema: SLICE_NAME,
    },
    inProject(server, start, async (directory, input: ProjectInput & { name: string }) => {
      const context = await loadContext(directory);
      return slice({
        directory,
        action: "finish",
        name: input.name,
        merge: true,
        runCommands: true,
        confirm: humanConfirmation(
          forms,
          context,
          `slice_merge:${input.name}`,
          `falsework slice finish ${input.name} --merge`,
        ),
      });
    }),
  );
}

function registerEjectTool(server: McpServer, forms: HumanForms, start: string): void {
  server.registerTool(
    "eject",
    {
      title: "Remove the falsework (human)",
      description: "Asks the human the final gate questions, then removes the falsework.",
      inputSchema: PROJECT,
    },
    inProject(server, start, async (directory) => {
      const context = await loadContext(directory);
      if (context.state.stage === "complete" && context.state.gates.graduation === undefined) {
        await askGate(forms, context, "graduation", "falsework eject");
      }
      return eject({ directory, force: false }, forms.prompter());
    }),
  );
}

export function registerHumanTools(server: McpServer, start: string): void {
  const forms = new HumanForms(server);
  registerGateTools(server, forms, start);
  registerConfirmationTools(server, forms, start);
}
