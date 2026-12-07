import assert from 'node:assert/strict';
import { after, beforeEach, describe, test } from 'node:test';

process.env.NEXTAUTH_SECRET = 'segredo-de-teste-local-apenas';
delete process.env.ADMIN_MFA_REQUIRED;

const { makeUser, makeBusiness, prisma, wipeAll } = await import('./support/fixtures.ts');
const { setTestSession } = await import('./support/next-auth-stub.mjs');
const businessRoute = await import('@/app/api/businesses/[businessId]/route');
const { adCreativeStepSchema } = await import('@/lib/ads/validation');
const { jobSchema, housingSchema } = await import('@/lib/validators');
const { isInvalidEmailSender } = await import('@/lib/email-auth');

const put = (businessId: string, body: unknown) =>
  businessRoute.PUT(
    new Request('http://localhost/api/businesses/x', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) }),
    { params: Promise.resolve({ businessId }) },
  );

const BAD = ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', 'ftp://x', 'file:///etc/passwd', 'vbscript:msgbox(1)'];

describe('endereços de usuário: só http(s)', () => {
  beforeEach(async () => { await wipeAll(); setTestSession(null); });
  after(async () => { await wipeAll(); await prisma.$disconnect(); });

  test('PUT de negócio recusa esquemas perigosos em site, imagem e galeria (400) e não grava nada', async () => {
    const owner = await makeUser({ regionKey: 'test', onboardingCompleted: true });
    const business = await makeBusiness(owner.id, { website: 'https://antes.example.com', imageUrl: 'https://antes.example.com/a.png' });
    setTestSession(owner.id);
    for (const bad of BAD) {
      for (const body of [{ website: bad }, { imageUrl: bad }, { galleryUrls: [bad] }, { galleryUrls: ['https://ok.example.com/a.png', bad] }]) {
        const res = await put(business.id, body);
        assert.equal(res.status, 400, `${JSON.stringify(body)} deveria dar 400`);
      }
    }
    const after = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(after.website, 'https://antes.example.com');
    assert.equal(after.imageUrl, 'https://antes.example.com/a.png');
    assert.deepEqual(after.galleryUrls, []);
  });

  test('PUT de negócio aceita http(s) válido, completa o https, limpa com texto vazio e ignora campo ausente', async () => {
    const owner = await makeUser({ regionKey: 'test', onboardingCompleted: true });
    const business = await makeBusiness(owner.id, { description: 'Descrição anterior do negócio' });
    setTestSession(owner.id);

    let res = await put(business.id, { website: 'https://novo.example.com/pagina', imageUrl: 'http://img.example.com/c.png', galleryUrls: ['https://img.example.com/1.png', 'https://img.example.com/2.png'] });
    assert.equal(res.status, 200);
    let row = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(row.website, 'https://novo.example.com/pagina');
    assert.equal(row.imageUrl, 'http://img.example.com/c.png');
    assert.deepEqual(row.galleryUrls, ['https://img.example.com/1.png', 'https://img.example.com/2.png']);

    res = await put(business.id, { website: 'meusite.com' });
    assert.equal(res.status, 200);
    row = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(row.website, 'https://meusite.com');
    assert.equal(row.imageUrl, 'http://img.example.com/c.png', 'campo ausente não muda');
    assert.equal(row.galleryUrls.length, 2, 'galeria ausente não muda');

    res = await put(business.id, { website: '', description: 'Outra descrição do negócio' });
    assert.equal(res.status, 200);
    row = await prisma.business.findUniqueOrThrow({ where: { id: business.id } });
    assert.equal(row.website, null);
    assert.equal(row.description, 'Outra descrição do negócio');
  });

  test('PUT de negócio: corpo quebrado volta 400, e quem não é dono continua com 403', async () => {
    const owner = await makeUser({ regionKey: 'test', onboardingCompleted: true });
    const stranger = await makeUser({ regionKey: 'test', onboardingCompleted: true });
    const business = await makeBusiness(owner.id);
    setTestSession(owner.id);
    assert.equal((await put(business.id, '{quebrado')).status, 400);
    setTestSession(stranger.id);
    assert.equal((await put(business.id, { website: 'https://ok.example.com' })).status, 403);
    setTestSession(null);
    assert.equal((await put(business.id, { website: 'https://ok.example.com' })).status, 401);
  });

  test('anúncio: imagem e destino de link externo só aceitam http(s)', () => {
    const base = { goal: 'EXTERNAL_URL', headline: 'Título', description: 'Descrição longa o bastante', ctaLabel: 'Saiba mais' };
    assert.equal(adCreativeStepSchema.safeParse({ ...base, imageUrl: 'https://img.example.com/a.png', destination: 'https://loja.example.com' }).success, true);
    for (const bad of BAD) {
      assert.equal(adCreativeStepSchema.safeParse({ ...base, imageUrl: 'https://img.example.com/a.png', destination: bad }).success, false, `destino ${bad}`);
      assert.equal(adCreativeStepSchema.safeParse({ ...base, imageUrl: bad, destination: 'https://loja.example.com' }).success, false, `imagem ${bad}`);
    }
  });

  test('vagas e moradia: galeria só com http(s)', () => {
    const job = { title: 'Vaga teste', company: 'Empresa', description: 'Descrição da vaga com tamanho', employmentType: 'Integral', locationLabel: 'Miami, FL' };
    assert.equal(jobSchema.safeParse({ ...job, galleryUrls: ['https://img.example.com/1.png'] }).success, true);
    for (const bad of BAD) assert.equal(jobSchema.safeParse({ ...job, galleryUrls: [bad] }).success, false, `vaga ${bad}`);
    assert.equal(jobSchema.safeParse({ ...job, galleryUrls: Array.from({ length: 7 }, (_, i) => `https://img.example.com/${i}.png`) }).success, false, 'mais de 6 fotos');
    const housing = { title: 'Quarto teste', description: 'Descrição do quarto com tamanho', propertyType: 'Quarto', locationLabel: 'Miami, FL', price: 'US$ 900' };
    assert.equal(housingSchema.safeParse({ ...housing, galleryUrls: ['https://img.example.com/1.png'] }).success, true);
    for (const bad of BAD) assert.equal(housingSchema.safeParse({ ...housing, galleryUrls: [bad] }).success, false, `moradia ${bad}`);
  });

  test('remetente de e-mail: vazio ou .local é recusado em produção', () => {
    for (const from of [undefined, '', '   ', 'Gringoou <noreply@gringoou.local>', 'noreply@gringoou.LOCAL', 'Gringoou <>']) assert.equal(isInvalidEmailSender(from), true, String(from));
    for (const from of ['Gringoou <no-reply@gringoou.com>', 'no-reply@gringoou.com']) assert.equal(isInvalidEmailSender(from), false, from);
  });
});
