import { cn } from '@/lib/cn';
import { EmptyNotice } from './EmptyNotice';

/**
 * Peças da seção de comentários, iguais em todas as páginas (moradia, vaga, notícia...): título centralizado
 * "Comentários sobre <tipo>" e estado vazio limpo (ícone amigável + texto, sem caixa colorida).
 */

/** Título centralizado da seção, com o total ao lado quando houver comentários. */
export function CommentsHeading({ title, count, className }: { title: string; count?: number; className?: string }) {
  return (
    <h2 className={cn('text-center text-h3 font-bold text-foreground', className)}>
      {title}
      {count && count > 0 ? <span className="ml-2 text-body-sm font-semibold text-slate-500">({count})</span> : null}
    </h2>
  );
}

/** Estado vazio: ícone sugestivo e a chamada para comentar. */
export function CommentsEmpty({ text, className }: { text: string; className?: string }) {
  return <EmptyNotice plain icon="comments" title={text} className={cn('py-8', className)} />;
}
