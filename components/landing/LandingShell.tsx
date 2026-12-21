import type { ReactNode } from 'react';
import { LandingHeader, type LandingNavKey } from './LandingHeader';
import { LandingFooter } from './LandingFooter';

/**
 * Casco único de todas as páginas públicas da landing (/, /landing/community, /landing/for-business,
 * /landing/contact): mesmo fundo, mesmo cabeçalho e mesmo rodapé. Assim o topo não muda de posição, largura
 * nem espaçamento ao navegar. Landing sempre clara (`theme-light`).
 */
export function LandingShell({ active = 'home', brazil = false, children }: { active?: LandingNavKey; /** Versão Brasil: muda o destino de "Para empresas". */ brazil?: boolean; children: ReactNode }) {
  return (
    <div className="theme-light flex min-h-dvh flex-col overflow-x-clip bg-wash-2">
      <LandingHeader active={active} brazil={brazil} />
      {children}
      <LandingFooter />
    </div>
  );
}
