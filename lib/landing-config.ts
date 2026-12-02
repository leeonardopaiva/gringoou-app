/**
 * Na fase de lista de interesse a landing não mostra caminho para o login. Para exibir o "Entrar"
 * (link abaixo do formulário e selo da comunidade), crie na Vercel a variável
 * NEXT_PUBLIC_LANDING_SIGNIN_LINK="true" e publique de novo (sem mexer no código).
 */
export const LANDING_SIGNIN_LINK_ENABLED = process.env.NEXT_PUBLIC_LANDING_SIGNIN_LINK === 'true';
