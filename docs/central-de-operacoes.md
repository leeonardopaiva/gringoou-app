# Central de Operações

Área do painel exclusiva do Super Administrador: funcionalidades, permissões, integrações, monitoramento, feedbacks, e-mails e auditoria. Situação: implementada e testada em ambiente local. **Não houve homologação em produção.**

## 1. Antes e depois

| Tema | Antes | Depois |
|---|---|---|
| Autorização no admin | Papel (`ADMIN`/`MODERATOR`) fixo no código | O mesmo, mais uma permissão por ação que o Super Administrador pode bloquear por perfil |
| Criação de conteúdo | Qualquer conta com sessão | O mesmo, mais permissão por perfil e chave por funcionalidade |
| Pausar funções | Disjuntores de e-mail, formulários e cadastro | "Funcionalidades": os mesmos, mais 11 funções da comunidade |
| Credenciais | Só variável de ambiente | Gemini, Claude e leitura do Sentry também pelo painel, cifradas |
| Erros | Só no Sentry | Leitura dos incidentes dentro do painel |
| Sugestões | Duas categorias, sem triagem | Sete categorias, prioridade, responsável, notas, duplicados, vínculo com incidente |
| Histórico do admin | Só no log da Vercel | Log da Vercel e tabela `AdminAuditLog` |

## 2. Quem é quem

Papéis no banco: `USER` (Membro), `BUSINESS_OWNER` (Dono de negócio), `COMPANY` (Empresa), `MODERATOR`, `ADMIN`. Nenhum papel novo foi criado.

**Super Administrador** não é um papel do banco: é o e-mail listado em `ROOT_ADMIN_EMAILS`. O painel não cria, edita nem remove essa condição. Sem a variável, ninguém entra na Central (falha fechada).

### Variáveis privilegiadas

| Variável | Efeito |
|---|---|
| `ROOT_ADMIN_EMAILS` | Quem é Super Administrador |
| `ADMIN_EMAILS` | Quem vira `ADMIN` ao entrar com e-mail comprovado |
| `ADMIN_MFA_REQUIRED` | Exige SMS para usar o painel |

Como a identidade é o e-mail, quem não é Super Administrador não pode, pelo painel: mudar e-mail ou perfil da conta raiz, mudar o e-mail de um administrador de `ADMIN_EMAILS`, nem atribuir um e-mail protegido a outra conta (`lib/protected-accounts.ts`). A tentativa é registrada como `access.denied`.

## 3. Como uma ação é autorizada

Nesta ordem, no servidor:

1. Sessão válida (o papel e a suspensão são relidos do banco a cada requisição).
2. A rota confere o papel mínimo, como antes.
3. `permissionBlock` (`lib/authz/guard.ts`): permissão existe no catálogo; a funcionalidade está ligada; o perfil tem a permissão no código; a permissão não foi bloqueada na matriz.
4. Regras da própria rota (dono do recurso, região, suspensão).

Permissão desconhecida é recusada. Se a política não puder ser lida, a resposta é 503. O banco guarda **somente bloqueios**: nenhuma edição dele concede algo que o código não permita. O Super Administrador nunca é restringido.

## 4. Matriz inicial

Idêntica ao comportamento anterior. Fonte: `lib/authz/catalog.ts`.

| Permissões | Membro, Dono de negócio, Empresa | Moderador | Admin |
|---|---|---|---|
| Publicar, curtir, comentar, criar e entrar em grupos, convidar, anunciar no Marketplace, criar eventos, negócios, vagas e moradia, enviar mensagens, usar o assistente | Sim | Sim | Sim |
| `moderation.content`, `moderation.reports`, `news.manage`, `users.suspend` | Não | Sim | Sim |
| `users.manage`, `users.delete` (depende de `users.manage`), `businesses.manage`, `events.manage`, `community.review`, `content.bulk-delete`, `content.import`, `regions.manage`, `banners.manage`, `ads.moderate`, `ads.payments`, `invites.manage`, `utm.grant`, `analytics.read` | Não | Não | Sim |
| `operations.access`, `operations.permissions.manage`, `operations.features.manage`, `integrations.manage`, `emails.system`, `ads.plans` (protegidas) | Não | Não | Só Super Administrador |

## 5. Funcionalidades

Em **Funcionalidades** (`/admin/features`; `/admin/breakers` redireciona):

- Comunidade: `module.posts`, `reactions`, `comments`, `group-creation`, `marketplace`, `events`, `businesses`, `jobs`, `housing`, `messaging`, `assistant`.
- E-mails, formulários e cadastro: `email.access-granted`, `email.ad-moderation`, `email.payment-alert`, `form.contact`, `signup.waitlist`, `signup.account`.
- Essenciais, nunca pausam: login, redefinição de senha, SMS do administrador, webhook do Stripe e a própria tela.

Pausar bloqueia a ação no servidor e não apaga nem esconde o que existe. O alcance é global (não há pausa por região ou perfil; para perfil, use a matriz). O estado fica no Upstash: sem ele (memória), a pausa vale só na instância que a recebeu; com ele fora do ar, vale o último estado lido e, se nunca foi lido, a função fica ligada.

## 6. Integrações

| Integração | Troca sem deploy? |
|---|---|
| Google Gemini, Claude (Anthropic), Sentry (leitura) | Sim |
| Login Google, SMTP, Stripe, Upstash, Ably, Twilio, Cloudinary | Não: variável de ambiente na Vercel e novo deploy |

`NEWS_API_KEY` e `NEWSDATA_API_KEY` aparecem na lista de integrações, mas nenhum código as usa.

Fluxo no painel: **Salvar para testar** → **Testar conexão** → **Ativar**. A credencial em uso não muda antes de ativar. "Voltar à anterior" restaura a anterior; "Usar a variável de ambiente" abandona a do painel; "Desativar" desliga inclusive a variável de ambiente.

Segurança: AES-256-GCM com `INTEGRATIONS_MASTER_KEY`, o valor nunca volta ao navegador (só os 4 últimos caracteres), nenhum campo aceita URL, endereços de teste fixos no código, limite de operações por hora, recusa de origem cruzada. Se a configuração ativa não puder ser decifrada, o app **não** cai na variável de ambiente (não troca de conta em silêncio).

## 7. Sentry

- Leitura pela [API oficial](https://docs.sentry.io/api/): lista de incidentes, detalhe e evento recomendado. Nada é escrito no Sentry nem copiado para o banco.
- Token com escopo `event:read`, só no servidor. Hosts permitidos: `sentry.io`, `us.sentry.io`, `de.sentry.io`.
- Restrito à organização e aos projetos configurados. Produção é o ambiente padrão.
- Cache de 2 min (atualização manual a cada 20 s no mínimo), até 3 consultas simultâneas, 8 s de tempo limite, respeito ao 429 e espera crescente em falha. Com o Sentry fora, mostra o último resultado marcado como desatualizado.
- O app remove o usuário dos eventos (`lib/sentry-scrub.ts`), então "usuários afetados" aparece como indisponível.
- O diagnóstico copiado leva só tipo, mensagem filtrada, rota, release e quadros do stack (sem variáveis, requisição ou dados de usuário). É texto não confiável e o próprio diagnóstico avisa.

## 8. Feedbacks

Mesma tabela `Suggestion`. Página, módulo e id do último erro só são enviados se a pessoa marcar a caixa de autorização. Denúncias de conteúdo e de pessoas continuam na Moderação. O vínculo com incidente é manual. Não há anexos.

## 9. Auditoria

`AdminAuditLog`: quem, papel, ação, alvo (ids), resultado, motivo e contagens. Nunca guarda segredos nem texto de usuários. O app não tem rota que altere ou apague linhas; quem tem acesso direto ao banco consegue.

## 10. Cache e propagação

| Item | Prazo máximo |
|---|---|
| Permissões | Sem cache: vale na requisição seguinte |
| Funcionalidades | 15 s |
| Credenciais do painel | 30 s |
| Incidentes do Sentry | 2 min |

Menus escondidos pela matriz atualizam ao recarregar a página; a API recusa antes disso.

## 11. Banco, publicação e rollback

Migration `20261211120000_operations_center`: só acrescenta (3 tabelas, colunas em `Suggestion`, valores de enum).

**Atenção:** o build de produção da Vercel aplica migrations pendentes (`scripts/vercel-build.mjs`). Fazer merge na branch de produção aplica esta migration.

Publicação:

1. Criar um backup (branch) no Neon.
2. Na Vercel (Production): conferir `ROOT_ADMIN_EMAILS` e `DIRECT_URL`; definir `INTEGRATIONS_MASTER_KEY` e, se for usar, `SENTRY_READ_TOKEN`.
3. Se for conferir em Preview: o Preview **não** aplica migrations; aponte-o para um branch do Neon com a migration já aplicada.
4. Fazer o merge e acompanhar o log do build.
5. Conferir: login, publicar um post, painel como admin comum, Central como Super Administrador.

Rollback:

- Código: "Instant Rollback" na Vercel. As colunas e tabelas novas podem ficar; o código antigo as ignora.
- **Exceção:** se já houver relatos com categoria ou status novos, o código antigo não consegue lê-los na lista de sugestões. Antes de voltar, rode no banco: `UPDATE "Suggestion" SET category = 'IMPROVEMENT' WHERE category NOT IN ('FUNCTIONALITY','IMPROVEMENT'); UPDATE "Suggestion" SET status = 'REVIEWED' WHERE status NOT IN ('NEW','REVIEWED');` (a categoria e o status originais se perdem; anote antes se precisar deles).
- Permissões: Histórico → Restaurar (ou "Padrão original").
- Credencial: "Voltar à anterior" ou "Usar a variável de ambiente".

## 12. Recuperação

- **Perdi o acesso à Central:** ajuste `ROOT_ADMIN_EMAILS` na Vercel e publique de novo.
- **A matriz bloqueou algo demais:** o Super Administrador não é afetado; restaure pelo painel.
- **Perdi a `INTEGRATIONS_MASTER_KEY`:** defina outra e salve as credenciais de novo. Enquanto isso, use "Usar a variável de ambiente".
- **Pausei uma função por engano:** religue em Funcionalidades.

## 13. Limites conhecidos

- A matriz só restringe. Dar um módulo novo a um perfil exige código.
- Admin comum continua podendo criar outros admins e mudar papéis, como antes.
- Revogar um módulo do admin não remove poderes implícitos de `ADMIN` em rotas públicas (ex.: editar conteúdo de terceiros).
- Upload de imagem vai direto ao Cloudinary e não passa pela matriz.

## 14. Como registrar algo novo

- **Permissão:** entrada em `PERMISSIONS` (`lib/authz/catalog.ts`) com os perfis que já podem hoje; chamar `permissionBlock(session.user, 'chave')` na rota (ou passar a chave a `requireAdminSession`/`requireModerationSession`); traduzir rótulo e descrição; teste de recusa.
- **Funcionalidade:** entrada em `lib/breakers-catalog.ts`; checar na rota (`breakerBlock`) ou informar `feature` na permissão.
- **Integração gerenciável:** só se o cliente for criado a cada uso; entrada em `lib/integrations-vault/providers.ts`, teste em `test.ts` com URL fixa e ler com `getIntegrationSecret`.
- **Preparado para delegação futura:** as permissões já são por ação; delegar a Central a outra pessoa exigiria mudar `requireRootSession`, de propósito não feito.

## 15. Testes

`npm run db:local` em um terminal e `npm run test:purge` em outro. Os casos desta área estão em `tests/purge/operations.test.ts`. O projeto não tem script de lint.

## Modelo padrão dos e-mails

- Admin > **E-mails do sistema** (só Super Administrador) tem o painel **Modelo padrão dos e-mails**: escolha um modelo e confirme. Vale para todos os envios novos (até 30 s para propagar). A troca fica na auditoria (`emails.model_change`).
- O modelo fica na tabela `AppSetting` (chave `email.model`). Sem registro, sem tabela ou valor inválido, vale `default`; enviar e-mail nunca falha por causa disso.
- Modelos: `default` (logo Gringoou) e `gringo` (logo Gringo). Todos usam o mesmo layout (`lib/email-layout.ts`).
- Para adicionar um modelo: incluir em `EMAIL_MODELS` (`lib/email-layout.ts`) e colocar a imagem em `public/assets/email/`. Ele aparece sozinho no seletor.
- As imagens dos e-mails são URLs públicas (`https://www.gringoou.com/assets/email/...`): só aparecem para quem recebe depois do deploy.
- Trocar o modelo muda o comprovante do teste da liberação da lista de espera: é preciso refazer o teste antes de liberar.
