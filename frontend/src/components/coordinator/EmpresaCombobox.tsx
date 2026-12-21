'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Building2, Check, ChevronDown, Search, X } from 'lucide-react';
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

  const isUnlinked = value === null || !selectedEmpresa;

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
            setHighlightedIndex(0);
            setIsOpen(true);
          }
        }}
        onKeyDown={handleTriggerKeyDown}
        className="w-full h-10 px-3 text-xs bg-slate-50/50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-lg text-left flex items-center justify-between gap-2 focus:outline-none focus:border-[#085078] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <Building2 className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
          <span
            className={`truncate ${
              isUnlinked
                ? 'text-slate-500 dark:text-slate-400'
                : 'text-slate-900 dark:text-white font-medium'
            }`}
          >
            {displayLabel}
          </span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#085078] dark:text-cyan-400' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute z-40 left-0 right-0 mt-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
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
                placeholder="Buscar por razão social, fantasia ou CNPJ..."
                aria-label="Buscar empresa concedente"
                className="w-full h-8 pl-8 pr-7 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#085078]"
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
            className="max-h-52 overflow-y-auto py-1 divide-y divide-slate-100/80 dark:divide-slate-800/60"
          >
            {options.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-slate-500 dark:text-slate-400">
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
                      className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isHighlighted
                          ? 'bg-slate-100 dark:bg-slate-800'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        {option.kind === 'NONE' ? (
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-slate-600 dark:text-slate-300">
                              {option.label}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700">
                              Sem vínculo
                            </span>
                          </div>
                        ) : (
                          <>
                            <p
                              className={`truncate ${
                                isSelected
                                  ? 'font-semibold text-[#085078] dark:text-cyan-400'
                                  : 'font-medium text-slate-900 dark:text-white'
                              }`}
                            >
                              {option.empresa.razaoSocial}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                              {option.empresa.nomeFantasia}
                              {option.empresa.cnpj && (
                                <span className="font-mono"> • {option.empresa.cnpj}</span>
                              )}
                            </p>
                          </>
                        )}
                      </div>

                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#085078] dark:text-cyan-400 shrink-0" />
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
