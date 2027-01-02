/** One accent per script tool, shared by its toolbar tab and the icon tile of its drawer. */
export const SCRIPT_TOOL_TONE = {
  context: {
    icon: 'text-studio-info',
    active: 'bg-studio-info-soft text-studio-info hover:bg-studio-info-soft',
    tile: 'bg-studio-info',
  },
  bible: {
    icon: 'text-studio-ai',
    active: 'bg-studio-ai-soft text-studio-ai hover:bg-studio-ai-soft',
    tile: 'bg-studio-ai',
  },
  comments: {
    icon: 'text-studio-danger',
    active: 'bg-studio-danger-soft text-studio-danger hover:bg-studio-danger-soft',
  },
  changes: {
    icon: 'text-studio-warning',
    active: 'bg-studio-warning-soft text-studio-warning hover:bg-studio-warning-soft',
    tile: 'bg-studio-warning',
  },
  versions: {
    icon: 'text-studio-success',
    active: 'bg-studio-mint-soft text-studio-success hover:bg-studio-mint-soft',
    tile: 'bg-studio-success',
  },
} as const;

export const SCRIPT_TOOL_TILE =
  'grid size-8 shrink-0 place-items-center rounded-lg text-studio-paper-pure [&_svg]:size-4';
