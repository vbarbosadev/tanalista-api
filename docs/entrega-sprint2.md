# Integração da Sprint 2 e pendências de entrega

Atualização: 30/11/2026. Responsável: Vinicius Barbosa.

## Escopo integrado

- Consulta opcional de produtos por código de barras: REST, contrato Protobuf
  v1, cliente/servidor gRPC, deadlines e provedor Open Food Facts.
- Domínio/casos de uso, adaptadores e testes de arquitetura.
- Testes Java, PostgreSQL real/Flyway com Testcontainers, Go e Buf/stubs.
- Compose com builds completos e smoke de CRUD, persistência e API sem Go.
- Codespaces, licença MIT e ADRs de serviço Go, ambiente e autenticação.
- Cadastro/login próprios, Argon2id, JWT RS256, perfil e isolamento por dono:
  [PR #85](https://github.com/vbarbosadev/tanalista-api/pull/85),
  integrado em `develop` no commit `52775ee31e820c3871aaf9c74adf3475a68584b6`.

O contrato HTTP é gerado do código em `/q/openapi`; instruções de autenticação
e limites estão em [autenticacao-local.md](autenticacao-local.md).
Compras e compartilhamento continuam fora deste recorte.

## Evidência existente

Os checks do PR #85 passaram no commit
`13f2dd087e49703a0847b6301a804e9ee2b86863`:

- [CI: Java/Go/Buf e smoke Compose](https://github.com/vbarbosadev/tanalista-api/actions/runs/44085128233).
- [Ambiente Codespaces](https://github.com/vbarbosadev/tanalista-api/actions/runs/44085128168).

Esses resultados não substituem a CI dos novos commits nem uma validação
pública. A execução contra PostgreSQL descartável não acessa o Neon real.
As collections Postman incorporadas são históricas da Sprint 1; não foram
reexecutadas contra a API na preparação desta integração.

## Pendências que permanecem abertas

| Issue | Evidência ainda necessária |
| --- | --- |
| [#64](https://github.com/vbarbosadev/tanalista-api/issues/64) | Validação manual de cadastro/login e CRUD público autenticado, inclusive isolamento entre usuários. |
| [#65](https://github.com/vbarbosadev/tanalista-api/issues/65) | Hospedagem pública + Neon, segredos, migração automatizada, health independente do Go, URLs e ADR de implantação. |
| [#66](https://github.com/vbarbosadev/tanalista-api/issues/66) | Documentação pública e teste de instalação por terceiro com tempo real registrado. |
| [#67](https://github.com/vbarbosadev/tanalista-api/issues/67) | Registro real da daily e vídeo final acessível com link no README. |
| [#63](https://github.com/vbarbosadev/tanalista-api/issues/63) | Primeira publicação GHCR, digest e acesso verificados após o merge em `main`. |
| [#68](https://github.com/vbarbosadev/tanalista-api/issues/68) | Hash final, CI, imagens e conferência de todos os critérios da release. |

Não há dispensa docente registrada para implantação pública ou banco gerenciado.
Há relato manual de Neon funcionando em desenvolvimento, não comprovação de
hospedagem pública. Manter a identidade fixa restrita a ambiente privado.
O merge solicitado pelo responsável publica o código; não encerra
automaticamente a entrega acadêmica nem essas issues.

## Integração por PR

Fluxo: branch de trabalho → `develop` → `main`, com merge commit e checks
verdes. Sem push direto em `main`, force push, remoção de branches ou revisão
externa fictícia.

Após o merge, registrar na #68 os links dos PRs, SHA final de `main` e
workflows. A publicação de imagens ocorre somente no push de `main`, após os
testes; verificar os digests conforme [imagens.md](imagens.md).
Publicar imagens não disponibiliza uma API pública.
