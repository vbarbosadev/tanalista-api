# Sprint 2 — Postman para vídeo e validação

## Arquivos para importar

Importe os **dois JSONs** no Postman Desktop:

- [Collection Sprint 2](TaNaLista-Sprint2.postman_collection.json).
- [Environment Sprint 2](TaNaLista-Sprint2.postman_environment.json).

A collection tem **61 requisições em nove capítulos**. Não substitui os testes
Java/Go/CI e não é a collection histórica da Sprint 1.
O contrato HTTP continua sendo o OpenAPI gerado pelo Quarkus em `/q/openapi`.

Tokens, senhas fictícias e IDs são capturados no environment ativo.
Os arquivos distribuídos não contêm credenciais reais. O environment preenchido
depois do ensaio contém credenciais: **não exporte, publique, compartilhe nem
versione esse estado**. Mantenha valores locais, sem compartilhá-los no workspace.

## 1. Preparar o Codespaces

Use o banco/branch Neon de testes `validacao-api`. Iniciar a API aplica as
migrações automaticamente; nunca execute este roteiro sobre dados de produção.
Preserve o `.env` ignorado e as chaves fora do Git.

Configuração esperada, já preparada durante a validação:

```dotenv
AUTH_ENABLED=true
LOCAL_AUTH_ENABLED=true
DEV_IDENTITY_ENABLED=false
OIDC_ISSUER=https://tanalista.local/
OIDC_AUDIENCE=tanalista-api
```

`DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_PRIVATE_KEY_PATH` e `OIDC_JWKS_URL`
devem apontar para o banco e os arquivos reais do ambiente, sem placeholders.
Não copie seus valores para o Postman. O cliente precisa somente da URL HTTP.

Na raiz do Codespaces:

```bash
docker compose up --build -d barcode
QUARKUS_HTTP_HOST=0.0.0.0 mise exec -- \
  sh ./api/mvnw -f api/pom.xml \
  -Dmaven.artifact.threads=2 \
  -Daether.connector.basic.threads=2 \
  quarkus:dev
```

Deixe esse terminal aberto. Não inicie o Compose completo neste fluxo:
a API roda no host do Codespaces e o banco é o Neon.

Em outro terminal:

```bash
curl -i --max-time 15 http://localhost:8081/q/health/ready
git rev-parse HEAD
docker compose ps barcode
```

Health esperado: HTTP 200, `status: UP`. Mantenha as portas privadas.
Não grave `.env`, chaves, telas de segredos ou tokens.

## 2. Configurar acesso pelo Postman

O environment vem com a URL fornecida pelo responsável:

```text
https://opulent-space-lamp-jj599jg5qwpgf5q6q-8081.app.github.dev
```

Essa URL funciona somente enquanto o Codespace correspondente estiver ativo.
Ela não representa hospedagem permanente. Na porta privada, Postman Desktop
pode receber login do GitHub, redirecionamento ou HTML em vez de JSON.
Seu token JWT da aplicação **não** autentica no proxy privado do GitHub.
Não copie cookies/tokens do GitHub para a collection.

### Alternativa recomendada: túnel privado

Na **máquina pessoal onde roda o Postman Desktop**, com GitHub CLI autenticado:

```bash
gh codespace ports forward 8081:18081 -R vbarbosadev/tanalista-api
```

Selecione o Codespace correto e deixe o processo aberto. Esse túnel escuta
somente no loopback por padrão; não adicione `--all-interfaces`.

No environment do Postman, altere apenas:

```text
baseUrl = http://localhost:18081
```

Confira nessa máquina:

```bash
curl http://localhost:18081/q/health/ready
```

O túnel mantém a porta privada e não exige tornar público o Quarkus em modo dev.
Se a API estiver futuramente implantada em HTTPS, use a origem dessa implantação.
`baseUrl` não deve incluir `/api/v1`, caminhos ou credenciais.
Não troque a origem no meio do ensaio: a limpeza deve usar o mesmo servidor.

## 3. Configurar o Runner

1. Importe collection e environment.
2. Selecione **TáNaLista — Sprint 2 — LOCAL PRIVADO** no seletor de environment.
3. Confira `baseUrl`; não precisa preencher tokens, senhas ou UUIDs.
4. Configure:

   | Variável | Valor inicial |
   | --- | --- |
   | `runMode` | `video` |
   | `barcode` | `3017624010701`, como string |

5. Abra **Run collection**, mantenha a ordem original e selecione todas as pastas.
6. Use **uma iteração**, execução sequencial e intervalo de aproximadamente
   **300 ms**. Não use execução paralela ou vários Runners simultâneos.
7. Se sua versão oferecer a opção, habilite persistência dos valores locais
   alterados pelo Runner, para as etapas manuais e a limpeza posterior.
8. Execute. Pastas incompatíveis com `runMode` são ignoradas pelos scripts.

Os scripts usam APIs atuais do Postman, incluindo `pm.execution.skipRequest()`.
Use uma versão recente do Postman Desktop.

O modo `video` executa **46 requisições** dos capítulos 00–05 e preserva as
listas/itens para demonstrar indisponibilidade e persistência.
A preparação gera duas contas fictícias com e-mails únicos em `example.com`.
Cada novo ensaio cria mais duas contas; não há endpoint de exclusão de contas.
As contas continuam no banco mesmo após a limpeza das listas.
Não faça ensaios repetidos em sequência rápida: existe rate limit no cadastro.
Em 429, aguarde o `Retry-After`; não desabilite a proteção.

### O que é demonstrado

| Capítulo | Demonstração |
| --- | --- |
| 00 | Readiness API/banco e rotas no OpenAPI. |
| 01 | Cadastro, JWT, perfil, duplicidade de e-mail e senha incorreta. |
| 02 | Duas listas, consulta, filtro, paginação, PATCH e validação. |
| 03 | Itens relacionados, filtros, PATCH parcial/null, duplicidade e erros. |
| 04 | Barcode via Go, consulta sem escrita e confirmação explícita para criar item. |
| 05 | Segundo usuário, isolamento, ausência/token inválido e exclusão de item. |
| 06 | Com Go parado: erro tratado do barcode, readiness e leitura/escrita manual. |
| 07 | Mesmos UUIDs e dados após reiniciar somente a API. |
| 08 | Exclusão restrita de listas/itens e limpeza das credenciais locais. |

Os corpos de resposta de cadastro/login e as variáveis podem revelar
credenciais de teste. **No vídeo, mostre status e Test Results, não o corpo do
login, headers Authorization, variáveis preenchidas ou Postman Console.**
Os testes capturam o token sem precisar copiá-lo na gravação.

## 4. Barcode: preparar antes de gravar

O código inicial é um exemplo, não uma garantia de disponibilidade no provedor.
Faça um ensaio antes. Para o caso de sucesso, a API deve retornar **200** com
nome e fonte `open-food-facts`.

- Se o produto não existir: 404 é resultado legítimo, mas **falha o cenário
  de sucesso** do vídeo. Escolha outro EAN/UPC confirmado e válido.
- Se Go/provedor estiver indisponível: 503/504 não é tratado como sucesso.
- Código inválido é testado separadamente como 422.
- O roteiro não força 404 para um código arbitrário que pode existir no provedor.
- A consulta não cria Item. O POST posterior confirma explicitamente a sugestão.

Esta collection usa o provedor configurado no serviço Go. No Compose padrão,
é o Open Food Facts real. Não apresentar fixture sintética como dado real.
Os testes locais do gerador não demonstram disponibilidade do provedor.

## 5. Demonstrar API sem Go

Depois de executar o modo `video`, preserve o mesmo environment e a mesma URL.
No terminal do Codespaces:

```bash
docker compose stop barcode
```

No Postman:

1. Altere `runMode` para **`go-down`**.
2. Rode a collection, uma iteração, na ordem original.
3. Só o capítulo 06 executa suas **seis requisições**.

O login renova o token de A. Esperado:

- Readiness: 200/UP.
- Barcode: 503 ou 504 em Problem Details, nunca metadados inventados.
- Consulta de lista: 200.
- Inclusão manual de item na lista Reserva: 201.
- Exclusão desse item: 204 sem corpo.

Depois restaure:

```bash
docker compose up -d barcode
```

Não repita a pasta de inclusão manual se a execução tiver sido interrompida
antes da exclusão: isso pode encontrar duplicidade. Preserve o estado e use
o modo `cleanup`, que remove a lista de teste e seus itens em cascata.

## 6. Demonstrar persistência

Com o modo `video` concluído e sem limpar os recursos:

1. Pare somente a API com Ctrl+C.
2. Reinicie com o comando do passo 1, mantendo Neon e as mesmas chaves.
3. Aguarde readiness UP.
4. No Postman, ajuste `runMode` para **`persist`**.
5. Rode uma iteração. O capítulo 07 executa **três requisições**:
   login, mesma lista e mesmo item.

O teste confere os UUIDs anteriores, o dono, o nome renomeado, a quantidade
alterada e o preço limpo por PATCH. Não basta executar esse modo sem reinício:
o ato de reiniciar é evidência manual, não algo feito pela collection.

## 7. Limpar somente os dados do ensaio

1. Preserve o mesmo environment e `baseUrl`.
2. Ajuste `runMode` para **`cleanup`**.
3. Rode a collection, uma iteração. Somente o capítulo 08 executa.

A limpeza renova o token A, consulta cada lista e confere UUID, dono, nome e
prefixo do ensaio antes de excluí-la. Só remove as listas rastreadas em
`ownedLists`, incluindo seus itens em cascata. Não executa SQL, truncamento,
exclusão de contas ou limpeza global. Listas já removidas por uma execução
parcial da própria limpeza são ignoradas para permitir continuar a restante.

Depois das exclusões, limpa tokens, senhas e referências locais. Os usuários
fictícios continuam no banco: a API não oferece exclusão de conta.

Se houver falha, **não apague os IDs nem importe um environment vazio por cima**.
Preserve as referências, resolva o acesso e repita `cleanup`.
Se uma lista foi renomeada/excluída fora da collection ou o token pertence
a outro dono, a limpeza recusa a operação. Investigue somente os recursos
do prefixo `video-s2-...`; não apague outras listas para fazer o teste passar.

## 8. Modo automático e interrupções

`runMode=automatic` executa os capítulos 00–05 e a limpeza 08: **52 requisições**.
Não executa parar Go nem reiniciar API. Use para regressão antes do vídeo.
Uma falha de status interrompe o Runner e preserva referências para limpeza.
Respostas HTML de proxy/login também interrompem o fluxo.

Uma nova preparação recusa iniciar se houver listas pendentes. Não basta mudar
para `video` para ignorar a limpeza.
O Runner precisa executar em ordem e manter o environment local entre modos.
Enviar apenas um request isolado não executa o roteiro inteiro.

## 9. Sugestão de vídeo de aproximadamente cinco minutos

Ensaie antes; não tente explicar todos os 61 requests em cinco minutos.
O vídeo pode mostrar o resumo de um ensaio real e abrir seus resultados.
Não invente execução nem apresente gravação antiga como validação do commit atual.

| Tempo | Mostrar e explicar |
| --- | --- |
| 0:00–0:30 | Arquitetura API → Neon e API → gRPC → Go → provedor; commit e recorte. |
| 0:30–1:10 | Cadastro/login/perfil, status e testes; não mostrar tokens/senhas. |
| 1:10–2:00 | Lista, item, PATCH e erros; UUID/Location e paginação. |
| 2:00–2:45 | Barcode 200, metadados e POST separado confirmando inclusão. |
| 2:45–3:15 | Usuário B recebe 404, acesso sem token recebe 401. |
| 3:15–4:00 | Parar Go, executar `go-down`: health/CRUD funcionam; barcode falha tratado. |
| 4:00–4:30 | Evidência real do reinício/persistência e migrações V1–V4. |
| 4:30–5:00 | CI, Compose, testes, limites e conclusão; resumo da limpeza. |

O túnel/Codespaces privado não comprova implantação pública exigida pela
disciplina. A URL pública de produção, vídeo publicado, teste por terceiro e
demais pendências devem ser comprovados separadamente.

## 10. Regenerar e validar os arquivos

```bash
node scripts/generate-postman-sprint2.mjs
node --test scripts/generate-postman-sprint2.test.mjs
```

O gerador é a fonte dos dois JSONs. Os testes verificam sintaxe, geração
reproduzível, estado inicial sem segredos, guardas de execução e limpeza.
Esses testes não fazem HTTP, não executam a API e não acessam Neon.
Registre separadamente no ensaio: data, commit, modo, status, quantidade de
requests executados e assertions aprovadas/falhas. Não atribua contagens
históricas da Sprint 1 a esta collection.
