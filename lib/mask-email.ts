/** Esconde parte do e-mail para conferência na tela (ex.: maria@gmail.com vira m***@gmail.com). Sem dependências: serve ao cliente e ao servidor. */
export const maskEmail = (email: string) => {
  const value = email.trim();
  const at = value.lastIndexOf('@');
  if (at < 1) return '***';
  return `${value.slice(0, 1)}***${value.slice(at)}`;
};
