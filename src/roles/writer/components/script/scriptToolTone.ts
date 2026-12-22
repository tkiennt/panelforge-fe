/** One accent per script tool, shared by its toolbar tab and the icon tile of its drawer. */
export const SCRIPT_TOOL_TONE = {
  context: {
    icon: 'text-blue-700',
    active: 'bg-blue-50 text-blue-800 hover:bg-blue-50',
    tile: 'bg-blue-600',
  },
  bible: {
    icon: 'text-violet-700',
    active: 'bg-violet-50 text-violet-800 hover:bg-violet-50',
    tile: 'bg-violet-600',
  },
  comments: {
    icon: 'text-rose-700',
    active: 'bg-rose-50 text-rose-800 hover:bg-rose-50',
  },
  changes: {
    icon: 'text-amber-700',
    active: 'bg-amber-50 text-amber-900 hover:bg-amber-50',
    tile: 'bg-amber-700',
  },
  versions: {
    icon: 'text-emerald-700',
    active: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-50',
    tile: 'bg-emerald-700',
  },
} as const;

export const SCRIPT_TOOL_TILE =
  'grid size-8 shrink-0 place-items-center rounded-lg text-white [&_svg]:size-4';
