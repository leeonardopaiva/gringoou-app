/**
 * Na fase de lista de interesse a landing não mostra caminho para o login. Para exibir o "Entrar"
 * (link abaixo do formulário e selo da comunidade), crie na Vercel a variável
 * NEXT_PUBLIC_LANDING_SIGNIN_LINK="true" e publique de novo (sem mexer no código).
 */
export const LANDING_SIGNIN_LINK_ENABLED = process.env.NEXT_PUBLIC_LANDING_SIGNIN_LINK === 'true';

/**
 * Convite a um amigo (depois do cadastro na lista e no fim do setup). Só a interface existe: ainda não há
 * endpoint que envie o convite. Enquanto NEXT_PUBLIC_REFERRAL_INVITE não for "true", o formulário não aparece
 * para o público (o styleguide sempre mostra).
 */
export const REFERRAL_INVITE_ENABLED = process.env.NEXT_PUBLIC_REFERRAL_INVITE === 'true';
