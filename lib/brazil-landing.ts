// Versão Brasil da landing. Sem imports de servidor: o middleware (Edge) e os componentes usam estas constantes.

/**
 * Chave de retorno: com `false`, acessos bloqueados do Brasil voltam a ver a tela de região indisponível
 * (app/region-unavailable) e /negocios-brasileiros deixa de ser liberada para eles.
 */
export const BRAZIL_LANDING_ENABLED = true;

export const BRAZIL_COUNTRY_CODE = 'BR';
export const BRAZIL_LANDING_PATH = '/landing/brazil';
export const BRAZIL_BUSINESS_PATH = '/negocios-brasileiros';

/** País gravado no cadastro. "Brazil" aparece quando o botão de localização responde em inglês. */
export const BRAZIL_COUNTRY_NAME = 'Brasil';
export const BRAZIL_COUNTRY_ALIASES = [BRAZIL_COUNTRY_NAME, 'Brazil'];

// Fotos e ícones de public/landing: sem isto o bloqueio por país também barraria as imagens da página.
const LANDING_ASSET = /^\/landing\/[^/]+\.(?:jpg|jpeg|png|svg|webp)$/;

export const isBrazilCountry = (code?: string | null) => BRAZIL_LANDING_ENABLED && code?.trim().toUpperCase() === BRAZIL_COUNTRY_CODE;

// Comunidade e Fale conosco são informativas; /api/contact envia a mensagem e entrega o captcha dos formulários.
const BRAZIL_OPEN_PATHS = [BRAZIL_BUSINESS_PATH, '/landing/community', '/landing/contact', '/api/contact'];

/** Caminhos que um acesso bloqueado do Brasil pode abrir sem ser desviado para a landing Brasil. */
export const isBrazilOpenPath = (pathname: string) =>
  BRAZIL_OPEN_PATHS.includes(pathname) || pathname.startsWith('/_vercel/') || LANDING_ASSET.test(pathname);
