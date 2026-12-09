import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('campo de imagem (upload reutilizado)', () => {
  const field = read('components/forms/CloudinaryImageField.tsx');

  test('lixeira em ícone ao lado do "Alterar", sem o botão solto "Remover imagem" abaixo da imagem', () => {
    assert.match(field, /aria-label=\{tx\('Remover imagem'\)\}/);
    assert.match(field, /<Trash2 size=\{14\} aria-hidden="true" \/>/);
    assert.equal(/inline-flex min-h-9 items-center gap-2 rounded-full border border-red-100/.test(field), false);
    // As duas ações ficam no mesmo grupo sobre a imagem, fora do botão da imagem.
    assert.match(field, /absolute bottom-2 right-2 flex items-center gap-1\.5">[\s\S]*tx\('Alterar'\)[\s\S]*Trash2/);
  });

  test('o selo indicativo não fica em caixa alta (campo de imagem e editor de imagem)', () => {
    assert.match(field, /<Badge tone="neutro"[^>]*normal-case/);
    assert.match(read('components/ui/ImageEditMenu.tsx'), /<Badge tone="neutro"[^>]*normal-case/);
  });
});

describe('campo de imagem: largura e ações dentro do contêiner', () => {
  const field = readFileSync(new URL('../../components/forms/CloudinaryImageField.tsx', import.meta.url), 'utf8');
  test('o contêiner define largura e altura, o botão da imagem ocupa 100% e as ações ficam dentro dele', () => {
    assert.match(field, /<div className="relative max-w-full" style=\{\{ width, height \}\}>/);
    assert.match(field, /group relative block h-full w-full max-w-full/);
    assert.equal(/w-fit/.test(field), false);
  });
});

describe('editar perfil: sem piscar, botões em pílula', () => {
  const profile = readFileSync(new URL('../../views/Profile.tsx', import.meta.url), 'utf8');
  test('recarregar o perfil em segundo plano não volta ao esqueleto da tela', () => {
    assert.match(profile, /if \(!profileLoadedRef\.current\) setLoading\(true\);/);
    assert.match(profile, /profileLoadedRef\.current = true;/);
  });
  test('o modal não tem rolagem dupla nem cartão cinza interno', () => {
    assert.equal(/<Modal[^>]*className="[^"]*(overflow-y-auto|max-h-\[90dvh\])/.test(profile), false);
    assert.match(profile, /const EditorCard[^\n]*\n\s*<div className="space-y-4">\{children\}<\/div>/);
  });
  test('Salvar e Cancelar do modal são pílulas (rounded-full), centralizados', () => {
    const primary = profile.slice(profile.indexOf('const PrimaryButton'), profile.indexOf('export default Profile'));
    assert.equal(/rounded-2xl/.test(primary), false);
    assert.equal((primary.match(/rounded-full/g) ?? []).length >= 2, true);
    assert.match(profile, /<div className="flex flex-wrap justify-center gap-3">\{children\}<\/div>/);
  });
});
