import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

const { validateWaitlistFields, hasWaitlistErrors, WAITLIST_FIELD_MESSAGES } = await import('@/lib/waitlist-form');
const { waitlistSchema } = await import('@/lib/waitlist');

const valid = { name: 'Marina Souza', email: 'marina@exemplo.com', country: 'United States' };

describe('formulário de lista de espera: validação do cliente', () => {
  test('dados válidos não geram erro', () => {
    assert.deepEqual(validateWaitlistFields(valid), {});
    assert.equal(hasWaitlistErrors(validateWaitlistFields(valid)), false);
  });

  test('tudo vazio gera as três mensagens do mockup', () => {
    assert.deepEqual(validateWaitlistFields({ name: '', email: '', country: '' }), {
      name: 'Informe seu nome.',
      email: 'Digite um e-mail válido.',
      country: 'Selecione o país.',
    });
    assert.equal(WAITLIST_FIELD_MESSAGES.country, 'Selecione o país.');
  });

  test('nome só com espaços ou com 1 letra é recusado', () => {
    assert.equal(validateWaitlistFields({ ...valid, name: '   ' }).name, 'Informe seu nome.');
    assert.equal(validateWaitlistFields({ ...valid, name: 'M' }).name, 'Informe seu nome.');
  });

  test('e-mails incompletos são recusados', () => {
    for (const email of ['marina', 'marina@', 'marina@exemplo', '@exemplo.com', 'ma rina@exemplo.com']) {
      assert.equal(validateWaitlistFields({ ...valid, email }).email, 'Digite um e-mail válido.', email);
    }
  });

  test('a opção inicial "Selecione o país" (valor vazio) nunca vale como país', () => {
    assert.equal(validateWaitlistFields({ ...valid, country: '' }).country, 'Selecione o país.');
    assert.equal(validateWaitlistFields({ ...valid, country: '  ' }).country, 'Selecione o país.');
  });

  test('o servidor continua recusando o que o cliente recusa', () => {
    assert.equal(waitlistSchema.safeParse({ ...valid, country: '' }).success, false);
    assert.equal(waitlistSchema.safeParse({ ...valid, email: 'marina@' }).success, false);
    assert.equal(waitlistSchema.safeParse(valid).success, true);
  });
});
