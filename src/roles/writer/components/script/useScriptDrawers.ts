// src/roles/writer/components/script/useScriptDrawers.ts
import { useState } from 'react';

export type RightDrawer =
  | 'context'
  | 'bible'
  | 'comments'
  | 'versions'
  | 'changes'
  | 'consistency'
  | 'ai-draft'
  | 'ai-storyboard'
  | null;

export interface UseScriptDrawersOptions {
  initialRightDrawer?: RightDrawer;
}

export function useScriptDrawers(options: UseScriptDrawersOptions = {}) {
  const [activeRightDrawer, setActiveRightDrawer] = useState<RightDrawer>(
    options.initialRightDrawer ?? null,
  );

  const toggleRightDrawer = (drawer: NonNullable<RightDrawer>) => {
    setActiveRightDrawer((prev) => (prev === drawer ? null : drawer));
  };

  const closeRightDrawer = () => setActiveRightDrawer(null);

  return {
    activeRightDrawer,
    setActiveRightDrawer,
    toggleRightDrawer,
    closeRightDrawer,
  };
}
