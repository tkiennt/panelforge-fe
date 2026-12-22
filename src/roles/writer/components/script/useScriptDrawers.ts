// src/roles/writer/components/script/useScriptDrawers.ts
import { useState } from 'react';

/** Các tab của cột phải bàn viết; cột luôn hiện, chỉ đổi tab. */
export const COLUMN_TABS = ['bible', 'comments', 'context', 'changes'] as const;
export type ColumnTab = (typeof COLUMN_TABS)[number];

/** Tab của cột phải, hoặc một ngăn mở đè lên bàn viết. */
export type RightDrawer =
  ColumnTab | 'versions' | 'consistency' | 'ai-draft' | 'ai-storyboard' | null;

export interface UseScriptDrawersOptions {
  initialRightDrawer?: RightDrawer;
}

const isColumnTab = (drawer: RightDrawer): drawer is ColumnTab =>
  (COLUMN_TABS as readonly (string | null)[]).includes(drawer);

export function useScriptDrawers(options: UseScriptDrawersOptions = {}) {
  const [activeRightDrawer, setActiveRightDrawer] = useState<RightDrawer>(
    options.initialRightDrawer ?? null,
  );
  // Đóng một ngăn đè thì cột phải vẫn ở tab đang xem trước đó.
  const [columnTab, setColumnTab] = useState<ColumnTab>('bible');
  if (isColumnTab(activeRightDrawer) && activeRightDrawer !== columnTab) {
    setColumnTab(activeRightDrawer);
  }

  const toggleRightDrawer = (drawer: NonNullable<RightDrawer>) => {
    setActiveRightDrawer((prev) => (prev === drawer ? null : drawer));
  };

  const closeRightDrawer = () => setActiveRightDrawer(null);

  return {
    activeRightDrawer,
    setActiveRightDrawer,
    columnTab,
    toggleRightDrawer,
    closeRightDrawer,
  };
}
