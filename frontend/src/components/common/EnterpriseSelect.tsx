'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface EnterpriseSelectOption {
  value: string;
  label: string;
  keywords?: string;
  group?: string;
  badge?: string;
  badgeTone?: 'aprendiz' | 'estagiario' | 'neutral';
}

interface EnterpriseSelectProps {
  options: EnterpriseSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  title?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
  className?: string;
  menuAlign?: 'left' | 'right';
  leadingIcon?: React.ReactNode;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function getBadgeClasses(tone: EnterpriseSelectOption['badgeTone']): string {
  if (tone === 'aprendiz') {
    return 'bg-[#085078]/10 text-[#085078] border-[#085078]/20 dark:bg-cyan-500/10 dark:text-cyan-300 dark:border-cyan-500/20';
  }
  if (tone === 'estagiario') {
    return 'bg-violet-500/10 text-violet-700 border-violet-500/20 dark:text-violet-300 dark:border-violet-500/20';
  }
  return 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
}

/**
 * Dropdown/combobox padrão único do DocFlow alinhado ao design system Enterprise
 * (#085078, bg-slate-50/900, border-slate-200/700, rounded-lg), com portal
 * reposicionado para evitar cortes por overflow, suporte opcional a busca interna,
 * agrupamento e navegação completa por teclado.
 */
export default function EnterpriseSelect({
  options,
  value,
  onChange,
  placeholder = 'Selecione uma opção...',
  ariaLabel,
  title,
  searchable = false,
  searchPlaceholder = 'Buscar...',
  emptyMessage = 'Nenhuma opção encontrada.',
  disabled = false,
  size = 'md',
  className = '',
  menuAlign = 'left',
  leadingIcon,
}: EnterpriseSelectProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = normalizeText(searchQuery);
    return options.filter((opt) =>
      normalizeText(`${opt.label} ${opt.badge || ''} ${opt.keywords || ''} ${opt.group || ''}`).includes(q)
    );
  }, [options, searchable, searchQuery]);

  const updateMenuPosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const gap = 6;
    const margin = 12;

    const spaceBelow = viewportHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(140, (openUpward ? spaceAbove : spaceBelow) - gap);
    const searchHeaderHeight = searchable ? 48 : 0;
    const maxListHeight = Math.min(240, Math.max(120, availableHeight - searchHeaderHeight));

    const maxWidth = Math.max(rect.width, Math.min(viewportWidth - margin * 2, 460));

    if (menuAlign === 'right') {
      const rightOffset = Math.max(margin, viewportWidth - rect.right);
      setMenuPosition({
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? viewportHeight - rect.top + gap : undefined,
        right: rightOffset,
        minWidth: rect.width,
        maxWidth: Math.min(maxWidth, viewportWidth - rightOffset - margin),
        maxHeight: maxListHeight,
      });
    } else {
      const leftOffset = Math.min(
        Math.max(margin, rect.left),
        Math.max(margin, viewportWidth - rect.width - margin)
      );
      setMenuPosition({
        top: openUpward ? undefined : rect.bottom + gap,
        bottom: openUpward ? viewportHeight - rect.top + gap : undefined,
        left: leftOffset,
        minWidth: rect.width,
        maxWidth: Math.min(maxWidth, viewportWidth - leftOffset - margin),
        maxHeight: maxListHeight,
      });
    }
  }, [menuAlign, searchable]);

  useEffect(() => {
    if (!isOpen) return;

    updateMenuPosition();

    let focusFrame: number | undefined;
    if (searchable) {
      focusFrame = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideTrigger = containerRef.current?.contains(target);
      const insideMenu = menuRef.current?.contains(target);
      if (!insideTrigger && !insideMenu) {
        setIsOpen(false);
        setSearchQuery('');
      }
    };

    const handleViewportChange = () => {
      updateMenuPosition();
    };

    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);

    return () => {
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [isOpen, searchable, updateMenuPosition]);

  useEffect(() => {
    if (!isOpen) return;
    optionRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const openMenu = () => {
    if (disabled) return;
    const selectedIdx = options.findIndex((o) => o.value === value);
    setHighlightedIndex(selectedIdx >= 0 ? selectedIdx : 0);
    setSearchQuery('');
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    setSearchQuery('');
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const selectOption = (opt: EnterpriseSelectOption) => {
    onChange(opt.value);
    closeMenu(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) =>
          e.key === 'ArrowDown'
            ? (prev + 1) % filteredOptions.length
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (filteredOptions[highlightedIndex]) {
        selectOption(filteredOptions[highlightedIndex]);
      }
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
      return;
    }
    if (e.key === 'Tab') {
      closeMenu(false);
      return;
    }
    if (filteredOptions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex(
        (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
      );
    } else if (e.key === 'Enter' && document.activeElement !== triggerRef.current) {
      e.preventDefault();
      const target = filteredOptions[highlightedIndex];
      if (target) {
        selectOption(target);
      }
    }
  };

  const menuContent =
    isOpen && menuPosition && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            onKeyDown={handleMenuKeyDown}
            style={{
              position: 'fixed',
              top: menuPosition.top,
              bottom: menuPosition.bottom,
              left: menuPosition.left,
              right: menuPosition.right,
              minWidth: menuPosition.minWidth,
              maxWidth: menuPosition.maxWidth,
              width: 'max-content',
            }}
            className="z-[100] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-xl overflow-hidden"
          >
            {searchable && (
              <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setHighlightedIndex(0);
                    }}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="w-full h-8 pl-8 pr-7 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#085078] dark:focus:border-cyan-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setHighlightedIndex(0);
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Limpar busca"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}

            <ul
              id={listboxId}
              role="listbox"
              style={{ maxHeight: menuPosition.maxHeight }}
              className="overflow-y-auto p-1.5 space-y-1"
            >
              {filteredOptions.length === 0 ? (
                <li className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  {emptyMessage}
                </li>
              ) : (
                filteredOptions.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlightedIndex;
                  const prevGroup = idx > 0 ? filteredOptions[idx - 1].group : undefined;
                  const showGroupHeader = Boolean(opt.group && opt.group !== prevGroup);

                  return (
                    <React.Fragment key={opt.value}>
                      {showGroupHeader && (
                        <li
                          role="presentation"
                          className={`px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 ${
                            idx === 0 ? 'pt-1' : 'pt-2.5 border-t border-slate-100 dark:border-slate-800 mt-1'
                          }`}
                        >
                          {opt.group}
                        </li>
                      )}
                      <li role="presentation">
                        <button
                          ref={(el) => {
                            optionRefs.current[idx] = el;
                          }}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => selectOption(opt)}
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-3 transition-colors cursor-pointer border ${
                            isSelected
                              ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/25 dark:bg-[#085078]/40 dark:text-cyan-100 dark:border-[#085078]/70 font-semibold'
                              : isHighlighted
                              ? 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-white border-transparent'
                              : 'text-slate-700 dark:text-slate-200 border-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0 flex-1">
                            <span className="leading-snug break-words">{opt.label}</span>
                            {opt.badge && (
                              <span
                                className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getBadgeClasses(
                                  opt.badgeTone
                                )}`}
                              >
                                {opt.badge}
                              </span>
                            )}
                          </span>
                          {isSelected && (
                            <Check className="w-4 h-4 text-[#085078] dark:text-cyan-300 shrink-0" />
                          )}
                        </button>
                      </li>
                    </React.Fragment>
                  );
                })
              )}
            </ul>
          </div>,
          document.body
        )
      : null;

  return (
    <div
      ref={containerRef}
      className={`relative w-full ${className}`}
      onKeyDown={isOpen ? handleMenuKeyDown : undefined}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        title={title}
        disabled={disabled}
        onClick={() => (isOpen ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full ${
          size === 'sm' ? 'h-9 text-xs' : 'h-10 text-sm'
        } px-3 rounded-lg border bg-slate-50 dark:bg-slate-800/80 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen
            ? 'border-[#085078] dark:border-cyan-500'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          {leadingIcon && (
            <span className="text-slate-400 dark:text-slate-500 shrink-0 flex items-center">
              {leadingIcon}
            </span>
          )}
          <span
            className={`truncate ${
              selectedOption
                ? 'text-slate-900 dark:text-white font-medium'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          {selectedOption?.badge && (
            <span
              className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${getBadgeClasses(
                selectedOption.badgeTone
              )}`}
            >
              {selectedOption.badge}
            </span>
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#085078] dark:text-cyan-400' : ''
          }`}
        />
      </button>

      {menuContent}
    </div>
  );
}
