/* Lucian UX/UI Prompt #031 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#031 */
import React, { useEffect, useId, useRef, useState } from 'react';
import '@/styles/modules/lucian/lucian-031-panel-select.css';

export interface LucianPanelOption {
  value: string;
  badge: string;
  label: string;
  sublabel?: string;
  accent?: string;
}

export interface LucianPanelSelectProps {
  ariaLabel: string;
  value: string;
  options: LucianPanelOption[];
  onChange: (value: string) => void;
}

export const LucianPanelSelect: React.FC<LucianPanelSelectProps> = ({
  ariaLabel,
  value,
  options,
  onChange,
}) => {
  const listId = useId();
  const fieldRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const valueRef = useRef<HTMLSpanElement>(null);
  const typedRef = useRef('');
  const typeTimerRef = useRef<number | null>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);

  useEffect(() => {
    setActiveIndex(selectedIndex);
  }, [selectedIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (fieldRef.current && !fieldRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
    };
  }, []);

  const current = options[selectedIndex] ?? options[0];
  if (!current) return null;

  const openList = () => {
    setIsOpen(true);
    setActiveIndex(selectedIndex);
    window.requestAnimationFrame(() => {
      listRef.current?.focus({ preventScroll: true });
    });
  };

  const closeList = (refocus: boolean) => {
    setIsOpen(false);
    if (refocus) btnRef.current?.focus({ preventScroll: true });
  };

  const choose = (index: number) => {
    const opt = options[index];
    if (!opt) return;
    onChange(opt.value);
    const el = valueRef.current;
    if (el && typeof el.animate === 'function') {
      el.animate(
        [
          { transform: 'translateY(6px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 380, easing: 'cubic-bezier(.34,1.45,.64,1)' },
      );
    }
    closeList(true);
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(options.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActiveIndex(options.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      choose(activeIndex);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeList(true);
    } else if (e.key === 'Tab') {
      closeList(false);
    } else if (e.key.length === 1) {
      typedRef.current += e.key.toLowerCase();
      if (typeTimerRef.current !== null) window.clearTimeout(typeTimerRef.current);
      typeTimerRef.current = window.setTimeout(() => {
        typedRef.current = '';
      }, 600);
      const hit = options.findIndex(
        (o) =>
          o.label.toLowerCase().startsWith(typedRef.current) ||
          o.badge.toLowerCase().startsWith(typedRef.current),
      );
      if (hit >= 0) setActiveIndex(hit);
    }
  };

  return (
    <div ref={fieldRef} className={`ux u031-f${isOpen ? ' is-open' : ''}`}>
      <button
        ref={btnRef}
        type='button'
        className='u031-btn'
        aria-label={ariaLabel}
        aria-haspopup='listbox'
        aria-expanded={isOpen}
        aria-controls={listId}
        onClick={() => (isOpen ? closeList(true) : openList())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            openList();
          }
        }}
      >
        <span
          className='u031-flag'
          style={
            { '--c': current.accent || 'var(--studio-accent, #ea580c)' } as React.CSSProperties
          }
          aria-hidden='true'
        >
          {current.badge}
        </span>
        <span ref={valueRef} className='u031-v'>
          <b>{current.label}</b>
          {current.sublabel && <small>{current.sublabel}</small>}
        </span>
        <svg className='u031-car' viewBox='0 0 18 18' aria-hidden='true'>
          <path d='M4.5 7l4.5 4.5L13.5 7' />
        </svg>
      </button>

      <ul
        ref={listRef}
        id={listId}
        role='listbox'
        tabIndex={-1}
        aria-label={ariaLabel}
        aria-activedescendant={options[activeIndex] ? `${listId}-${activeIndex}` : undefined}
        className={`u031-list${isOpen ? ' is-open' : ''}`}
        onKeyDown={handleListKeyDown}
        onBlur={() => {
          window.setTimeout(() => {
            if (fieldRef.current && !fieldRef.current.contains(document.activeElement)) {
              closeList(false);
            }
          }, 0);
        }}
      >
        <li
          className='u031-hl'
          role='presentation'
          aria-hidden='true'
          style={{ '--i': activeIndex } as React.CSSProperties}
        />
        {options.map((opt, idx) => (
          <li
            key={opt.value || '__default__'}
            id={`${listId}-${idx}`}
            role='option'
            aria-selected={opt.value === current.value}
            className='u031-o'
            onPointerMove={() => {
              if (activeIndex !== idx) setActiveIndex(idx);
            }}
            onClick={() => choose(idx)}
          >
            <span
              className='u031-flag'
              style={
                { '--c': opt.accent || 'var(--studio-accent, #ea580c)' } as React.CSSProperties
              }
              aria-hidden='true'
            >
              {opt.badge}
            </span>
            <span className='truncate'>{opt.label}</span>
            {opt.sublabel && <small className='truncate'>{opt.sublabel}</small>}
            <svg className='u031-ck' viewBox='0 0 18 18' aria-hidden='true'>
              <path d='M4 9.5l3.5 3.5L14 6' />
            </svg>
          </li>
        ))}
      </ul>
    </div>
  );
};
