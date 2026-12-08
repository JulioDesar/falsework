export interface PackageManager {
  name: string;
  install: string;
  frozenInstall: string;
  setupSteps: string[];
  run: (script: string) => string;
}

const SETUP_NODE = ["      - uses: actions/setup-node@v4", "        with:", "          node-version: 22"];

const MANAGERS: Record<string, PackageManager> = {
  npm: {
    name: "npm",
    install: "npm install",
    frozenInstall: "npm ci",
    setupSteps: SETUP_NODE,
    run: (script) => (script === "test" ? "npm test" : `npm run ${script}`),
  },
  pnpm: {
    name: "pnpm",
    install: "pnpm install",
    frozenInstall: "pnpm install --frozen-lockfile",
    setupSteps: ["      - uses: pnpm/action-setup@v4", ...SETUP_NODE],
    run: (script) => `pnpm ${script}`,
  },
  yarn: {
    name: "yarn",
    install: "yarn install",
    frozenInstall: "yarn install --immutable",
    setupSteps: [...SETUP_NODE, "      - run: corepack enable"],
    run: (script) => `yarn ${script}`,
  },
  bun: {
    name: "bun",
    install: "bun install",
    frozenInstall: "bun install --frozen-lockfile",
    setupSteps: ["      - uses: oven-sh/setup-bun@v2"],
    run: (script) => `bun run ${script}`,
  },
};

export function packageManager(declared: string | undefined): PackageManager {
  const key = (declared ?? "").split("@")[0]?.trim().toLowerCase() ?? "";
  return MANAGERS[key] ?? (MANAGERS.npm as PackageManager);
}

export function renderCiWorkflow(manager: PackageManager): string {
  const steps = ["lint", "typecheck", "test", "build", "format:check", "spell"].map(
    (script) => `      - run: ${manager.run(script)}`,
  );
  return [
    "name: ci",
    "",
    "on:",
    "  push:",
    "  pull_request:",
    "",
    "permissions:",
    "  contents: read",
    "",
    "jobs:",
    "  verify:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@v4",
    ...manager.setupSteps,
    `      - run: ${manager.frozenInstall}`,
    ...steps,
    "",
  ].join("\n");
}
