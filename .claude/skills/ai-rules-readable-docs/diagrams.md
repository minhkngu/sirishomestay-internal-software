<!-- Managed by ai-rules. Do not edit; overwritten on sync. -->
# Diagram patterns (inline SVG)

Every diagram is an inline `<svg class="diagram" viewBox="...">` inside a `<figure>` with a
`<figcaption>`. Colors come only from the template's `.d-*` classes, so light and dark both work.
The arrow marker is defined once per page (first diagram's `<defs>`), then reused with
`marker-end="url(#arrow)"`.

Sizing: width of the viewBox 640 to 900. Box text 14px: allow about 8px per character, so a
160px box holds about 18 characters. Two lines of text: two `<text>` 18px apart. Keep 30px or
more between boxes so arrows are visible.

## Which diagram for which content

| Content in the .md | Diagram |
|---|---|
| Steps that happen in order, a pipeline, a request path | Flow (in template.html) |
| Parts of a system and who calls whom | Boxes + arrows, top to bottom |
| Layers (UI, service, data) | Stacked layers |
| Phases, milestones, a schedule | Timeline |
| A choice with branches (if X then A else B) | Decision |
| Before / after, current / proposed | Two columns side by side |
| States and what moves between them | Boxes in a row or ring, labeled arrows |

## Stacked layers

```html
<svg class="diagram" viewBox="0 0 640 200" role="img" aria-label="Three layers">
  <rect class="d-box-accent" x="20" y="10"  width="600" height="50" rx="10"/>
  <text class="d-text" x="320" y="40" text-anchor="middle">Giao diện</text>
  <rect class="d-box" x="20" y="75"  width="600" height="50" rx="10"/>
  <text class="d-text" x="320" y="105" text-anchor="middle">Dịch vụ</text>
  <rect class="d-box-ok" x="20" y="140" width="600" height="50" rx="10"/>
  <text class="d-text" x="320" y="170" text-anchor="middle">Dữ liệu</text>
</svg>
```

## Timeline

```html
<svg class="diagram" viewBox="0 0 700 110" role="img" aria-label="Timeline of three phases">
  <path class="d-line" d="M30,50 L670,50"/>
  <circle class="d-box-ok" cx="80" cy="50" r="10"/>
  <text class="d-text" x="80" y="85" text-anchor="middle">Giai đoạn 1</text>
  <text class="d-label" x="80" y="30" text-anchor="middle">Th1</text>
  <circle class="d-box-accent" cx="350" cy="50" r="10"/>
  <text class="d-text" x="350" y="85" text-anchor="middle">Giai đoạn 2</text>
  <text class="d-label" x="350" y="30" text-anchor="middle">Th3</text>
  <circle class="d-box" cx="620" cy="50" r="10"/>
  <text class="d-text" x="620" y="85" text-anchor="middle">Giai đoạn 3</text>
  <text class="d-label" x="620" y="30" text-anchor="middle">Th6</text>
</svg>
```

Done phases use `d-box-ok`, the current one `d-box-accent`, future ones `d-box`.

## Decision

```html
<svg class="diagram" viewBox="0 0 640 220" role="img" aria-label="Decision with two branches">
  <polygon class="d-box-warn" points="320,10 420,60 320,110 220,60"/>
  <text class="d-text" x="320" y="65" text-anchor="middle">Có lỗi?</text>
  <rect class="d-box-bad" x="60" y="150" width="180" height="56" rx="10"/>
  <text class="d-text" x="150" y="183" text-anchor="middle">Dừng, báo lại</text>
  <rect class="d-box-ok" x="400" y="150" width="180" height="56" rx="10"/>
  <text class="d-text" x="490" y="183" text-anchor="middle">Đi tiếp</text>
  <path class="d-line" d="M240,60 L150,60 L150,148" marker-end="url(#arrow)"/>
  <path class="d-line" d="M400,60 L490,60 L490,148" marker-end="url(#arrow)"/>
  <text class="d-label" x="190" y="52" text-anchor="middle">có</text>
  <text class="d-label" x="450" y="52" text-anchor="middle">không</text>
</svg>
```

## Before / after

Use two `.card` blocks in a `.cards` grid, or two columns of boxes in one SVG with a dashed
divider (`d-line-dash`) and a heading `d-label` above each column.

## Checks for every diagram

- Every arrow ends at the edge of a box, not inside text.
- No text overflows its box (count characters against the width).
- The caption says what to notice, not what the shapes are.
- `aria-label` names what the diagram shows.
