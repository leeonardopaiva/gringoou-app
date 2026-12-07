import type { Metadata } from 'next';
import { BusinessPage } from '@/components/landing/BusinessPage';

const description =
  'Divulgue seu negócio à comunidade brasileira no exterior: visibilidade na sua região, vagas e uma página para sua empresa.';

export const metadata: Metadata = {
  title: 'Para Empresas · Gringoou',
  description,
  alternates: { canonical: '/landing/for-business' },
  openGraph: { title: 'Para Empresas · Gringoou', description, url: '/landing/for-business', siteName: 'Gringoou', type: 'website', locale: 'pt_BR', images: ['/landing/empresas-conversa.jpg'] },
};

export default function Page() {
  return <BusinessPage />;
}
