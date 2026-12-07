import { z } from 'zod';

// Sem imports de servidor: o formulário do cliente e a rota usam as mesmas regras.
export const CONTACT_EMAIL = 'contato@gringoou.com';

export const contactSchema = z.object({
  name: z.string({ message: 'Informe seu nome.' }).trim().min(2, 'Informe seu nome.').max(80, 'Nome muito longo.'),
  email: z.string().trim().toLowerCase().min(1, 'Digite um e-mail válido.').max(254).email('Digite um e-mail válido.'),
  message: z.string({ message: 'Escreva sua mensagem.' }).trim().min(5, 'Escreva sua mensagem.').max(2000, 'Mensagem muito longa.'),
  // Honeypot: pessoas não preenchem este campo escondido.
  website: z.string().max(0).optional(),
  // Captcha simples: pergunta assinada pelo servidor (GET /api/contact) e a resposta da pessoa.
  captchaToken: z.string().min(1, 'Resolva a soma para continuar.').max(200),
  captchaAnswer: z.string().trim().min(1, 'Resolva a soma para continuar.').max(6),
});

export type ContactInput = z.infer<typeof contactSchema>;
