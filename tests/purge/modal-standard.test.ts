import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('modais: botões redondos, centralizados e fundo branco neutro', () => {
  test('o rodapé do Modal centraliza os botões e o cartão usa a superfície (sem degradê nem cinza)', () => {
    const modal = read('components/ui/Modal.tsx');
    assert.match(modal, /flex shrink-0 flex-wrap items-center justify-center gap-3/);
    assert.equal(/justify-end gap-3/.test(modal), false);
    assert.equal(/gradient|bg-slate|bg-gray|bg-wash/.test(modal), false);
    assert.match(modal, /bg-surface/);
  });

  test('regra global tira os cinzas de dentro de [role=dialog] e usa o token da superfície', () => {
    const css = read('app/globals.css');
    assert.match(css, /\[role="dialog"\]\[aria-modal="true"\] :is\([^)]*\.bg-slate-50[^)]*\.bg-wash-1[^)]*\)\s*\{\s*background-color: var\(--color-surface\);/);
  });

  test('as ações dos modais usam o Button padrão (pílula), não botões soltos com cantos diferentes', () => {
    for (const path of ['app/inbox/InboxClient.tsx', 'components/groups/CreateGroupModal.tsx', 'views/PublicGroup.tsx', 'views/AdminPanel.tsx']) {
      assert.match(read(path), /import \{[^}]*\bButton\b[^}]*\} from '[^']*ui(\/Button)?'/, `${path} sem Button`);
    }
    const inbox = read('app/inbox/InboxClient.tsx');
    assert.equal(/className="rounded-full bg-red-600 px-5 py-2/.test(inbox), false);
    assert.equal(/className="rounded-full bg-brand-strong px-5 py-2/.test(inbox), false);
    assert.equal(/theme-bg theme-shadow w-full rounded-2xl/.test(read('components/groups/CreateGroupModal.tsx')), false);
    assert.match(read('components/ui/Button.tsx'), /rounded-full/);
  });
});
