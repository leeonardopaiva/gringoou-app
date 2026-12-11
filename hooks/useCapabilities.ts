'use client';

import { useEffect, useState } from 'react';

/**
 * Permissões efetivas da pessoa, só para esconder o que ela não pode usar (quem decide é o servidor).
 * Null enquanto carrega ou se a consulta falhar: nesse caso a tela mostra tudo e a API recusa.
 */
export function useCapabilities() {
  const [permissions, setPermissions] = useState<Set<string> | null>(null);
  useEffect(() => {
    let ignore = false;
    void fetch('/api/me/capabilities', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (!ignore && Array.isArray(payload?.permissions)) setPermissions(new Set(payload.permissions)); })
      .catch(() => undefined);
    return () => { ignore = true; };
  }, []);
  return permissions;
}
