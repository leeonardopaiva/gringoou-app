import { LandingShell } from '@/components/landing/LandingShell';
import { LandingHero } from '@/components/landing/LandingHero';

// Mesmo título e descrição da página inicial: o middleware entrega esta versão em "/" para acessos do Brasil.
export { metadata } from '@/app/page';

export default function BrazilLandingPage() {
  return (
    <LandingShell active="home" brazil>
      <LandingHero brazil />
    </LandingShell>
  );
}
