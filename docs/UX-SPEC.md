# Quiet Intelligence design system

One interface for people who want work finished, not a control room. Tokens live in `design/tokens.json`; `npm run brand` writes CSS, Dart and Swift. Do not type colours into components.

## Rules

- **Surfaces** are flat. Borders separate groups; only the composer has a light shadow. No gradients, glow or glass.
- **Shape:** 8 px for controls, 12 px for cards and dialogs, full round only for the send button and avatar.
- **Controls** have a visible border (`control`, at least 3:1), a 44 px target (40 px for filter chips) and a 3 px focus ring.
- **Type:** headings 2.1 rem, sections 1.5 rem, body 1 rem, captions 0.8 rem. Inputs never drop under 16 px, so iPhones do not zoom.
- **Text contrast** is 4.5:1 or better in both themes and is tested with axe.
- **Icons** are Lucide at one stroke weight. Icon-only buttons have a title and an accessible name.

## Simple and Advanced

Simple shows Home, Office, Tasks, Files and Settings. Advanced adds Projects, Agents, Studio, Automations and Usage. A new workspace starts Simple; one with existing work starts Advanced. Hidden pages stay reachable by link and search.

## Patterns

- **Search everywhere:** Ctrl or Cmd+K finds pages, tasks, results, projects, memory, agents and archive, or starts a task with the typed text.
- **Cost before sending:** when AI is on, the composer shows the most the request can cost.
- **Check before use:** links, prices, percentages and contacts that were not in the request are listed above an AI answer. This does not mean they are wrong, or that the rest is right.
- **Deleting:** always asks first. Memory and future schedules can be undone. Erasing the workspace needs a typed word.
- **Errors** say what happened and the next step. Drafts survive errors and lost connections.
- **Data saver** loads pictures and video on request and checks progress less often.

## Layout

Below 600 px: one column with four bottom destinations. From 656 px: task list beside the result. From 1024 px: a sidebar that can be hidden. The Flutter app adapts to hinges and tablets.

## Not verified

TalkBack, VoiceOver, NVDA, Safari, physical foldables and tablets, and usability with real customers.
