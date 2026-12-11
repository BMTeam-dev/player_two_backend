# Documentação do backend do MyNoobPro

Documentação técnica do repositório `player-2-backend`: o que existe, como
cada parte funciona passo a passo e por que foi feita desse jeito.

> **Estado documentado:** branch `main`, commit `6e743bc` (10/11/2026).
> Cobre as tarefas 1–18 do `TASKS.md` do app.
> Quando o código mudar, atualize o arquivo correspondente.

## O que é este repositório, em um parágrafo

O MyNoobPro **não tem servidor próprio**. O app React Native fala direto com
o Firebase (Auth, Firestore, Realtime Database, Storage e Cloud Functions).
Este repositório guarda e testa tudo o que roda **dentro** do Firebase:

- as **regras de segurança**, que decidem quem lê e escreve o quê;
- os **índices** das consultas compostas;
- as **Cloud Functions**, a lógica que o cliente não pode executar sozinho;
- os **scripts** que populam e corrigem o banco.

## Índice

| # | Arquivo | Conteúdo |
|---|---------|----------|
| 1 | [Arquitetura](01-arquitetura.md) | Visão geral, princípio "cliente lê, Function escreve", regiões, pastas, configuração |
| 2 | [Modelo de dados](02-modelo-de-dados.md) | Coleções, entidades de `types.ts`, quem escreve cada uma |
| 3 | [Regras de segurança](03-regras-de-seguranca.md) | `firestore.rules`, `storage.rules` e `database.rules.json`, regra por regra |
| 4 | [Índices](04-indices.md) | Cada índice composto e a consulta que o usa |
| 5 | [Function `completeOnboarding`](05-function-completeOnboarding.md) | Cadastro: idade, username, termos, criação do perfil |
| 6 | [Function `expireAvailability`](06-function-expireAvailability.md) | Expiração agendada da disponibilidade |
| 7 | [Function `onPresenceWritten`](07-function-onPresenceWritten.md) | Presença online: RTDB → Firestore |
| 8 | [Functions de `searchCards`](08-functions-searchCards.md) | Cartões de busca mantidos por 3 triggers |
| 9 | [Scripts e dados](09-scripts.md) | `bootstrap`, `seed-dev`, `rebuild-search-cards`, `data/` |
| 10 | [Testes](10-testes.md) | Como os testes rodam e o que cada um garante |
| 11 | [Operação e deploy](11-operacao-e-deploy.md) | Rodar local, publicar, branches, custos, incidentes |
| 12 | [Pontos de atenção](12-pontos-de-atencao.md) | Achados da análise do código e o que vem depois |
| 13 | [Do código ao Firebase](13-do-codigo-ao-firebase.md) | Como uma função escrita aqui passa a rodar no Firebase: gatilhos, `index.ts`, emulador e deploy |
| 14 | [Functions de anúncios](14-functions-listings.md) | `upsertListing` e `deactivateListing`: limites, preço só para companion |
| 15 | [Functions de sessão](15-functions-sessions.md) | `requestSession`, as 7 transições e as 3 agendadas: máquina de estados, limites, mensagens de sistema |
| 16 | [Function `onMessageCreated`](16-function-onMessageCreated.md) | Chat: `lastMessage`/`unread`, limite por minuto, filtro de termos graves |
| 17 | [Push (FCM)](17-push.md) | Quem recebe push em cada evento, tokens, canais e deep links |
| 18 | [Functions de avaliação](18-functions-reviews.md) | `submitReview` e `revealBlindReviews`: avaliação cega, prazo de 7 dias |
| 19 | [Functions de estatísticas](19-functions-stats.md) | `stats` do perfil: nota, sessões, taxa de conclusão e tempo de resposta, recontados por triggers |
| 20 | [Functions de bloquear e denunciar](20-functions-safety.md) | `blockUser`, `unblockUser` e `submitReport`: conversas trancadas, sessões canceladas, evidência, prioridade e limite diário |
| 21 | [Function `onUserStatusChanged`](21-function-moderation.md) | Moderação: suspender ou banir pelo Console tranca conversas, cancela sessões, desativa anúncios e a conta |
| 22 | [Function `deleteAccount`](22-function-deleteAccount.md) | Exclusão de conta: o que apaga, o que anonimiza e o que mantém |
| 23 | [Portal de moderação](23-portal-moderacao.md) | Web app `admin/` e callables `admin*`: fila de denúncias, suspender com prazo, banir, reativar; acesso pela claim `moderator` |

## Mapa rápido

```mermaid
flowchart LR
  App[App React Native]

  subgraph Firebase
    Auth[Firebase Auth<br/>login Google]
    FS[(Firestore<br/>southamerica-east1)]
    RTDB[(Realtime Database<br/>us-central1)]
    ST[(Storage<br/>avatares)]
    subgraph Functions
      CO[completeOnboarding<br/>callable]
      EA[expireAvailability<br/>a cada 10 min]
      PW[onPresenceWritten<br/>trigger RTDB]
      SC[syncSearchCards<br/>3 triggers Firestore]
      LI[upsertListing / deactivateListing<br/>callables]
      SE[requestSession + 7 transições<br/>callables]
      SA[expireSessionRequests / autoAdvance / autoComplete<br/>agendadas]
      MC[onMessageCreated<br/>trigger Firestore]
      RV[submitReview / revealBlindReviews<br/>callable + diária]
      ST2[onSessionWrittenStats / onReviewWrittenStats<br/>triggers Firestore]
      SF[blockUser / unblockUser / submitReport<br/>callables]
      MO[onUserStatusChanged<br/>trigger Firestore]
      AD[admin* + liftExpiredSuspensions<br/>callables + agendada]
    end
  end

  App -- login --> Auth
  App -- lê tudo / escreve o próprio perfil e jogos --> FS
  App -- status/uid --> RTDB
  App -- upload avatar --> ST
  App -- chama --> CO
  CO -- cria perfil --> FS
  App -- chama --> LI
  LI -- grava anúncio --> FS
  App -- chama --> SE
  SE -- sessão, eventos, conversa --> FS
  SA -- transições pelo relógio --> FS
  EA -- passa vencidos para offline --> FS
  RTDB -- dispara --> PW
  PW -- isOnline / lastSeenAt --> FS
  FS -- users, games, listings mudaram --> SC
  SC -- searchCards + gameIds --> FS
  App -- envia mensagem de texto --> FS
  FS -- mensagem criada --> MC
  MC -- lastMessage / unread / flagged --> FS
  App -- chama --> RV
  RV -- reviews, reviewedBy --> FS
  FS -- sessão ou avaliação mudou --> ST2
  ST2 -- users.stats --> FS
  App -- chama --> SF
  SF -- blocks, reports, tranca conversas --> FS
  FS -- status mudou --> MO
  MO -- tranca, cancela, desativa conta --> FS
  MO -- disabled, revoga tokens --> Auth
  Portal[Portal de moderação] -- chama --> AD
  AD -- reports, moderationActions, users.status --> FS
```

## Functions publicadas hoje

| Function | Tipo | Região | Disparo | Doc |
|----------|------|--------|---------|-----|
| `completeOnboarding` | callable (HTTPS) | southamerica-east1 | app chama no fim do passo "perfil" do onboarding | [5](05-function-completeOnboarding.md) |
| `expireAvailability` | agendada (Cloud Scheduler) | southamerica-east1 | a cada 10 min | [6](06-function-expireAvailability.md) |
| `onPresenceWritten` | trigger RTDB | **us-central1** | escrita em `/status/{uid}` | [7](07-function-onPresenceWritten.md) |
| `onUserWrittenSyncCards` | trigger Firestore | southamerica-east1 | escrita em `users/{uid}` | [8](08-functions-searchCards.md) |
| `onPlayerGameWrittenSyncCards` | trigger Firestore | southamerica-east1 | escrita em `users/{uid}/games/{gameId}` | [8](08-functions-searchCards.md) |
| `onListingWrittenSyncCards` | trigger Firestore | southamerica-east1 | escrita em `listings/{id}` | [8](08-functions-searchCards.md) |
| `upsertListing`, `deactivateListing` | callable (HTTPS) | southamerica-east1 | app, tela de anúncio | [14](14-functions-listings.md) |
| `requestSession` e as 7 transições | callable (HTTPS) | southamerica-east1 | app, telas de sessão | [15](15-functions-sessions.md) |
| `expireSessionRequests`, `autoAdvanceSessions` | agendada (Cloud Scheduler) | southamerica-east1 | a cada 10 min | [15](15-functions-sessions.md#155-transições-automáticas-tarefa-23) |
| `autoCompleteSessions` | agendada (Cloud Scheduler) | southamerica-east1 | a cada 1 h | [15](15-functions-sessions.md#155-transições-automáticas-tarefa-23) |
| `onMessageCreated` | trigger Firestore | southamerica-east1 | criação em `conversations/{id}/messages/{id}` | [16](16-function-onMessageCreated.md), [17](17-push.md) |
| `onSessionWrittenPush` | trigger Firestore | southamerica-east1 | escrita em `sessions/{id}` | [17](17-push.md) |
| `submitReview` | callable (HTTPS) | southamerica-east1 | app, tela de avaliação | [18](18-functions-reviews.md) |
| `revealBlindReviews` | agendada (Cloud Scheduler) | southamerica-east1 | todo dia às 04:00 | [18](18-functions-reviews.md#183-revealblindreviews) |
| `onSessionWrittenStats`, `onReviewWrittenStats` | trigger Firestore | southamerica-east1 | escrita em `sessions/{id}` e `reviews/{id}` | [19](19-functions-stats.md) |
| `blockUser`, `unblockUser`, `submitReport` | callable (HTTPS) | southamerica-east1 | app: perfil, chat, sessão, avaliação | [20](20-functions-safety.md) |
| `onUserStatusChanged` | trigger Firestore | southamerica-east1 | `users/{uid}.status` muda (moderação no Console) | [21](21-function-moderation.md) |
| `deleteAccount` | callable (HTTPS) | southamerica-east1 | app: Meu perfil → "Excluir conta" | [22](22-function-deleteAccount.md) |

> As de anúncios (tarefa 21) e de sessão (tarefas 22 e 23) foram publicadas em
> 10/11/2026, só elas (`--only functions:<nomes>`), sem mexer nas que já estavam no ar.
>
> As três de `searchCards` foram publicadas em 10/11/2026, e os cartões de
> quem já tinha perfil foram recalculados (ver [Operação e deploy](11-operacao-e-deploy.md)).

## Documentos relacionados (repo do app)

- `MVP.md`: plano do produto, as decisões e o porquê delas.
- `MODELO_DE_DADOS.md`: fonte de verdade das entidades. O `types.ts` segue esse arquivo.
- `TASKS.md`: checklist da v0, com o que já está publicado.
- `PRECOS.md`: custos estimados do Firebase.
