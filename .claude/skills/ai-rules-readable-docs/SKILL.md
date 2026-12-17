---
name: ai-rules-readable-docs
description: Use when creating or editing a Markdown document meant for a person to read (spec, plan, design doc, report, trial or meeting notes, review, proposal, idea), including a draft not yet approved, or when a hook says a .md file has no matching .html, a stale one, or one missing from the docs hub.
---
<!-- Managed by ai-rules. Do not edit; overwritten on sync. -->

# Readable docs: a short page a person reads instead of the long .md

People lose focus in thousands of words of Markdown. Each human-facing `name.md` gets a
`name.html` beside it: a short summary page that shows what a person needs to understand and
decide, with diagrams and tables instead of paragraphs. The `.md` stays the full source for
detail. All pages of a project are linked from one hub page, grouped by goal.

## When: at once, before approval

A person pictures a problem or an idea far faster from diagrams than from Markdown, and they need
that most while they are still deciding. So the page is made first, not as a reward for approval.

- Make the page in the same turn as the `.md`, then ask for review or approval, and give the page
  path with the question.
- Drafts, proposals and unconfirmed ideas get a page. Status pill: `pill warn`, "waiting for
  approval" in the page's language (Vietnamese: "Chờ duyệt"), on the page and its hub line.
- When the user decides, update the pill and the page in that same turn.
- Another skill that says "ask the user to review the spec or plan" (brainstorming, writing-plans)
  does not change this: page first, then the question.

| Thought | Reality |
|---|---|
| "It is only a draft, it may change" | The page helps the user decide what to change. Make it, edit it later. |
| "I will make the page after approval" | Then they approve without having seen the picture. Make it now. |
| "The user only asked to read the .md" | Give both paths. |

## Which files

| Gets an .html | Never gets one |
|---|---|
| Specs, plans, design docs, reports, trial notes, reviews, proposals, meeting notes, any `.md` written for a person, short ones too | Files for tools and AI: `README*`, `CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `SKILL.md`, `MEMORY.md`, `rules.md`, `prompt.md`, `*.prompt.md`, `known-issues.md` |
| | Anything under `.claude/`, `memory/`, `rules/`, `skills/`, `prompts/`, `.github/`, `node_modules/` |
| | A file that carries the "Managed by ai-rules" marker, or has a line `<!-- no-html -->` |

## The page: short above all

The page answers, in this order, and stops:

1. **Header**: kind (Spec, Plan, Report...), title, one-sentence lede, date, status pill, and the
   nav bar: link to the hub, links to the other pages of the same group.
2. **Summary box**: 3 to 5 bullets. A reader who stops here knows the goal, the result or
   decision, and what is asked of them.
3. **At most 5 sections**, each one point with one visual: a diagram, a table, steps, cards or
   a callout. A design, plan or idea with a flow, structure or before/after has at least one diagram. Section heading states the point ("Hook nhắc khi .html cũ", not "Hook").
   Text per section: at most 2 sentences around the visual.
4. **Footer**: link to the `.md` for the full detail, and the update date.

Limits: reads in 2 minutes or less; about 400 words of visible text at most, whatever the length
of the `.md`. Leave out what a reader does not need to understand or decide: code, file-by-file
steps, test commands, raw logs. They stay in the `.md`, which the footer links.
A plan of 50 tasks becomes a table of its phases or task names with status, not the steps.

| Content in the .md | Form on the page |
|---|---|
| Steps, flow, architecture, states, timeline, branches | Inline SVG diagram (`diagrams.md`) |
| 3+ items with the same attributes (options, tasks, risks, results) | Table, with `.pill ok/warn/bad` for status |
| Key numbers (only real ones from the `.md`) | `.stats` cards |
| Ordered actions for the reader | `ol.steps` |
| 2 to 4 options or parts side by side | `.cards` |
| A decision, risk, blocker or open question | `.callout` (`ok`, `warn`, `bad`) |

Start from `.claude/skills/ai-rules-readable-docs/template.html`: copy it, delete its top comment, fill the
REPLACE blocks, delete the blocks you do not use. Same language as the `.md`; set `<html lang>`.

## Hub and groups

- The hub is `docs/index.html` at the project root (create it from `hub-template.html` in the same folder). If a
  `docs/index.html` already exists for something else, ask the user where the hub goes.
- Every page is listed in the hub with `href` = its path relative to `docs/` (for example
  `superpowers/specs/x.html`, `../spike/RESULT.html`), a one-line summary, kind, status and date.
- The hub groups pages by goal: a spec, its plan and its trial notes share one group (for
  example "Phase 1: kết nối"). Newest group first. Put the group name in the page's
  `<meta name="doc-group">` too.
- Each page's nav bar links to the hub and to every other page of its group. When a page is
  added to a group, add the link to the nav bar of the other pages of that group as well.
- A hook checks that each page is listed in the hub and reminds you when it is not.

## Sync

- `docs/x/name.md` gets `docs/x/name.html`, same folder, same base name.
- Every time the `.md` changes, update the `.html` in the same turn, and its hub line if the
  summary or status changed. Small change: edit only the matching part.
- The `.html` holds nothing that is not in the `.md`. New facts go into the `.md` first.
- Commit the `.md`, its `.html` and the hub together.

## Hard rules for the file

- One self-contained file: CSS inline, diagrams as inline `<svg>`. No CDN, web fonts, remote
  images, network scripts, or Mermaid (it needs a downloaded library).
- Colors only through the template's CSS variables and `.d-*` classes, so dark mode works.
- `<meta name="source-md">` and `<meta name="doc-group">` stay in the head.

## Check before reporting

1. Open the page and the hub (browser pane, or `start name.html`): diagrams render, no text
   overflows a box, every nav and hub link opens the right page.
2. `grep -nE '(src|href)="https?://' name.html` finds nothing, except links meant for the reader.
3. Every number, name and decision on the page appears in the `.md`.
4. Tell the user the hub path, and the page path.

## Common mistakes

| Mistake | Instead |
|---|---|
| The `.md` retold section by section | Summary, then at most 5 points with one visual each |
| Long `<details>` blocks holding the rest of the `.md` | Link to the `.md` in the footer |
| Page made but missing from the hub or its group's nav bars | Add the hub line and the nav links in the same turn |
| `.md` updated, `.html` left as it was | Update the `.html` in the same turn |
| Diagram as ASCII art, or fixed hex colors in the SVG | Inline SVG with `.d-*` classes |
