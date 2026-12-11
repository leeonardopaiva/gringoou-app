import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('Acesso rápido (barra inferior)', () => {
  const layout = read('components/Layout.tsx');
  test('só ícones: cada item tem aria-label, alvo de 44 px e aria-current', () => {
    assert.match(layout, /aria-label=\{badge > 0/);
    assert.match(layout, /h-11 w-11/);
    assert.match(layout, /aria-current=\{active \? 'page' : undefined\}/);
  });
  test('largura máxima de 260 px, fundo azul de marca, sem botão Publicar', () => {
    assert.match(layout, /max-w-\[260px\][^"]*rounded-full bg-brand-strong/);
    assert.doesNotMatch(layout, /compose=1/);
  });
});

describe('Gringo AI: saudação', () => {
  const parts = read('components/assistant/AssistantParts.tsx');
  test('com nome e sem nome', () => {
    assert.match(parts, /Sou o Gringo\. O que você busca\?/);
    assert.match(parts, /Oi! Sou o Gringo\. O que você busca\?/);
    assert.match(parts, /split\(\/\\s\+\/\)\[0\]/);
  });
  test('chips usam a mesma lista de atalhos da Home', () => {
    assert.match(read('components/search/CommunityAssistantModal.tsx'), /chips=\{HOME_SHORTCUTS\} extraChips=\{MORE_SHORTCUTS\}/);
    assert.match(read('views/Home.tsx'), /HOME_SHORTCUTS\.map/);
  });
});

describe('Convite no setup', () => {
  const dialog = read('components/app/InviteFriendDialog.tsx');
  test('Web Share API com cópia do link como alternativa, sem depender da flag', () => {
    assert.match(dialog, /navigator\.share/);
    assert.match(dialog, /navigator\.clipboard\.writeText/);
    assert.doesNotMatch(dialog, /landing-config|REFERRAL_INVITE_ENABLED/);
    assert.match(dialog, /Agora não/);
  });
});

describe('Fale conosco', () => {
  test('a página reutiliza o endpoint e o captcha existentes', () => {
    const hook = read('components/landing/useContactForm.ts');
    assert.match(hook, /fetch\('\/api\/contact'/);
    assert.match(hook, /captchaToken: captcha\.token/);
    assert.match(read('components/landing/LandingHeader.tsx'), /href: '\/landing\/contact'/);
  });
});

describe('Admin > E-mails do sistema', () => {
  const route = read('app/api/admin/email-templates/route.ts');
  const catalog = read('lib/email-templates.ts');
  test('só o administrador raiz lista e envia, com limite de envios e prefixo [TESTE]', () => {
    assert.equal((route.match(/requireRootSession\(\)/g) ?? []).length, 2);
    assert.match(route, /consumeRateLimit/);
    assert.match(route, /\[TESTE\]/);
  });
  test('o catálogo usa os mesmos construtores do envio real', () => {
    for (const builder of ['buildAccessGrantedEmail', 'buildAdModerationEmail', 'buildOrphanPaymentAlertEmail', 'buildContactEmail', 'buildEmailChangeHtml', 'buildMagicLinkEmailHtml', 'buildPasswordResetEmailHtml']) {
      assert.match(catalog, new RegExp(builder));
    }
    assert.match(read('lib/access-email.ts'), /buildAccessGrantedEmail\(\{ name, url: buildAccessInviteUrl/);
    assert.match(read('lib/ads/moderation-email.ts'), /= buildAdModerationEmail\(/);
    assert.match(read('lib/contact-notify.ts'), /\.\.\.buildContactEmail\(/);
  });
  test('item de menu e tela só para o administrador raiz; prévia em iframe sem scripts', () => {
    assert.match(read('components/admin/AdminShell.tsx'), /\/admin\/emails[^}]*rootOnly: true/);
    assert.match(read('components/app/workspaces/AdminWorkspace.tsx'), /emails: <EmailTemplatesSection/);
    assert.match(read('components/admin/EmailTemplatesSection.tsx'), /sandbox=""/);
  });
});

describe('E-mail de redefinição de senha', () => {
  const source = read('lib/email-auth.ts');
  test('sem caracteres quebrados (mojibake) e montado direto no layout, sem troca de texto do outro e-mail', () => {
    assert.doesNotMatch(source, /Ã|Â/);
    const body = source.slice(source.indexOf('buildPasswordResetEmailHtml'));
    assert.doesNotMatch(body.slice(0, body.indexOf('export async function') > 0 ? body.indexOf('export async function') : 800), /replaceAll\(/);
    assert.match(body, /renderEmailLayout/);
    assert.match(body, /Se você não solicitou/);
  });
});
