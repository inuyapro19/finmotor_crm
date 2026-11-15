"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";

import { fieldInputClass } from "@/components/ui/form-dialog";
import { taxonomyKey } from "@/lib/vehicles/taxonomy";

export type SearchableOption = { id: string; name: string };

type Props = {
  /** Texto visible (el nombre elegido o escrito). */
  value: string;
  /** Id de la opción elegida; null si es texto libre o está vacío. */
  selectedId: string | null;
  options: SearchableOption[];
  onChange: (next: { id: string | null; name: string }) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Permite guardar un texto que no está en el catálogo (el id queda vacío). */
  allowCustom?: boolean;
  emptyHint?: string;
};

const MAX_VISIBLE = 60;

/**
 * Selector con buscador (estilo select2): se escribe para filtrar, se elige con mouse o
 * teclado y el id viaja por detrás. Con `allowCustom` ofrece usar el texto tal cual cuando el
 * catálogo no lo tiene.
 */
export function SearchableSelect({
  value,
  selectedId,
  options,
  onChange,
  placeholder = "Buscar...",
  disabled,
  allowCustom,
  emptyHint = "Sin resultados",
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const filtered = useMemo(() => {
    const key = taxonomyKey(query);
    if (!key) return options.slice(0, MAX_VISIBLE);
    const starts = options.filter((option) => taxonomyKey(option.name).startsWith(key));
    const contains = options.filter((option) => {
      const optionKey = taxonomyKey(option.name);
      return !optionKey.startsWith(key) && optionKey.includes(key);
    });
    return [...starts, ...contains].slice(0, MAX_VISIBLE);
  }, [options, query]);

  const exactInCatalog = filtered.some((option) => taxonomyKey(option.name) === taxonomyKey(query));
  const showCustom = Boolean(allowCustom && query.trim() && !exactInCatalog);
  const total = filtered.length + (showCustom ? 1 : 0);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const openWithQuery = () => {
    if (disabled) return;
    setQuery("");
    setActive(0);
    setOpen(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const choose = (index: number) => {
    if (index < filtered.length) {
      const option = filtered[index];
      onChange({ id: option.id, name: option.name });
    } else if (showCustom) {
      onChange({ id: null, name: query.trim() });
    }
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative">
      {open ? (
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded
          aria-controls={listId}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") { event.preventDefault(); setActive((i) => Math.min(i + 1, Math.max(total - 1, 0))); }
            else if (event.key === "ArrowUp") { event.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
            else if (event.key === "Enter") { event.preventDefault(); if (total) choose(active); }
            else if (event.key === "Escape") { event.preventDefault(); setOpen(false); }
            else if (event.key === "Tab") setOpen(false);
          }}
          placeholder={value || placeholder}
          className={fieldInputClass}
          autoComplete="off"
        />
      ) : (
        <button
          type="button"
          role="combobox"
          aria-expanded={false}
          aria-controls={listId}
          disabled={disabled}
          onClick={openWithQuery}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") { event.preventDefault(); openWithQuery(); }
          }}
          className={`${fieldInputClass} flex items-center justify-between gap-2 text-left disabled:opacity-60`}
        >
          <span className={`truncate ${value ? "" : "text-[var(--muted-foreground)]"}`}>{value || placeholder}</span>
          <span className="flex shrink-0 items-center gap-1 text-[var(--muted-foreground)]">
            {value && !selectedId && allowCustom && (
              <span className="rounded bg-[var(--muted)] px-1.5 py-0.5 text-[10px] uppercase tracking-wide">Fuera de catálogo</span>
            )}
            {value && !disabled && (
              <X
                aria-label="Limpiar"
                className="h-3.5 w-3.5 hover:text-[var(--foreground)]"
                onClick={(event) => { event.stopPropagation(); onChange({ id: null, name: "" }); }}
              />
            )}
            <ChevronDown className="h-4 w-4" />
          </span>
        </button>
      )}

      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] py-1 text-sm shadow-lg"
        >
          {filtered.map((option, index) => (
            <li
              key={option.id}
              role="option"
              aria-selected={option.id === selectedId}
              onPointerDown={(event) => { event.preventDefault(); choose(index); }}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center justify-between px-3 py-2 ${index === active ? "bg-[var(--muted)]" : ""}`}
            >
              <span className="truncate">{option.name}</span>
              {option.id === selectedId && <Check className="h-4 w-4 text-[var(--primary)]" />}
            </li>
          ))}
          {showCustom && (
            <li
              role="option"
              aria-selected={false}
              onPointerDown={(event) => { event.preventDefault(); choose(filtered.length); }}
              onMouseEnter={() => setActive(filtered.length)}
              className={`cursor-pointer px-3 py-2 text-[var(--muted-foreground)] ${active === filtered.length ? "bg-[var(--muted)]" : ""}`}
            >
              Usar «{query.trim()}» (no está en el catálogo)
            </li>
          )}
          {!total && <li className="px-3 py-2 text-[var(--muted-foreground)]">{emptyHint}</li>}
        </ul>
      )}
    </div>
  );
}
