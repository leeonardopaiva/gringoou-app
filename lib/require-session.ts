import { NextResponse } from 'next/server';

/**
 * Resposta das rotas de leitura quando não há sessão válida. O middleware só confere o cookie; quem sabe se
 * a conta ainda existe é a sessão lida no servidor.
 */
export const sessionEnded = () =>
  NextResponse.json({ error: 'Sua sessão expirou. Entre novamente para continuar.' }, { status: 401 });
