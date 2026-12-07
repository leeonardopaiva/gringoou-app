/** Só para os testes: `cookies()` e `headers()` lendo valores definidos pelo teste (fora de uma requisição real). */
export const setTestCookies = (values) => {
  globalThis.__testCookies = values ?? {};
};

export const cookies = async () => ({
  get: (name) => {
    const value = (globalThis.__testCookies ?? {})[name];
    return value === undefined ? undefined : { name, value };
  },
  getAll: () => Object.entries(globalThis.__testCookies ?? {}).map(([name, value]) => ({ name, value })),
  has: (name) => (globalThis.__testCookies ?? {})[name] !== undefined,
  set: () => undefined,
  delete: () => undefined,
});

export const headers = async () => new Headers();
