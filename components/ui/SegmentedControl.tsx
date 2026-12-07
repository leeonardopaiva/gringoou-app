'use client';

import React from 'react';
import { cn } from '../../lib/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface SegmentedControlProps<T extends string> {
  /** Título do grupo (vira a `legend` do fieldset). */
  legend: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

/**
 * Seletor segmentado em pílula (ex.: "Membro da comunidade" / "Empresa ou profissional").
 * Cada opção é um botão com `aria-pressed`; alvo de toque de 48 px.
 */
export function SegmentedControl<T extends string>({ legend, options, value, onChange, className }: SegmentedControlProps<T>) {
  return (
    <fieldset className={cn('m-0 min-w-0 border-0 p-0', className)}>
      <legend className="mb-2 p-0 text-[13px] font-semibold text-ink-3">{legend}</legend>
      <div className="grid gap-1 rounded-full border-[1.5px] border-line-soft p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(option.value)}
              className={cn(
                'min-h-12 rounded-full px-2.5 py-1.5 text-[13px] font-semibold leading-[1.3] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
                selected ? 'bg-ink-3 text-white' : 'bg-transparent text-ink-3 hover:bg-wash-5',
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
