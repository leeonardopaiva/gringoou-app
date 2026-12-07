import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { restoreCityAccents } from '@/lib/server/cities';

describe('restoreCityAccents (cidade digitada sem acento)', () => {
  test('recoloca o acento no nome da cidade e mantém o resto do texto', () => {
    assert.equal(restoreCityAccents('Sao Paulo, SP'), 'São Paulo, SP');
    assert.equal(restoreCityAccents('sao paulo'), 'São Paulo');
  });

  test('não mexe no que já está certo, no que não tem acento na base ou não está na base', () => {
    assert.equal(restoreCityAccents('São Paulo, SP'), 'São Paulo, SP');
    assert.equal(restoreCityAccents('Orlando, FL'), 'Orlando, FL');
    assert.equal(restoreCityAccents('Cidade Inventada, XX'), 'Cidade Inventada, XX');
  });

  test('vazio e nulo passam como vieram', () => {
    assert.equal(restoreCityAccents(''), '');
    assert.equal(restoreCityAccents(null), null);
  });
});
