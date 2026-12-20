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
] as const;
export const request = z
  .object({
    requestId: id,
    prompt: z.string().trim().min(1).max(8000),
    kind: z.enum(kinds).default("auto"),
    mode: z.enum(["auto", "economy", "expert"]).default("auto"),
    project: id.nullable().default(null),
    attachment: z.string().max(32000).nullable().default(null),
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
export const automation = z
  .object({
    agent: id,
    when: z.iso.datetime(),
    zone: z.string().min(1).max(80),
  })
  .strict();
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
};
