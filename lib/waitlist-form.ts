// Regras do formulário de lista de espera no cliente. Sem imports de Prisma/servidor: o mesmo arquivo
// é usado pelo componente e pelos testes. O servidor continua validando tudo de novo (lib/waitlist.ts).

import { waitlistSchema } from '@/lib/waitlist';
import { isValidBrazilPhone } from '@/lib/input-masks';

export type WaitlistRole = 'member' | 'business';
export type WaitlistField = 'name' | 'email' | 'country';
export type WaitlistFieldErrors = Partial<Record<WaitlistField, string>>;

export const WAITLIST_FIELD_MESSAGES: Record<WaitlistField, string> = {
  name: 'Informe seu nome.',
  email: 'Digite um e-mail válido.',
  country: 'Selecione o país.',
};

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;

export function validateWaitlistFields(values: { name: string; email: string; country: string }): WaitlistFieldErrors {
  const errors: WaitlistFieldErrors = {};
  // O servidor exige pelo menos 2 letras no nome; o cliente segue a mesma regra para não ir e voltar à toa.
  if (values.name.trim().length < 2) errors.name = WAITLIST_FIELD_MESSAGES.name;
  if (!EMAIL_PATTERN.test(values.email.trim())) errors.email = WAITLIST_FIELD_MESSAGES.email;
  // Vazio é a opção "Selecione o país": nunca vale como país.
  if (values.country.trim().length < 2) errors.country = WAITLIST_FIELD_MESSAGES.country;
  return errors;
}

export const hasWaitlistErrors = (errors: WaitlistFieldErrors) => Object.keys(errors).length > 0;

// Cadastro empresarial (/negocios-brasileiros).
export type BusinessLeadValues = {
  name: string;
  company: string;
  email: string;
  whatsapp: string;
  profile: string;
  segment: string;
  termsAccepted: boolean;
};
export type BusinessLeadField = keyof BusinessLeadValues;
export type BusinessLeadErrors = Partial<Record<BusinessLeadField, string>>;

export const BUSINESS_LEAD_MESSAGES = {
  required: 'Preencha este campo para continuar.',
  email: 'Informe um endereço de e-mail válido.',
  whatsapp: 'Informe um WhatsApp válido, com DDD.',
} as const;

export function validateBusinessLead(values: BusinessLeadValues): BusinessLeadErrors {
  const errors: BusinessLeadErrors = {};
  for (const [field, value] of Object.entries(values) as Array<[BusinessLeadField, string | boolean]>) {
    if (typeof value === 'string' ? !value.trim() : !value) errors[field] = BUSINESS_LEAD_MESSAGES.required;
  }
  // Mesma regra do servidor: nome e empresa com pelo menos 2 letras.
  for (const field of ['name', 'company'] as const) {
    if (values[field].trim().length < 2) errors[field] = BUSINESS_LEAD_MESSAGES.required;
  }
  if (!errors.email && !waitlistSchema.shape.email.safeParse(values.email).success) errors.email = BUSINESS_LEAD_MESSAGES.email;
  if (!errors.whatsapp && !isValidBrazilPhone(values.whatsapp.trim())) errors.whatsapp = BUSINESS_LEAD_MESSAGES.whatsapp;
  return errors;
}
