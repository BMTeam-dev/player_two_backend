# 23. Portal de moderação (`admin/` + callables `admin*`)

[← Índice](DOCs.md)

| | |
|---|---|
| Tipo | web app (React + Vite, Firebase Hosting) + 6 callables + 1 agendada |
| Região | `southamerica-east1` |
| Arquivos | `admin/` (portal), `functions/src/admin/` (callables), `scripts/set-moderator.ts` |
| Testes | `test/admin.test.ts` |
| Acesso | conta Google com a custom claim `moderator` |
| Escreve | `reports` (status e `resolution`), `moderationActions`, `users/{uid}.status` |

Substitui a moderação pelo Firebase Console (MVP.md 12.2). Os **efeitos** de
suspender ou banir continuam no trigger `onUserStatusChanged`
([doc 21](21-function-moderation.md)): o portal só troca o `status`, como
a moderação fazia à mão. Assim o portal, o Console e a agendada de fim de
prazo passam pelo mesmo caminho.

## 23.1 Por que callables, e não regras

O portal não lê o Firestore direto. Tudo passa por callables que conferem a
claim e usam o Admin SDK:

- as regras de `reports` e `moderationActions` continuam `allow: false`, e
  nenhuma regra de `users`, `conversations` ou `messages` ganhou exceção
  para admin (a checagem não se espalha);
- cada decisão grava a ação, o status e as denúncias **numa transaction**,
  coisa que o cliente não consegue garantir;
- tudo é testável com o vitest de sempre.

O custo: a fila não atualiza sozinha (tem o botão "Atualizar").

## 23.2 Quem entra

A claim `moderator: true` vai no ID token. Não custa leitura no banco.

```bash
npm run admin:set-moderator -- pessoa@gmail.com            # dá acesso (produção)
npm run admin:set-moderator -- pessoa@gmail.com --remove   # tira
npm run dev:set-moderator -- mod@mynoobpro.test            # no emulador
```

A pessoa precisa ter entrado uma vez com essa conta Google (no app ou no
portal). O portal força um token novo no login, então quem acabou de ganhar
a claim não precisa sair e entrar. Ao tirar, o script revoga os refresh
tokens, mas o ID token já emitido ainda passa nas callables por até 1 h
(elas não checam revogação, como as regras).

Quem entra sem a claim vê "sua conta não tem acesso" e o comando acima.

## 23.3 Callables

| Callable | Faz |
|---|---|
| `adminListReports` | Uma página (30) da fila por status, com filtro de prioridade opcional, e as contagens de abertas, em análise e abertas de prioridade alta |
| `adminGetReport` | A denúncia, o conteúdo denunciado (mensagem, anúncio, avaliação ou sessão), a conversa da evidência, o cartão do denunciado e o histórico dele |
| `adminGetUser` | Cartão e histórico de alguém, por uid ou `@username` |
| `adminUpdateReport` | `open` ↔ `reviewing`, ou arquivar (`dismissed`, nota obrigatória) |
| `adminModerateUser` | Suspender (1 a 365 dias) ou banir, resolvendo as denúncias escolhidas |
| `adminRestoreUser` | Reativar a conta (nota obrigatória) |

Datas saem como **milissegundos** (`Plain<T>` em `functions/src/admin/api.ts`):
o JSON das callables não leva Timestamp. O portal importa os tipos direto
desse arquivo, então o contrato não se duplica.

### Ordem da fila

Abertas e em análise: **as mais antigas primeiro**. A prioridade é um filtro
(com contador de "alta" sempre visível), não a ordem: assim uma denúncia
`normal` não fica esquecida no fim. Com ação e arquivadas: as decididas mais
recentemente primeiro.

### Conversa da evidência

As últimas 60 mensagens, mais as citadas na denúncia mesmo que mais antigas.
As citadas aparecem destacadas, e as do denunciado têm borda própria.

## 23.4 Suspender, banir, reativar

`adminModerateUser`, numa transaction:

1. grava a ação em `moderationActions` (`moderatorId`, `reason`, `note`,
   `reportIds`, `until` na suspensão, `liftedAt: null`);
2. encerra a suspensão anterior, se houver (`liftedAt = agora`): a punição
   nova substitui a velha, e a agendada não reativa por causa de um prazo
   antigo;
3. troca `users/{uid}.status`;
4. marca as denúncias citadas como `actioned`, com `resolution.actionId`.

Recusa: conta excluída, denúncia contra outra pessoa, denúncia já decidida.
Suspender quem já está suspenso **troca o prazo**. Banido **não** é
rebaixado para suspenso: reative antes, para ficar registrado.

`adminRestoreUser` volta para `active`, encerra a suspensão em vigor e grava
uma ação `restore` (`reason: null`). Lembrete: reativar não desfaz os
efeitos (conversas seguem trancadas, sessões canceladas não voltam,
anúncios ficam inativos).

## 23.5 Fim do prazo: `liftExpiredSuspensions`

Agendada de hora em hora. Busca as suspensões com `liftedAt == null` e
`until <= agora` (índice `type, liftedAt, until`) e, para cada uma, numa
transaction própria que relê a ação e o perfil:

- se a conta ainda está `suspended`: volta para `active` e grava um
  `restore` automático (`moderatorId: null`, `automatic: true`);
- se o status mudou por fora (ex.: banida pelo Console): só encerra a
  suspensão, sem mexer no status.

Suspensões feitas direto no Console não têm ação nem prazo: continuam
manuais.

## 23.6 Rodar e publicar

```bash
npm install                        # instala também admin/
npm run emulators                  # na raiz
npm run dev:seed                   # jogadores de teste
npm run dev:set-moderator -- <email que você usar no login do emulador>
npm --prefix admin run dev:emulators   # http://localhost:5173
```

No emulador, "Entrar com Google" abre a tela falsa do Auth Emulator: crie
uma conta lá, rode o `dev:set-moderator` com o e-mail dela e entre de novo.

**Primeira publicação** (uma vez):

1. Registrar um app **web** no projeto (Console > Configurações > Seus
   apps) e copiar a config para `admin/.env.local` (ver `admin/.env.example`).
2. Criar o site do Hosting e ligar ao alvo `admin`:
   ```bash
   npx firebase hosting:sites:create <nome-do-site>
   npx firebase target:apply hosting admin <nome-do-site>
   ```
3. Em Authentication > Configurações > Domínios autorizados, conferir que
   `<nome-do-site>.web.app` está na lista (o Firebase costuma incluir).
4. `npm run db:deploy` (índices novos), `npm run functions:deploy` e
   `npm run admin:deploy`.
5. `npm run admin:set-moderator -- <seu e-mail>`.

O Hosting manda `X-Frame-Options: DENY`, `noindex` e `no-referrer` em
todas as respostas (`firebase.json`).

## 23.7 O que fica para depois

- **Aviso (`warn`) e ocultar conteúdo (`hide_content`)**: estão no modelo,
  mas não no portal. Aviso precisa de um canal para chegar à pessoa;
  ocultar mensagem precisa de mudança no app.
- **Reabrir denúncia decidida**: não dá. O histórico de ações é o registro.
- **Quem decidiu** aparece só como uid nos documentos; o portal não mostra o
  nome do moderador.
- **Fila em tempo real**: só com o botão "Atualizar".

## 23.8 Testes

`test/admin.test.ts` (17 testes): a claim; `toPlain`; validação de prazo,
nota e status; fila (ordem, contagens, filtro, páginas, conta excluída);
detalhe (conteúdo, conversa com a evidência antiga, histórico sem a própria
denúncia); busca por `@username`; arquivar e não mexer em decidida;
suspender resolvendo denúncias; punição nova encerrando a anterior; banido
não rebaixado; recusas sem gravar nada; reativar; e a agendada (só as
vencidas, status mudado por fora, rodar de novo não acha nada).

O portal em si não tem teste automatizado; foi conferido de ponta a ponta
contra os emuladores (login sem claim recusado, fila, filtro, detalhe,
suspender, trigger aplicado, busca, reativar, arquivar).
