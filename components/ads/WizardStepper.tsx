'use client';

import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/cn';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type WizardStepperProps = {
  currentStep: number;
  steps: string[];
  className?: string;
  /** Quando informado, as etapas já concluídas viram botões para voltar a elas (o estado do formulário é preservado). */
  onStepClick?: (step: number) => void;
};

export const WizardStepper: React.FC<WizardStepperProps> = ({ currentStep, steps, className, onStepClick }) => {
  const { tx } = useLanguage();
  return (
  <ol className={cn('flex w-full max-w-[500px] items-center', className)} aria-label={tx('Etapas da campanha')}>
    {steps.map((label, index) => {
      const step = index + 1;
      const active = step === currentStep;
      const complete = step < currentStep;
      return (
        <React.Fragment key={label}>
          <li aria-current={active ? 'step' : undefined} className="flex">
            {(() => {
              const clickable = complete && Boolean(onStepClick);
              const classes = cn(
                'flex h-8 min-w-[96px] items-center justify-center gap-2 rounded-full px-4 text-[11px] font-bold transition',
                active ? 'bg-brand-strong text-white shadow-sm' : complete ? 'bg-brand-100 text-brand-700' : 'bg-slate-200 text-slate-600',
                clickable && 'cursor-pointer hover:bg-brand-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300',
              );
              const content = (
                <>
                  <span className={cn('flex h-4 w-4 items-center justify-center rounded-full text-[9px]', active ? 'bg-white/25' : complete ? 'bg-brand-strong text-white' : 'bg-surface/50')}>{complete ? <Check size={10} aria-hidden="true" /> : step}</span>
                  {tx(label)}
                </>
              );
              return clickable ? (
                <button type="button" onClick={() => onStepClick?.(step)} className={classes} aria-label={`${tx('Voltar para a etapa')} ${tx(label)}`}>{content}</button>
              ) : (
                <span className={classes}>{content}</span>
              );
            })()}
          </li>
          {index < steps.length - 1 ? <span className="h-px w-8 bg-slate-300" aria-hidden="true" /> : null}
        </React.Fragment>
      );
    })}
  </ol>
);
};
