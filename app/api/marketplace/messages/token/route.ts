import { NextResponse } from 'next/server';
import { getServerAuthSession } from '@/lib/auth';
import { generateAblyClientToken } from '@/lib/ably';

export async function GET(request: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
  }

  // Conversa aberta agora (opcional): entra na permissão se for da própria pessoa.
  const conversationId = new URL(request.url).searchParams.get('conversation');
  const details = await generateAblyClientToken(session.user.id, { conversationId });

  if (!details?.token) {
    // Return a more graceful error that the client can handle
    return NextResponse.json({ error: 'Realtime não disponível', token: null }, { status: 503 });
  }

  // Formato TokenDetails: o cliente do Ably usa este mesmo endereço para renovar o token.
  return NextResponse.json({ ...details });
}