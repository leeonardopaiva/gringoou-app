// Regras do formulário de lista de espera no cliente. Sem imports de Prisma/servidor: o mesmo arquivo
// é usado pelo componente e pelos testes. O servidor continua validando tudo de novo (lib/waitlist.ts).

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
