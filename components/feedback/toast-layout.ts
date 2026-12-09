import type React from 'react';

/**
 * Posição do toast em relação ao que já ocupa os cantos da tela. Uma única fonte: se o widget flutuante de
 * mensagens (components/marketplace/MarketplaceChatBubble.tsx: `bottom-4 right-4`, barra recolhida `h-12 w-60`,
 * painel aberto `w-96`) ou a navegação inferior do celular (components/Layout.tsx: `h-[60px]`, a
 * `max(0.625rem, safe-area)` do fundo) mudarem de tamanho, ajuste só aqui.
 */
export const TOAST_LAYOUT = {
  /** Margem do widget flutuante até a borda da tela (bottom-4 / right-4). */
  widgetInset: '1rem',
  /** Largura da barra recolhida do widget (w-60): o toast tem essa mesma largura. */
  widgetCollapsedWidth: '15rem',
  /** Altura da barra recolhida do widget (h-12). */
  widgetCollapsedHeight: '3rem',
  /** Largura do painel aberto do widget (w-96). */
  widgetOpenWidth: '24rem',
  /** Altura da navegação inferior do celular (h-[60px]). */
  bottomNavHeight: '60px',
  /** Distância mínima da navegação até a borda, antes do indicador do sistema. */
  bottomNavInset: '0.625rem',
  /** Respiro entre o toast e o que está ao lado. */
  gap: '0.75rem',
} as const;

/** Variáveis CSS do contêiner (calculadas a partir de TOAST_LAYOUT; nada de número solto no JSX). */
export const toastLayoutVars = {
  '--toast-gap': TOAST_LAYOUT.gap,
  '--toast-width': TOAST_LAYOUT.widgetCollapsedWidth,
  // Celular: acima da navegação inferior e do indicador do sistema (safe-area).
  '--toast-bottom-mobile': `calc(max(${TOAST_LAYOUT.bottomNavInset}, env(safe-area-inset-bottom)) + ${TOAST_LAYOUT.bottomNavHeight} + ${TOAST_LAYOUT.gap})`,
  // Desktop: canto inferior direito, acima da barra recolhida do widget.
  '--toast-bottom-desktop': `calc(${TOAST_LAYOUT.widgetInset} + ${TOAST_LAYOUT.widgetCollapsedHeight} + ${TOAST_LAYOUT.gap})`,
  '--toast-right-desktop': TOAST_LAYOUT.widgetInset,
  // Desktop com o painel do widget aberto: o toast passa para a esquerda do painel, na mesma altura do fundo.
  '--toast-bottom-open': TOAST_LAYOUT.widgetInset,
  '--toast-right-open': `calc(${TOAST_LAYOUT.widgetInset} + ${TOAST_LAYOUT.widgetOpenWidth} + ${TOAST_LAYOUT.gap})`,
} as React.CSSProperties;

/** Atributo que o widget põe no <html> enquanto o painel está aberto (ver MarketplaceChatBubble). */
export const FLOATING_CHAT_ATTRIBUTE = 'data-floating-chat';

export const TOAST_MAX_VISIBLE = 3;
export const TOAST_DURATION_MS = { default: 4000, error: 6000 } as const;
export const TOAST_EXIT_MS = 160;
