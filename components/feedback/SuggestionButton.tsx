'use client';

import React, { useMemo, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { useToast } from './ToastProvider';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Input';
import { sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';
import * as Sentry from '@sentry/nextjs';
import { formFieldClassName } from '../ui/FormField';
import { FEEDBACK_MODULES, moduleFromPath, type FeedbackCategory } from '@/lib/feedback';

type SuggestionCategoryValue = FeedbackCategory;

const categoryOptions: Array<{
  value: SuggestionCategoryValue;
  label: string;
  description: string;
}> = [
  {
    value: 'FUNCTIONALITY',
    label: 'Funcionalidade',
    description: 'Nova ideia ou recurso que ainda não existe.',
  },
  {
    value: 'IMPROVEMENT',
    label: 'Melhoria',
    description: 'Ajuste em algo que já existe na plataforma.',
  },
  { value: 'BUG', label: 'Problema (bug)', description: 'Algo deu errado ou não funciona.' },
  { value: 'USABILITY', label: 'Usabilidade', description: 'Algo confuso ou incômodo de usar.' },
  { value: 'PERFORMANCE', label: 'Lentidão', description: 'Demora para abrir ou responder.' },
  { value: 'DIFFICULTY', label: 'Dificuldade de uso', description: 'Não consegui fazer o que queria.' },
  { value: 'GENERAL', label: 'Feedback geral', description: 'Qualquer outro comentário sobre o produto.' },
];

const SuggestionButton: React.FC = () => {
  const { tx } = useLanguage();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<SuggestionCategoryValue>('FUNCTIONALITY');
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState('');
  const [module, setModule] = useState('');
  const [shareContext, setShareContext] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedCategory = useMemo(
    () => categoryOptions.find((option) => option.value === category) ?? categoryOptions[0],
    [category],
  );

  const resetForm = () => {
    setCategory('FUNCTIONALITY');
    setMessage('');
    setTitle('');
    setModule('');
    setShareContext(false);
  };

  const closeModal = () => {
    setOpen(false);
    resetForm();
  };

  React.useEffect(() => {
    const openFromNavigation = () => {
      setModule(moduleFromPath(window.location.pathname));
      setOpen(true);
    };

    window.addEventListener('gringoou:open-suggestion-modal', openFromNavigation);

    return () => {
      window.removeEventListener('gringoou:open-suggestion-modal', openFromNavigation);
    };
  }, []);

  const submitSuggestion = async () => {
    if (message.trim().length < 8) {
      showToast(tx('Descreva melhor a sua sugestão antes de enviar.'), 'error');
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/suggestions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          category,
          message: message.trim(),
          title: title.trim() || undefined,
          module: module || undefined,
          // Só com a caixa marcada: a página atual (sem parâmetros) e o id do último erro capturado.
          context: shareContext ? { path: window.location.pathname, errorEventId: Sentry.lastEventId() || undefined } : undefined,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        showToast(sanitizeUserMessage(payload?.error, 'Não foi possível enviar sua sugestão.'), 'error');
        return;
      }

      showToast(tx('Sugestão enviada. Obrigado por ajudar a evoluir a plataforma.'), 'success');
      closeModal();
    } catch (error) {
      console.error('Failed to submit suggestion:', error);
      showToast(tx('Não foi possível enviar sua sugestão.'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
{/*       <button
        type="button"
        onClick={() => setOpen(true)}
        className="theme-bg theme-bg-hover theme-shadow fixed bottom-28 right-5 z-[70] inline-flex h-14 w-14 items-center justify-center rounded-full transition lg:bottom-8 lg:right-8 lg:h-auto lg:w-auto lg:gap-2 lg:px-4 lg:py-3"
        aria-label={t('menu.suggest')}
      >
        <MessageSquarePlus size={18} />
        <span className="hidden lg:inline">Sugestão</span>
      </button>
 */}
      <Modal
        open={open}
        onClose={closeModal}
        footer={
          <>
            <Button variant="secondary" fullWidth onClick={closeModal} disabled={submitting}>
              {tx('Cancelar')}
            </Button>
            <Button variant="primary" fullWidth loading={submitting} onClick={() => void submitSuggestion()}>
              {t('menu.suggest')}
            </Button>
          </>
        }
      >
        <div className="theme-soft-surface inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide">
          <Lightbulb size={14} />
          {tx('Sugestão')}
        </div>
        <h2 className="mt-3 text-h3 font-bold text-slate-900">{tx('Envie suas sugestões')}</h2>
        <p className="mt-2 text-body-sm leading-relaxed text-slate-500">
          {tx('Escolha o tipo de sugestão e descreva o que faria diferenca para você na comunidade.')}
        </p>

        <div className="mt-5 grid max-h-56 gap-3 overflow-y-auto sm:grid-cols-2">
          {categoryOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setCategory(option.value)}
              className={`rounded-2xl border px-4 py-4 text-left transition ${
                category === option.value
                  ? 'theme-soft-surface shadow-sm'
                  : 'border-slate-200 bg-surface text-slate-600 hover:border-slate-300'
              }`}
            >
              <p className="text-body-sm font-bold">{tx(option.label)}</p>
              <p className="mt-1 text-caption leading-relaxed text-slate-500">{tx(option.description)}</p>
            </button>
          ))}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-caption font-bold text-slate-500">
            {tx('Título (opcional)')}
            <input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} className={formFieldClassName('default', 'h-10 px-3 text-sm')} />
          </label>
          <label className="flex flex-col gap-1 text-caption font-bold text-slate-500">
            {tx('Onde foi?')}
            <select value={module} onChange={(event) => setModule(event.target.value)} className={formFieldClassName('default', 'h-10 px-3 text-sm')}>
              <option value="">{tx('Não sei')}</option>
              {Object.entries(FEEDBACK_MODULES).map(([key, label]) => <option key={key} value={key}>{tx(label)}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-4">
          <p className="mb-2 text-caption font-bold uppercase tracking-wide text-slate-400">
            {tx(selectedCategory.label)}
          </p>
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={5}
            placeholder={tx('Exemplo: seria melhor ter um filtro por tipo de documento na comunidade.')}
          />
          <p className="mt-2 text-right text-caption text-slate-400">{message.trim().length}/600</p>
        </div>
        <label className="mt-2 flex items-start gap-2 text-caption text-slate-500">
          <input type="checkbox" checked={shareContext} onChange={(event) => setShareContext(event.target.checked)} className="mt-0.5 h-4 w-4" />
          {tx('Enviar também a página em que estou e o código do último erro, para ajudar a investigar.')}
        </label>
      </Modal>
    </>
  );
};

export default SuggestionButton;
