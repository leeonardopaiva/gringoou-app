import type { Metadata } from 'next';
import { ContactPage } from '@/components/landing/ContactPage';

const description =
  'Fale com a equipe do Gringoou: dúvidas, sugestões, parcerias, publicidade e imprensa. Conectando pessoas, negócios e oportunidades pelo mundo.';

export const metadata: Metadata = {
  title: 'Fale Conosco · Gringoou',
  description,
  alternates: { canonical: '/landing/contact' },
  openGraph: { title: 'Fale Conosco · Gringoou', description, url: '/landing/contact', siteName: 'Gringoou', type: 'website', locale: 'pt_BR', images: ['/landing/comunidade-selfie.jpg'] },
};

export default function Page() {
  return <ContactPage />;
}
