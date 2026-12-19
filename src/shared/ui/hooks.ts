import { type RefObject, useEffect, useRef } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const escapeStack: Array<{ handler: () => void }> = [];

function handleWindowEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const top = escapeStack[escapeStack.length - 1];
  if (!top) return;
  event.preventDefault();
  top.handler();
}

export function useEscapeKey(enabled: boolean, onEscape: () => void) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!enabled) return;
    const entry = { handler: () => onEscapeRef.current() };
    if (escapeStack.length === 0) {
      window.addEventListener('keydown', handleWindowEscape);
    }
    escapeStack.push(entry);
    return () => {
      const index = escapeStack.lastIndexOf(entry);
      if (index !== -1) escapeStack.splice(index, 1);
      if (escapeStack.length === 0) {
        window.removeEventListener('keydown', handleWindowEscape);
      }
    };
  }, [enabled]);
}

export function useBodyScrollLock(_locked: boolean) {
  // Modern Web Guidance (MWG-03): Body scroll lock is handled declaratively via CSS
  // html:has(dialog:modal) { overflow: hidden; scrollbar-gutter: stable; }
  // to avoid root layout shifts and mobile browser scroll desyncs.
}

export function useFocusTrap<T extends HTMLElement>(
  containerRef: RefObject<T | null>,
  active: boolean,
  initialFocusRef?: RefObject<HTMLElement | null>,
) {
  useEffect(() => {
    if (!active) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const container = containerRef.current;
    if (!container) return;

    const focusInitial = () => {
      const target = initialFocusRef?.current ?? container.querySelector<HTMLElement>(FOCUSABLE);
      (target ?? container).focus();
    };
    focusInitial();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (element) =>
          !element.hasAttribute('disabled') && element.getAttribute('aria-hidden') !== 'true',
      );
      if (focusable.length === 0) {
        event.preventDefault();
        container.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (
        previouslyFocused &&
        previouslyFocused !== document.body &&
        previouslyFocused.isConnected
      ) {
        previouslyFocused.focus();
      }
    };
  }, [active, containerRef, initialFocusRef]);
}

export function getOverlayRoot() {
  let root = document.getElementById('shared-overlay-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'shared-overlay-root';
    document.body.appendChild(root);
  }
  return root;
}
