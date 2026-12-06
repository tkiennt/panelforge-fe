# Shared UI Primitives (`src/shared/ui`)

Single source of truth for all frontend UI primitives in PanelForge.

## Core Principles (OCP & Theme Invariants)

1. **Extend via OCP only:** Add optional props with sensible defaults so existing consumers keep 100% backward compatibility. Never rename or remove existing props or change default styling.
2. **Preserve Sidebar Theme (`--sb-*`):** Components rendered inside `.pf-sidebar` (e.g. `SearchInput tone='sidebar'`) must use `--sb-*` CSS variables and never override sidebar theme with fixed colors like `bg-white`.
3. **Token-based Colors (QĐ-3 Light/Dark Mode):** Always use `--studio-*` semantic tokens (`bg-studio-paper-pure`, `bg-studio-paper-warm`, `text-studio-ink`, `border-studio-line-soft`, etc.) and `surfaceToneTokens`. Never hardcode `bg-white` or hex classes (`bg-[#...]`, `text-[#...]`, `border-[#...]`), except on comic page/artwork canvases (`.pf-paper-light`) which must stay white.
4. **Overlays:** Use `Modal` for centered workflows, `Drawer` for side panels, `ConfirmDialog` for confirmations, `Alert` for inline feedback, and `Toast` via `ToastContext`. Do not add new `fixed inset-0` overlays.

## Primitive Catalog

| Primitive | Role & Key Props | Notes |
| :--- | :--- | :--- |
| `PageHeader` | Page/card/toolbar header (`variant: 'page' \| 'card' \| 'toolbar'`, `icon`, `media`, `eyebrow`, `title`, `description`, `actions`, `as`/`headingLevel`) | Use instead of raw `<h1>` in `roles/*` |
| `SectionHeader` | Section heading (`eyebrow`, `title`, `count`, `actions`, `level`/`as`) | Renders `<h2>` + `CountChip` |
| `Card`, `CardHeader`, `CardBody`, `Panel` | Card container (`tone`, `featured`, `padding`, `radius`, `interactive`) | `Panel` composes `Card` + `CardHeader` |
| `Badge`, `StatusBadge`, `StatusPill`, `PhasePill` | Semantic status pills (`tone`, `appearance: 'soft' \| 'solid'`, `size: 'sm' \| 'md'`, `dot`) | Backed by `surfaceToneTokens` |
| `Button`, `IconButton` | Actions & icon controls (`variant`, `size: 'xs' \| 'sm' \| 'md'`, `loading`, `leadingIcon`, `trailingIcon`) | `IconButton` supports `xs` + `toolbar` |
| `Field`, `Input`, `Textarea`, `Select`, `SearchInput`, `MemberSelect` | Accessible form controls (`tone?: 'default' \| 'sidebar'` on `SearchInput`) | Includes error state & `aria-invalid` |
| `Tabs`, `SegTabs` | Keyboard-navigable tablists sharing `useTabListKeyboard` | See selection rule below |
| `DataTable` | Styled `<table>` wrapper (`density: 'compact' \| 'default'`, `minWidth`) | Use instead of raw `<table>` |
| `Spinner`, `Skeleton`, `EmptyState`, `ProgressBar`, `CountChip`, `AvatarInitials` | Feedback & indicators (`size`, `tone`, `extractInitials`) | Respects `prefers-reduced-motion` |
| `Modal`, `Drawer`, `ConfirmDialog`, `Alert`, `Toast` | Overlays & feedback | Focus trap, Escape, scroll lock |

## Selection Rules

### `Tabs` vs `SegTabs` (QĐ-2)
- **`Tabs` (underline):** Use to divide distinct **content areas/sections** of a page (e.g., Library tabs, Inspector tabs, Review side-panel tabs).
- **`SegTabs` (segmented pill):** Use to switch **view modes, filters, or time ranges** over the same dataset (e.g., `All / Needs Review / Scheduled`, `30d / 90d / 12m`, `Paste / Upload`).

### Chart Suites (QĐ-4)
- **`src/shared/ui/charts/` (Recharts):** Use for **time-series and revenue analytics** (`TrendCard`, `StatBarChart`, `StatLineChart`).
- **`src/shared/ui/dashboard/` (SVG):** Use for **production stage status & workload** (`StageStackBar`, `PhaseBar`, `HBarList`, `BarChart`, `StackedBarChart`, `GanttTimeline`).
