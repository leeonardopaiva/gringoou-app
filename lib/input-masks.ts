// Máscaras dos formulários da versão Brasil. Sem imports de servidor.
import { formatPhoneInputByCountry } from '@/lib/forms/phone';

/** Nome de pessoa: só letras, espaços, apóstrofo, ponto e hífen. */
export const maskPersonName = (value: string) => value.replace(/[^\p{L}\p{M}\s'’.-]/gu, '');

export const maskEmail = (value: string) => value.replace(/\s/g, '').toLowerCase();

/** (11) 91234-5678. Número colado com o código do país (+55) perde o 55. */
export const maskBrazilPhone = (value: string) => {
  const digits = value.replace(/\D/g, '');
  return formatPhoneInputByCountry(digits.length > 11 && digits.startsWith('55') ? digits.slice(2) : digits, 'br');
};

/** DDD (sem zero) mais 8 ou 9 dígitos. */
export const isValidBrazilPhone = (value: string) => /^[\d\s()-]+$/.test(value) && /^[1-9]{2}\d{8,9}$/.test(value.replace(/\D/g, ''));
