# Uso de IA como auxílio ao desenvolvimento

## Responsabilidade e decisões

O backend de DIM0547 é um projeto individual de **Vinicius Barbosa**
(matrícula 20230051760, GitHub `vbarbosadev`). O responsável definiu o escopo,
autorizou as alterações e as integrações por PR, escolheu Codespaces e Neon
para validação e decidiu adotar cadastro/login próprios com e-mail e senha.
Também autorizou a licença MIT para o código de sua autoria.

O responsável relatou validações manuais no Codespaces, incluindo cadastro,
login, perfil e criação de lista, e forneceu o
[vídeo final da Sprint 2](https://youtu.be/Lk-HjsbW0Vs).
Esses relatos são distintos dos testes automatizados; não comprovam, por si
sós, implantação pública ou atendimento de todos os critérios da entrega.

## Apoio da ferramenta

Foi utilizado o assistente **OpenAI no OpenCode**, nas Sprints 1 e 2, para:

- Consultar critérios da disciplina e organizar escopo, issues e evidências.
- Implementar e editar código e configuração: domínio e CRUD, contrato
  Protobuf, serviço Go, integração gRPC, autenticação JWT e cadastro/login.
- Escrever testes, executar verificações disponíveis e analisar falhas.
- Preparar CI, Compose, Codespaces e publicação de imagens no GHCR.
- Elaborar documentação, ADRs, collections Postman e roteiro de demonstração.
- Operar branches e PRs mediante autorização do responsável.

O apoio incluiu implementação e edição direta de arquivos, não apenas
sugestões conceituais. O histórico de commits, PRs e Actions preserva o
detalhamento das alterações e das verificações.

## Validação e limites

Testes controlados usam dados fictícios, fixtures, chaves efêmeras e banco
descartável. Os resultados locais, de CI e os relatos manuais devem ser
identificados separadamente: testes do gerador Postman não executam a API,
e simulações não comprovam disponibilidade do provedor real.

A IA não é integrante da equipe nem revisora humana independente.
Seu uso não constitui participação de terceiros. A compreensão do código,
a aceitação das alterações e a responsabilidade pela entrega são de Vinicius.

Não declarar implantação pública, daily, teste por terceiro ou outros
requisitos concluídos sem evidência específica. Segredos e credenciais não
devem ser publicados. As pendências estão em
[entrega-sprint2.md](entrega-sprint2.md) e nas issues correspondentes.
