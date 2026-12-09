import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { askChatConfirmation, consumeChatApproval, usesChatReplies } from "../core/chat-steps.js";
import { loadContext, type ProjectContext } from "../core/context.js";
import { FalseworkError } from "../core/errors.js";
import { advance } from "./advance.js";
import { eject } from "./eject.js";
import { HumanInputPending, inProject, PROJECT, SLICE_NAME, type ProjectInput } from "./mcp-shared.js";
import { slice } from "./slice.js";

const HUMAN_WAIT_MS = 60 * 60 * 1000;

const NO_CONFIRMATION =
  "This client cannot show confirmation forms and has no Falsework chat hooks, so the human confirms in a terminal:";

class FormClosedError extends FalseworkError {}

class HumanForms {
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
}

interface ConfirmationRoute {
  forms: HumanForms;
  context: ProjectContext;
  action: string;
  terminalCommand: string;
}

function humanConfirmation({ forms, context, action, terminalCommand }: ConfirmationRoute) {
  return async (message: string): Promise<boolean> => {
    if (await consumeChatApproval(context.root, action, new Date())) {
      return true;
    }
    const chat = usesChatReplies(context.state.agentTargets);
    if (forms.available) {
      try {
        return await forms.confirm(message);
      } catch (error) {
        if (!(error instanceof FormClosedError) || !chat) {
          throw error;
        }
      }
    }
    if (!chat) {
      throw new FalseworkError(`${NO_CONFIRMATION} \`${terminalCommand}\``);
    }
    throw new HumanInputPending(await askChatConfirmation(context.root, action, message));
  };
}

export function registerHumanTools(server: McpServer, start: string): void {
  const forms = new HumanForms(server);
  const route = async (directory: string, action: string, terminalCommand: string) => ({
    forms,
    context: await loadContext(directory),
    action,
    terminalCommand,
  });

  server.registerTool(
    "advance",
    {
      title: "Advance the phase (human confirms)",
      description: "Checks the exit criteria and runs the project's commands, then asks the human to confirm the move.",
      inputSchema: PROJECT,
    },
    inProject(server, start, async (directory) =>
      advance({
        directory,
        runCommands: true,
        confirm: humanConfirmation(await route(directory, "advance", "falsework advance")),
      }),
    ),
  );
  server.registerTool(
    "slice_merge",
    {
      title: "Merge a slice (human confirms)",
      description: "Verifies the slice, shows the human the change and merges it only if they confirm.",
      inputSchema: SLICE_NAME,
    },
    inProject(server, start, async (directory, input: ProjectInput & { name: string }) =>
      slice({
        directory,
        action: "finish",
        name: input.name,
        merge: true,
        runCommands: true,
        confirm: humanConfirmation(
          await route(directory, `slice_merge:${input.name}`, `falsework slice finish ${input.name} --merge`),
        ),
      }),
    ),
  );
  server.registerTool(
    "eject",
    {
      title: "Remove the falsework (human confirms)",
      description: "After the last phase, asks the human to confirm, then removes the falsework.",
      inputSchema: PROJECT,
    },
    inProject(server, start, async (directory) =>
      eject({
        directory,
        force: false,
        confirm: humanConfirmation(await route(directory, "eject", "falsework eject")),
      }),
    ),
  );
}
