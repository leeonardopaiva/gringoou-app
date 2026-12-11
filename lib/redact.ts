/**
 * Limpa textos técnicos antes de mostrar ou copiar. Mensagens de erro podem trazer dados digitados por
 * usuários: aqui saem e-mails, telefones, IPs, tokens e query strings.
 */
export function redactText(input: unknown, max = 500): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/gi, '$1')
    .replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [oculto]')
    .replace(/\b(password|senha|passwd|secret|token|api[-_]?key|authorization|cookie)\b(["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi, '$1$2[oculto]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-mail]')
    .replace(/\b(?:(?:sk|rk|pk)_(?:live|test)_|whsec_|AIza|ghp_|xox[abp]-|sntry[su]_|sk-ant-)[A-Za-z0-9_-]{8,}/g, '[chave]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[token]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]')
    .replace(/\+\d[\d\s().-]{8,}\d/g, '[telefone]')
    .replace(/\b[A-Za-z0-9+_-]{40,}\b/g, '[oculto]')
    .slice(0, max);
}
