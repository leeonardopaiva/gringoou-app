import type { Metadata } from 'next';
import { AccessBlockedContent } from '@/components/app/AccessBlockedContent';

export const metadata: Metadata = {
  title: 'Gringoou - acesso bloqueado',
  description: 'Seu acesso não está liberado no momento.',
};

export default async function AccessBlockedPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AccessBlockedContent noAccountYet={error === 'AccessDenied'} />;
}
