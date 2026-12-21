'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface EnterpriseSelectOption {
  value: string;
  label: string;
  badge?: string;
  badgeTone?: 'aprendiz' | 'estagiario' | 'neutral';
}

interface EnterpriseSelectProps {
  options: EnterpriseSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  size?: 'sm' | 'md';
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
 * Dropdown customizado alinhado ao design system Enterprise (#085078, rounded-lg),
 * com fechamento por Esc/clique fora e navegação básica por teclado.
 */
export default function EnterpriseSelect({
  options,
  value,
  onChange,
  placeholder = 'Selecione uma opção...',
  ariaLabel,
  searchable = false,
  searchPlaceholder = 'Buscar...',
  emptyMessage = 'Nenhuma opção encontrada.',
  disabled = false,
  size = 'md',
}: EnterpriseSelectProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    if (!searchable || !searchQuery.trim()) return options;
    const q = normalizeText(searchQuery);
    return options.filter((opt) =>
      normalizeText(`${opt.label} ${opt.badge || ''}`).includes(q)
    );
  }, [options, searchable, searchQuery]);

  useEffect(() => {
    if (!isOpen) return;

    if (searchable) {
      const frame = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      const handleClickOutside = (event: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
          setIsOpen(false);
          setSearchQuery('');
        }
      };
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen, searchable]);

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

  const handleContainerKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!isOpen) return;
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

  return (
    <div ref={containerRef} className="relative w-full" onKeyDown={handleContainerKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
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
          <span
            className={`truncate ${
              selectedOption
                ? 'text-slate-900 dark:text-white'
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

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-xl overflow-hidden">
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
            className="max-h-56 overflow-y-auto p-1.5 space-y-1"
          >
            {filteredOptions.length === 0 ? (
              <li className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                {emptyMessage}
              </li>
            ) : (
              filteredOptions.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIndex;

                return (
                  <li key={opt.value} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => selectOption(opt)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-xs flex items-center justify-between gap-2.5 transition-colors cursor-pointer border ${
                        isSelected
                          ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/25 dark:bg-[#085078]/40 dark:text-cyan-100 dark:border-[#085078]/70 font-semibold'
                          : isHighlighted
                          ? 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-white border-transparent'
                          : 'text-slate-700 dark:text-slate-200 border-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0 flex-1">
                        <span className="truncate">{opt.label}</span>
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
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}
