import { z } from "zod";
export const id = z.uuid();
export const kinds = [
  "auto",
  "checklist",
  "notes",
  "poster",
  "video",
  "website",
  "table",
  "brief",
  "recap",
] as const;
// Office staff. Each role answers through the metered AI gateway with its own brief.
export const roles = ["it", "cs", "marketing", "qa", "office", "dev"] as const;
export const request = z
  .object({
    requestId: id,
    prompt: z.string().trim().min(1).max(8000),
    kind: z.enum(kinds).default("auto"),
    mode: z.enum(["auto", "economy", "expert"]).default("auto"),
    project: id.nullable().default(null),
    attachment: z.string().max(32000).nullable().default(null),
    role: z.enum(roles).nullable().default(null),
    // A completed task whose text results the staff member works from.
    source: id.nullable().default(null),
  })
  .strict();
export const project = z
  .object({ name: z.string().trim().min(1).max(80) })
  .strict();
export const memory = z
  .object({
    note: z.string().trim().min(1).max(500),
    project: id.nullable().default(null),
  })
  .strict();
export const agent = z
  .object({
    name: project.shape.name,
    objective: z.string().trim().min(1).max(300),
    instructions: z.string().trim().min(1).max(600),
    tool: z.enum(["checklist", "notes", "poster", "website", "table"]),
    test: z.string().trim().min(1).max(500),
    scope: z.literal("none"),
    budget: z.literal(0),
  })
  .strict();
export const repeats = ["once", "daily", "weekdays", "weekly"] as const;
export const routines = ["brief", "recap"] as const;
// A schedule runs either an approved agent version or a built-in, read-only routine.
export const automation = z
  .object({
    agent: id.optional(),
    routine: z.enum(routines).optional(),
    when: z.iso.datetime(),
    zone: z.string().min(1).max(80),
    repeat: z.enum(repeats).default("once"),
    language: z.enum(["en", "id"]).default("en"),
  })
  .strict()
  .refine((s) => !s.agent !== !s.routine, {
    message: "Choose an agent or a routine",
  });
export const collections = {
  projects: project,
  memory,
  agents: agent,
  automations: automation,
};
export type Task = {
  id: string;
  prompt: string;
  kind: string;
  state: string;
  detail: string;
  created: string;
  project: string | null;
  mode: string;
  attachment?: string | null;
  role?: (typeof roles)[number] | null;
  source?: string | null;
  pinned?: boolean;
  // What the owner should check in an AI answer before using it.
  review?: { kind: "link" | "price" | "contact"; value: string }[] | null;
};
export type FileInfo = {
  id: string;
  name: string;
  task: string;
  created: string;
  mime: string;
};
export type Entry = {
  id: string;
  version: number;
  data: {
    name?: string;
    note?: string;
    project?: string | null;
    active?: boolean;
    agent?: string;
    error?: string;
    when?: string;
    zone?: string;
    run?: string;
    routine?: string;
    repeat?: string;
    last?: string;
    count?: number;
    example?: string[];
  } & Partial<z.infer<typeof agent>>;
};
export type Snapshot = {
  tasks: Task[];
  files: FileInfo[];
  projects: Entry[];
  memory: Entry[];
  agents: Entry[];
  automations: Entry[];
  usage: { spent: number; held: number; limit: number };
  // AI cost this month per staff role; "" is Devanira itself.
  byStaff: { role: string; cost: number; requests: number }[];
  profileSet: boolean;
  devices: { id: string; data: { label: string; endpoint: string } }[];
  push?: string | null;
  gateway?: {
    open: boolean;
    reasons: string[];
    model: string;
    maxOutput: number;
    taskCap: number;
    smart: string;
    backup: string;
    dailyCap: number;
    settlement: "reported" | "hold";
    models: string[];
  };
};
