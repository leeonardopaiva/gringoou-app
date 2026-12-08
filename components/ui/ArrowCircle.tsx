import { ArrowRight } from 'lucide-react';
import { cn } from '@/lib/cn';

/**
 * Seta de ação em círculo azul de marca. É a mesma do carrossel de Trends e do botão do banner de
 * publicidade da Home. Decorativa: o elemento que a contém (link ou botão) precisa ter nome acessível.
 */
export function ArrowCircle({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-500 text-white', className)}>
      <ArrowRight size={18} />
    </span>
  );
}
