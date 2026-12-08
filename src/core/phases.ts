export const PHASES = ["discovery", "architecture", "foundation", "hardening", "delivery", "release"] as const;

export type PhaseId = (typeof PHASES)[number];
export type Stage = PhaseId | "complete";

export const PROFILES = ["prototype", "production", "regulated"] as const;
export type Profile = (typeof PROFILES)[number];

export interface PhaseDefinition {
  id: PhaseId;
  title: string;
  goal: string;
}

export const PHASE_DEFINITIONS: Record<PhaseId, PhaseDefinition> = {
  discovery: {
    id: "discovery",
    title: "Discovery",
    goal: "Agree on the problem, the users, the data and what is out of scope.",
  },
  architecture: {
    id: "architecture",
    title: "Architecture",
    goal: "Choose the stack and the structure, and record every decision as an ADR.",
  },
  foundation: {
    id: "foundation",
    title: "Foundation",
    goal: "Set up tooling, CI, tests and configuration before any feature code.",
  },
  hardening: {
    id: "hardening",
    title: "Hardening",
    goal: "Put authentication, authorization, validation and data safety in place.",
  },
  delivery: {
    id: "delivery",
    title: "Delivery",
    goal: "Build features in small, tested slices that the human understands.",
  },
  release: {
    id: "release",
    title: "Release",
    goal: "Make the system deployable, observable and recoverable.",
  },
};

export function isProfile(value: string): value is Profile {
  return (PROFILES as readonly string[]).includes(value);
}

export function isStage(value: string): value is Stage {
  return value === "complete" || (PHASES as readonly string[]).includes(value);
}

export function phasesFor(profile: Profile): PhaseId[] {
  if (profile === "prototype") {
    return ["discovery", "architecture", "foundation", "delivery"];
  }
  return [...PHASES];
}

function stageRank(stage: Stage): number {
  return stage === "complete" ? PHASES.length : PHASES.indexOf(stage);
}

export function isPast(current: Stage, phase: PhaseId): boolean {
  return stageRank(current) > stageRank(phase);
}

export function nextStage(current: Stage, profile: Profile): Stage {
  if (current === "complete") {
    return "complete";
  }
  const sequence = phasesFor(profile);
  const position = sequence.indexOf(current);
  return sequence[position + 1] ?? "complete";
}
