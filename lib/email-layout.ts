/**
 * Layout único de todos os e-mails do sistema (sem banco, sem 'server-only': é usado pelos construtores,
 * pela prévia do painel e pelos testes). Cada e-mail só informa o conteúdo; o visual vem do modelo escolhido
 * por quem administra em Admin > E-mails do sistema.
 *
 * Para criar um modelo novo: acrescente uma entrada em EMAIL_MODELS (e a imagem em public/assets/email).
 * Ele aparece sozinho na tela de escolha.
 */

export type EmailModelDefinition = {
  label: string;
  description: string;
  /** Imagem do topo (em public/assets/email) e a largura em que aparece. */
  logo: { file: string; width: number; height: number; alt: string };
};

export const EMAIL_MODELS = {
  default: {
    label: 'Padrão (Gringoou)',
    description: 'Logo Gringoou no topo.',
    logo: { file: 'gringoou-logo.png', width: 196, height: 52, alt: 'Gringoou' },
  },
  gringo: {
    label: 'Gringo',
    description: 'Logo Gringo (com a estrela) no topo.',
    logo: { file: 'gringo-logo.png', width: 165, height: 47, alt: 'Gringo' },
  },
} as const satisfies Record<string, EmailModelDefinition>;

export type EmailModel = keyof typeof EMAIL_MODELS;
export const DEFAULT_EMAIL_MODEL: EmailModel = 'default';
export const EMAIL_MODEL_KEYS = Object.keys(EMAIL_MODELS) as EmailModel[];
export const isEmailModel = (value: unknown): value is EmailModel => typeof value === 'string' && Object.hasOwn(EMAIL_MODELS, value);

/** As imagens dos e-mails precisam de endereço público: o destinatário não enxerga o seu localhost. */
const ASSET_BASE = 'https://www.gringoou.com/assets/email';

export const escapeEmailHtml = (value: string) =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll("'", '&#39;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Texto simples (escapado) ou HTML já escapado por quem chama. */
export type EmailParagraph = string | { html: string };

export type EmailLayoutInput = {
  model?: EmailModel;
  /** Título em azul; "\n" vira quebra de linha. */
  title: string;
  /** Texto oculto que aparece ao lado do assunto na caixa de entrada. */
  preheader?: string;
  paragraphs?: EmailParagraph[];
  /** HTML extra, já escapado, depois dos parágrafos (caixas de aviso, detalhes). */
  bodyHtml?: string;
  cta?: { label: string; url: string };
  /** Frase em destaque abaixo do botão (prazo, validade). */
  note?: string;
  /** Texto pequeno e cinza depois da linha divisória (motivo de receber, "ignore se não foi você"). */
  footnote?: string;
};

const FONT = "Inter,'Segoe UI',Roboto,Arial,Helvetica,sans-serif";
const BLUE = '#0066c0';
const BLUE_DARK = '#00428a';

const lines = (text: string) => escapeEmailHtml(text).replaceAll('\n', '<br>');

export const renderEmailLayout = ({ model = DEFAULT_EMAIL_MODEL, title, preheader, paragraphs = [], bodyHtml = '', cta, note, footnote }: EmailLayoutInput) => {
  const { logo } = EMAIL_MODELS[isEmailModel(model) ? model : DEFAULT_EMAIL_MODEL];
  const plainTitle = title.replace(/\s*\n\s*/g, ' ');
  const body = paragraphs
    .map((paragraph) => `<p style="margin:0 auto 14px;max-width:470px;font-size:17px;line-height:27px;color:#23272b;">${typeof paragraph === 'string' ? lines(paragraph) : paragraph.html}</p>`)
    .join('');
  const button = cta
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:34px auto 0;">
                <tr>
                  <td align="center" bgcolor="${BLUE}" style="border-radius:999px;background-color:${BLUE};border-right:6px solid ${BLUE_DARK};border-bottom:6px solid ${BLUE_DARK};">
                    <a href="${escapeEmailHtml(cta.url)}" style="display:inline-block;padding:17px 38px;font-family:${FONT};font-size:19px;line-height:24px;font-weight:700;color:#ffffff;text-decoration:none;">${escapeEmailHtml(cta.label)}</a>
                  </td>
                </tr>
              </table>`
    : '';

  return `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${escapeEmailHtml(plainTitle)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f5f6f8;font-family:${FONT};color:#23272b;">
    ${preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeEmailHtml(preheader)}</div>` : ''}
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#f5f6f8;">
      <tr>
        <td align="center" style="padding:44px 16px 52px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;">
            <tr>
              <td align="center" style="padding:0 0 46px;">
                <img src="${ASSET_BASE}/${logo.file}" width="${logo.width}" height="${logo.height}" alt="${escapeEmailHtml(logo.alt)}" style="display:block;width:${logo.width}px;max-width:70%;height:auto;margin:0 auto;border:0;outline:none;text-decoration:none;">
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:0 20px;text-align:center;">
                <h1 style="margin:0 0 18px;font-family:${FONT};font-size:31px;line-height:39px;font-weight:800;letter-spacing:-0.5px;color:${BLUE};">${lines(title)}</h1>
                ${body}
                ${bodyHtml}
                ${button}
                ${note ? `<p style="margin:38px auto 0;max-width:420px;font-size:18px;line-height:30px;font-weight:700;color:#004a8f;">${lines(note)}</p>` : ''}
                ${footnote ? `<div style="width:66%;margin:44px auto 26px;border-top:1px solid #d9dde1;font-size:0;line-height:0;">&nbsp;</div>
                <p style="margin:0 auto;max-width:460px;font-size:13px;line-height:21px;color:#8b9096;">${lines(footnote)}</p>` : ''}
                <img src="${ASSET_BASE}/footer-brand.png" width="320" height="34" alt="A primeira rede social do imigrante brasileiro." style="display:block;width:320px;max-width:90%;height:auto;margin:42px auto 0;border:0;outline:none;text-decoration:none;">
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
};
