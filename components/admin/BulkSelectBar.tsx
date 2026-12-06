'use client';

import { Trash2 } from 'lucide-react';
import { TableCheckbox } from '@/components/admin/AckCheckbox';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import { BULK_DELETE_MAX } from '@/lib/admin-bulk-limits';

/**
 * Barra de seleção em lote para as listas do admin: marca/desmarca todos os visíveis e abre a exclusão.
 * `visibleIds` são os itens que aparecem agora (já filtrados pela busca).
 */
export default function BulkSelectBar({ visibleIds, selected, onChange, onDelete, noun }: {
  visibleIds: string[];
  selected: string[];
  onChange: (ids: string[]) => void;
  onDelete: () => void;
  /** Substantivo no plural, já traduzido ("eventos"). */
  noun: string;
}) {
  const { tx } = useLanguage();
  if (!visibleIds.length) return null;
  const allSelected = visibleIds.every((id) => selected.includes(id));
  const someSelected = selected.length > 0 && !allSelected;
  const overLimit = selected.length > BULK_DELETE_MAX;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-surface px-4 py-2.5">
      <TableCheckbox
        checked={allSelected}
        indeterminate={someSelected}
        label={tx('Selecionar todos os visíveis')}
        onChange={(checked) => onChange(checked ? Array.from(new Set([...selected, ...visibleIds])) : selected.filter((id) => !visibleIds.includes(id)))}
      />
      <span className="text-sm font-semibold text-slate-600">
        {selected.length ? `${selected.length} ${tx('selecionado(s)')}` : tx('Selecionar todos os visíveis')}
      </span>
      {selected.length ? (
        <>
          <button type="button" onClick={() => onChange([])} className="text-xs font-bold text-slate-500 underline underline-offset-4 hover:text-slate-700">{tx('Limpar seleção')}</button>
          <button
            type="button"
            disabled={overLimit}
            onClick={onDelete}
            title={overLimit ? `${tx('No máximo')} ${BULK_DELETE_MAX} ${noun} ${tx('por vez')}` : undefined}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-red-50 px-4 py-1.5 text-sm font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Trash2 size={14} />{tx('Excluir')} {selected.length}
          </button>
          {overLimit ? <span className="w-full text-xs font-semibold text-red-600">{tx('No máximo')} {BULK_DELETE_MAX} {noun} {tx('por vez')}.</span> : null}
        </>
      ) : null}
    </div>
  );
}
