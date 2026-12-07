import type { Metadata } from 'next';
import { CommunityPage } from '@/components/landing/CommunityPage';

const description =
  'Encontre brasileiros na sua cidade, compartilhe experiências e descubra serviços e oportunidades na rede social do imigrante brasileiro.';

export const metadata: Metadata = {
  title: 'A Comunidade · Gringoou',
  description,
  alternates: { canonical: '/landing/community' },
  openGraph: { title: 'A Comunidade · Gringoou', description, url: '/landing/community', siteName: 'Gringoou', type: 'website', locale: 'pt_BR', images: ['/landing/comunidade-selfie.jpg'] },
};

export default function Page() {
  return <CommunityPage />;
}
