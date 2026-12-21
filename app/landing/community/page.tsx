import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { isBrazilCountry } from '@/lib/brazil-landing';
import { CommunityPage } from '@/components/landing/CommunityPage';

const description =
  'Encontre brasileiros na sua cidade, compartilhe experiências e descubra serviços e oportunidades na rede social do imigrante brasileiro.';

export const metadata: Metadata = {
  title: 'A Comunidade · Gringoou',
  description,
  alternates: { canonical: '/landing/community' },
  openGraph: { title: 'A Comunidade · Gringoou', description, url: '/landing/community', siteName: 'Gringoou', type: 'website', locale: 'pt_BR', images: ['/landing/comunidade-selfie.jpg'] },
};

export default async function Page() {
  const brazil = isBrazilCountry((await headers()).get('x-vercel-ip-country'));
  return <CommunityPage brazil={brazil} />;
}
