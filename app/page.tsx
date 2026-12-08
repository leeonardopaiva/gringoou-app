import type { Metadata } from 'next';
import { LandingShell } from '@/components/landing/LandingShell';
import { LandingHero } from '@/components/landing/LandingHero';

export const metadata: Metadata = {
  title: 'Gringoou — A comunidade brasileira no exterior',
  description:
    'Conecte-se com brasileiros ao redor do mundo em uma rede feita por imigrantes para imigrantes.',
};

export default function LandingPage() {
  return (
    // Mesmo casco das demais páginas da landing (cabeçalho, fundo e rodapé idênticos).
    <LandingShell active="home">
      <LandingHero />
    </LandingShell>
  );
}
