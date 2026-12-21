import type { Metadata } from 'next';
import { BrazilBusinessPage } from '@/components/landing/BrazilBusinessPage';
import { BRAZIL_BUSINESS_PATH } from '@/lib/brazil-landing';

const title = 'Gringoou | Leve sua empresa brasileira para o mundo';
const description =
  'Conecte sua empresa a brasileiros que vivem no exterior. Ofereça seus serviços, conquiste novos clientes e expanda seu negócio com o Gringoou.';

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: BRAZIL_BUSINESS_PATH },
  openGraph: { title, description, url: BRAZIL_BUSINESS_PATH, siteName: 'Gringoou', type: 'website', locale: 'pt_BR', images: ['/landing/empresas-conversa.jpg'] },
};

export default function Page() {
  return <BrazilBusinessPage />;
}
