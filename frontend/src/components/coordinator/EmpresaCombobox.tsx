'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { Empresa } from '@/lib/types';

interface EmpresaComboboxProps {
  empresas: Empresa[];
  value: string | null;
  onChange: (empresaId: string | null, empresa?: Empresa) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  disabled?: boolean;
}

type ComboboxOption =
  | { kind: 'NONE'; id: null; label: string }
  | { kind: 'EMPRESA'; id: string; label: string; empresa: Empresa };

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Seletor pesquisável para vincular ou desvincular uma Empresa Concedente.
 */
export default function EmpresaCombobox({
  empresas,
  value,
  onChange,
  placeholder = 'Selecione uma empresa concedente...',
  emptyOptionLabel = 'Empresa não vinculada',
  disabled = false,
}: EmpresaComboboxProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const selectedEmpresa = useMemo(
    () => (value ? empresas.find((e) => e.id === value) : undefined),
    [empresas, value]
  );

  const options = useMemo<ComboboxOption[]>(() => {
    const q = normalizeText(searchQuery);
    const list: ComboboxOption[] = [];

    const matchesNone =
      !q ||
      normalizeText(emptyOptionLabel).includes(q) ||
      'sem vinculo'.includes(q) ||
      'nenhuma'.includes(q);

    if (matchesNone) {
      list.push({
        kind: 'NONE',
        id: null,
        label: emptyOptionLabel,
      });
    }

    empresas.forEach((emp) => {
      if (!q) {
        list.push({ kind: 'EMPRESA', id: emp.id, label: emp.razaoSocial, empresa: emp });
        return;
      }
      const haystack = normalizeText(
        `${emp.razaoSocial} ${emp.nomeFantasia || ''} ${emp.cnpj || ''} ${emp.cidade || ''} ${emp.cidadeUf || ''}`
      );
      if (haystack.includes(q)) {
        list.push({ kind: 'EMPRESA', id: emp.id, label: emp.razaoSocial, empresa: emp });
      }
    });

    return list;
  }, [empresas, searchQuery, emptyOptionLabel]);

  useEffect(() => {
    if (!isOpen) return;

    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const closeMenu = (restoreFocus = false) => {
    setIsOpen(false);
    setSearchQuery('');
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  };

  const handleSelectOption = (option: ComboboxOption) => {
    if (option.kind === 'NONE') {
      onChange(null, undefined);
    } else {
      onChange(option.id, option.empresa);
    }
    closeMenu(true);
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setHighlightedIndex(0);
      setIsOpen(true);
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  };

  const handleListKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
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
    if (options.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + options.length) % options.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = options[highlightedIndex];
      if (target) {
        handleSelectOption(target);
      }
    }
  };

  const displayLabel = selectedEmpresa
    ? selectedEmpresa.razaoSocial
    : value === null
    ? emptyOptionLabel
    : placeholder;

  return (
    <div ref={containerRef} className="relative w-full" onKeyDown={handleListKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (isOpen) {
            closeMenu(false);
          } else {
            const currentIdx = options.findIndex((o) =>
              o.kind === 'NONE' ? value === null : o.id === value
            );
            setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
            setIsOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className={`w-full h-10 px-3 rounded-lg border bg-slate-50 dark:bg-slate-800/80 text-sm text-left flex items-center justify-between gap-2 transition-colors cursor-pointer focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen
            ? 'border-[#085078] dark:border-cyan-500'
            : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <span
          className={`truncate flex-1 ${
            selectedEmpresa || value === null
              ? 'text-slate-900 dark:text-white'
              : 'text-slate-400 dark:text-slate-500'
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#085078] dark:text-cyan-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-lg shadow-xl overflow-hidden">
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
                placeholder="Buscar empresa..."
                aria-label="Buscar empresa concedente"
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

          <ul
            id={listboxId}
            role="listbox"
            className="max-h-56 overflow-y-auto p-1.5 space-y-1"
          >
            {options.length === 0 ? (
              <li className="px-3 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhuma empresa encontrada para &ldquo;{searchQuery.trim()}&rdquo;.
              </li>
            ) : (
              options.map((option, idx) => {
                const isSelected =
                  option.kind === 'NONE' ? value === null : value === option.id;
                const isHighlighted = idx === highlightedIndex;

                return (
                  <li key={option.kind === 'NONE' ? '__none__' : option.id} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setHighlightedIndex(idx)}
                      onClick={() => handleSelectOption(option)}
                      className={`w-full text-left px-3 py-2.5 rounded-lg text-xs flex items-center justify-between gap-2.5 transition-colors cursor-pointer border ${
                        isSelected
                          ? 'bg-[#085078]/10 text-[#085078] border-[#085078]/25 dark:bg-[#085078]/40 dark:text-cyan-100 dark:border-[#085078]/70 font-semibold'
                          : isHighlighted
                          ? 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-900 dark:text-white border-transparent'
                          : 'text-slate-700 dark:text-slate-200 border-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="truncate flex-1">
                        {option.kind === 'NONE' ? option.label : option.empresa.razaoSocial}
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
