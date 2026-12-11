import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

describe('texto "Acesso restrito ao Super Administrador."', () => {
  test('a frase antiga não existe em arquivos versionados e a nova existe nas 3 línguas', () => {
    const found = (() => {
      try { return execFileSync('git', ['grep', '-n', '-i', 'exclusiva do administrador raiz', '--', '.', ':!tests/purge/toast-and-super-admin.test.ts'], { cwd: root, encoding: 'utf8' }); } catch { return ''; }
    })();
    assert.equal(found.trim(), '', 'a frase antiga ainda aparece');
    assert.match(read('components/admin/RootOnly.tsx'), /tx\('Acesso restrito ao Super Administrador\.'\)/);
    const en = JSON.parse(read('lib/i18n/translations/en-US.json'));
    const es = JSON.parse(read('lib/i18n/translations/es.json'));
    assert.equal(en['Acesso restrito ao Super Administrador.'], 'Access restricted to the Super Administrator.');
    assert.equal(es['Acesso restrito ao Super Administrador.'], 'Acceso restringido al Super Administrador.');
  });

  test('as telas só do administrador raiz (E-mails do sistema e Disjuntores) passam pelo mesmo aviso', () => {
    const workspace = read('components/app/workspaces/AdminWorkspace.tsx');
    assert.match(workspace, /features: <BreakersSection \/>/);
    assert.match(workspace, /<RootOnly>\{rootSections\[segment\]\}<\/RootOnly>/);
    assert.match(workspace, /EmailTemplatesSection/);
  });
});

describe('toast novo', () => {
  const card = read('components/feedback/ToastCard.tsx');
  const provider = read('components/feedback/ToastProvider.tsx');
  const layout = read('components/feedback/toast-layout.ts');

  test('sem hex solto no cartão, no provedor e no layout', () => {
    for (const [name, source] of [['ToastCard', card], ['ToastProvider', provider], ['toast-layout', layout]] as const) {
      assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(source), false, `${name} tem cor solta`);
    }
  });

  test('o contêiner usa safe-area e as constantes do widget e da navegação (nada de número solto)', () => {
    assert.match(layout, /env\(safe-area-inset-bottom\)/);
    assert.match(layout, /widgetCollapsedHeight/);
    assert.match(layout, /widgetOpenWidth/);
    assert.match(layout, /bottomNavHeight/);
    assert.match(provider, /style=\{toastLayoutVars\}/);
    assert.match(provider, /bottom-\[var\(--toast-bottom-mobile\)\]/);
    assert.match(provider, /lg:bottom-\[var\(--toast-bottom-desktop\)\] lg:right-\[var\(--toast-right-desktop\)\]/);
    // Os valores que o toast usa para desviar do widget e da navegação batem com os componentes reais.
    assert.match(read('components/marketplace/MarketplaceChatBubble.tsx'), /fixed bottom-4 right-4/);
    assert.match(read('components/marketplace/MarketplaceChatBubble.tsx'), /h-12 w-60/);
    assert.match(read('components/marketplace/MarketplaceChatBubble.tsx'), /w-96/);
    assert.match(read('components/Layout.tsx'), /h-\[60px\]/);
    assert.match(layout, /widgetInset: '1rem'/);
    assert.match(layout, /widgetCollapsedHeight: '3rem'/);
    assert.match(layout, /widgetOpenWidth: '24rem'/);
    assert.match(layout, /bottomNavHeight: '60px'/);
  });

  test('z-index do Toast da escala (160, acima do Modal), no máximo 3 e sem duplicar mensagem', () => {
    assert.match(provider, /z-\[160\]/);
    assert.match(layout, /TOAST_MAX_VISIBLE = 3/);
    assert.match(provider, /slice\(-TOAST_MAX_VISIBLE\)/);
    assert.match(provider, /toast\.message === safeMessage && toast\.tone === tone/);
    assert.match(layout, /default: 4000, error: 6000/);
  });

  test('role correto por variante e ícone escondido de leitores de tela', () => {
    assert.ok(card.includes("toastRole = (tone: ToastCardTone) => (tone === 'error' || tone === 'warning' ? 'alert' : 'status')"));
    assert.match(card, /aria-live=\{toastRole\(tone\) === 'status' \? 'polite' : 'assertive'\}/);
    assert.equal((card.match(/aria-hidden="true"/g) ?? []).length >= 5, true);
    assert.match(card, /h-10 w-10/, 'X com área de toque de 40 px');
    assert.match(card, /event\.key === 'Escape'/);
  });

  test('pausa com mouse e foco, não rouba o foco, animação respeita movimento reduzido', () => {
    assert.match(card, /onMouseEnter=\{onPause\}/);
    assert.match(card, /onFocus=\{onPause\}/);
    assert.equal(/\.focus\(\)|autoFocus/.test(card + provider), false);
    const css = read('app/globals.css');
    assert.match(css, /@keyframes toast-in[\s\S]*translateY\(8px\)/);
    assert.match(css, /animation: toast-in 200ms ease-out/);
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.toast-enter, \.toast-leave \{ animation: none; \}/);
  });

  test('a API pública do toast não mudou e o styleguide documenta as variantes', () => {
    assert.match(provider, /showToast: \(message: string, tone\?: ToastTone, durationMs\?: number, options\?: ToastOptions\) => void;/);
    assert.match(provider, /export type ToastTone = 'success' \| 'error' \| 'info' \| 'warning';/);
    assert.match(provider, /actionLabel\?: string;\s*onAction\?: \(\) => void;/);
    const sg = read('app/styleguide/page.tsx');
    for (const tone of ['success', 'error', 'warning', 'info']) assert.match(sg, new RegExp(`<ToastCard tone="${tone}"`));
    assert.match(sg, /index="20"/);
  });

  test('avisos inline que existem por regra de negócio continuam como estavam', () => {
    assert.match(read('components/admin/BreakersBanner.tsx'), /role="status"/);
    assert.match(read('components/admin/ReleaseAccessModal.tsx'), /A liberação de acessos está pausada/);
    assert.match(read('components/admin/ReleaseReviewPanel.tsx'), /role=/);
  });
});
