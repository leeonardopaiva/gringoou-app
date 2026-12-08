import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';

// Os campos do formulário não têm label visível (só placeholder), então cada um precisa de um <label> sr-only
// ligado por htmlFor ao id do campo, para ter nome acessível.
const source = readFileSync(new URL('../../components/landing/WaitlistForm.tsx', import.meta.url), 'utf8');

describe('formulário de lista de espera: nome acessível dos campos', () => {
  for (const field of ['name', 'email', 'country']) {
    test(`campo ${field} tem label sr-only ligado ao id`, () => {
      assert.match(source, new RegExp('<FieldLabel htmlFor=\\{`\\$\\{idPrefix\\}-' + field + '`\\} className="sr-only">'));
      assert.match(source, new RegExp('id=\\{`\\$\\{idPrefix\\}-' + field + '`\\}'));
    });
  }
});
