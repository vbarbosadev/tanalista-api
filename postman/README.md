# Testar a API no Postman

## Sprint 2 — autenticação, barcode e vídeo

Use a [collection Sprint 2](TaNaLista-Sprint2.postman_collection.json) com o
[environment Sprint 2](TaNaLista-Sprint2.postman_environment.json).
São 61 requisições em nove capítulos, com cadastro/login, CRUD, barcode,
isolamento, modos manuais sem Go/persistência e limpeza restrita.
O [passo a passo e roteiro do vídeo](VIDEO-SPRINT2.md) explica acesso ao
Codespaces privado, captura de tokens/IDs e o que mostrar sem expor segredos.

## Sprint 1 — material histórico

Importe **`TaNaLista-Sprint1.postman_collection.json`** pelo botão **Import**.
Este material preserva o contrato e a demonstração da **Sprint 1**.
Use somente a identidade de desenvolvimento em ambiente privado; não cobre
cadastro/login, Bearer JWT nem consulta gRPC da Sprint 2. Com autenticação real
habilitada, não execute esperando os mesmos resultados.

Esse arquivo já inclui variáveis, requisições e testes. Não precisa de outro
environment, token, senha nem instalação de bibliotecas no Postman.

Registro histórico de validação local da suíte automática: **100 requisições e 223 verificações sem
falhas**, usando Newman contra a API em execução. Os modos `seed`, `verify` e
`cleanup` também foram exercitados com estado compartilhado. O servidor do
usuário não foi reiniciado: confirmar persistência após reinício e as mudanças
de identidade requer os passos manuais abaixo.
Essa execução não foi repetida na integração de 30/11/2026 e não comprova
o contrato ampliado da Sprint 2.

## Executar a suíte automática

1. Inicie a API com PostgreSQL configurado: `mise run dev`.
2. Na collection, aba **Variables**, confira os valores locais:
   - `baseUrl`: `http://localhost:8081` (sem `/api/v1` no final).
   - `runMode`: `automatic`.
3. Clique em **Run collection**, mantenha a ordem original e **1 iteração**.
   Todas as pastas podem ficar selecionadas: as manuais são ignoradas pelo modo.
4. Execute e confira o resumo de testes. Se o Postman oferecer a opção de
   persistir as variáveis após a execução, habilite-a para recuperação/manual.

Use Postman Desktop atualizado ou o Desktop Agent para acessar localhost.
Evite environment/globals com nomes iguais às variáveis da collection. Não
compartilhe IDs de execução nem configurações de ambiente com credenciais.

As requisições capturam UUIDs de Lista/Item, sem copiar IDs manualmente. Os nomes
recebem prefixo aleatório por execução. A pasta 02 exclui **somente as listas
criadas pela collection e seus itens**, sem limpar tabelas ou listas preexistentes.
Use apenas ambiente de desenvolvimento confiável, nunca produção.

### O que é verificado

- CRUD completo das duas entidades e relacionamento Lista–Item.
- Status HTTP, UUIDs, Location, datas e 204 sem corpo.
- Paginação e total, páginas distintas/vazias, filtros de nome/categoria.
- Caixa, acentos e espaços na unicidade; embalagens diferentes permanecem distintas.
- Duas escritas concorrentes via `pm.sendRequest`: uma criação e um conflito,
  com somente um item persistido.
- PATCH parcial, null opcional, conflito e estado preservado após erro.
- Item acessado pela lista errada; IDs ausentes ou malformados.
- Limites de strings/números, valores vazios/negativos, tipos JSON incorretos.
- JSON malformado, campos desconhecidos, parâmetros inválidos/repetidos.
- 400/404/405/406/409/415/422 e formato Problem Details sem detalhes internos.
- OpenAPI com dez operações, erros documentados, UUID/Location e Swagger UI.

Não induz falhas internas 500 nem afirma validar paginação SQL por HTTP apenas.
O teste de concorrência dispara duas requisições assíncronas, sem depender da
ordem sequencial do Runner; não é teste de carga. Migrações, Compose e reinício
automático também são verificados no CI e no roteiro `mise run smoke`.
Compras, gRPC e autenticação real não fazem parte da implementação desta sprint.

## Interrupção e limpeza

Se interromper a execução, não apague as variáveis de IDs. Ajuste `runMode=cleanup`
e execute a collection com o **mesmo dono e mesmo banco**. Só a pasta 02 será
executada. Depois volte para `automatic`. A inicialização bloqueia nova execução
quando há listas rastreadas pendentes, para não perder a referência da limpeza.

Se fechar o Runner sem persistir variáveis, os IDs podem ser perdidos: procure
as listas do prefixo `postman-` no relatório e remova apenas as que você criou.
Testes que falham não significam rollback de toda a suíte: confira a limpeza.

## Testes manuais de persistência e identidade

Os modos abaixo executam apenas sua pasta. Mantenha as variáveis salvas entre
execuções e utilize a mesma collection. Não rode a suíte automática no intervalo.

1. **`seed`**: cria e guarda uma lista e um item sem limpá-los.
2. Reinicie só a API, preservando banco/volume e `DEV_USER_ID`.
3. **`verify`**: confirma os mesmos UUIDs, nome, quantidade e preço após reinício.
4. Opcional: reinicie a API com outro `DEV_USER_ID` e use **`other-owner`**.
   Recursos do dono anterior devem retornar 404 e não aparecer na listagem.
5. Restaure o dono original e execute **`verify`**, depois **`cleanup`**.
   **Não faça cleanup com outro dono:** o 404 esconderia a lista ainda existente.
6. Para indisponibilidade, reinicie a API com `DEV_IDENTITY_ENABLED=false` e use
   **`disabled`**: leituras/escritas retornam 503. Restaure `true` ao terminar.

O dono é configuração do servidor, não um header do Postman. Identidade de
desenvolvimento não é autenticação e só deve ser habilitada localmente.

## Execução opcional pelo terminal

Com Node instalado e API iniciada:

```powershell
npx --yes newman run postman/TaNaLista-Sprint1.postman_collection.json
```

Para outro endereço, no Postman altere a variável da collection. O gerador usa
variáveis da collection deliberadamente: argumentos externos não substituem sua
configuração local automaticamente. O Newman não é pré-requisito do Postman.
Para os modos manuais, prefira o Runner do Postman persistindo as variáveis:
`--export-collection` do Newman não deve ser usado como garantia de exportação
dos valores alterados pelos scripts durante uma execução.

Para regenerar o JSON após alterar a fonte:

```powershell
node scripts/generate-postman.mjs
```
