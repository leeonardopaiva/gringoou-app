import { z } from 'zod';
import '@/lib/zod-messages';

/** Perfis e segmentos do cadastro empresarial (/negocios-brasileiros). Gravados como texto no payload. */
export const BUSINESS_PROFILES = [
  'Empresa',
  'Profissional autônomo',
  'Prestador de serviços',
  'Empreendedor',
  'Loja ou comércio eletrônico',
] as const;

export const BUSINESS_SEGMENTS = [
  'Saúde e bem-estar',
  'Educação e desenvolvimento',
  'Consultoria e serviços especializados',
  'Marketing e tecnologia',
  'Produtos e comércio eletrônico',
  'Mercado imobiliário e financeiro',
  'Turismo e experiências',
  'Profissionais autônomos',
  'Empresas e empreendedores',
] as const;

export const BUSINESS_CONSENT_TEXT = 'Aceito os Termos de Uso e a Política de Privacidade.';

/** Só dígitos e a pontuação usual de telefone, com 8 a 15 dígitos (limite E.164). */
export const isValidWhatsapp = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return /^[\d\s()+.-]+$/.test(value) && digits.length >= 8 && digits.length <= 15;
};

const businessSchema = z.object({
  company: z.string().trim().min(2).max(120),
  whatsapp: z.string().trim().max(30).refine(isValidWhatsapp),
  profile: z.enum(BUSINESS_PROFILES),
  segment: z.enum(BUSINESS_SEGMENTS),
  termsAccepted: z.literal(true),
});

// Kept free of Prisma imports so the client form can share the same rules.
// Name, email and country are all required: without them the list cannot be used to invite
// people or to decide which region to open next.
export const waitlistSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Informe seu e-mail.')
    .max(254)
    .email('Use um e-mail válido.'),
  name: z
    .string({ message: 'Informe seu nome.' })
    .trim()
    .min(2, 'Informe seu nome.')
    .max(80, 'Nome muito longo.'),
  country: z
    .string({ message: 'Selecione o seu país.' })
    .trim()
    .min(2, 'Selecione o seu país.')
    .max(60, 'País muito longo.'),
  // Honeypot: real users never fill this hidden field.
  website: z.string().max(0).optional(),
  // Só o cadastro empresarial envia este bloco; os demais formulários continuam como antes.
  business: businessSchema.optional(),
});

export type WaitlistInput = z.infer<typeof waitlistSchema>;
