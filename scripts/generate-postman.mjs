import { mkdir, writeFile } from 'node:fs/promises';

// Fonte da collection. Regenerar: node scripts/generate-postman.mjs
const event = (listen, code) => ({ listen, script: { type: 'text/javascript', exec: code.trim().split('\n') } });
const root = '/api/v1/listas';
const list = `${root}/{{listaId}}`;
const items = `${list}/itens`;
const item = `${items}/{{itemId}}`;
const missing = `${root}/{{missingId}}`;
const tests = `
const expected = JSON.parse(pm.variables.get('_expected'));
pm.test('Status HTTP esperado: ' + expected.join('/'), () => pm.expect(pm.response.code).to.be.oneOf(expected));
if (pm.response.code === 204) pm.test('204 sem corpo', () => pm.expect(pm.response.text()).to.eql(''));
if (pm.response.code >= 400) {
  pm.test('Erro RFC 9457 sem detalhes internos', () => {
    pm.expect(pm.response.headers.get('Content-Type')).to.match(/^application\\/problem\\+json/);
    const p = pm.response.json();
    pm.expect(p.status).to.eql(pm.response.code);
    ['type', 'title', 'detail', 'instance'].forEach(k => pm.expect(p[k], k).to.be.a('string'));
    const path = pm.variables.replaceIn(pm.request.url.toString()).replace(/^https?:\\/\\/[^/]+/, '').split('?')[0];
    pm.expect(p.instance).to.eql(path);
    pm.expect(p.detail).not.to.match(/SQL|Exception|password|stacktrace/i);
  });
} else if (pm.response.headers.get('Content-Type')?.includes('json')) {
  pm.test('JSON válido', () => pm.response.json());
}
if (pm.response.code === 201) {
  pm.test('UUID e Location do recurso criado', () => {
    const p = pm.response.json();
    pm.expect(p.id).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    pm.expect(pm.response.headers.get('Location')).to.match(new RegExp('/' + p.id + '$'));
  });
}
`;

function req(name, method, path, expected = 200, body, extra = '', pre = '', headers = {}) {
  const request = {
    method, header: Object.entries({ Accept: 'application/json', ...headers }).map(([key, value]) => ({ key, value })),
    url: '{{baseUrl}}' + path,
    description: `Status esperado: ${[].concat(expected).join(' ou ')}. Execute na ordem da pasta; os IDs vêm das respostas anteriores.`,
  };
  if (body !== undefined) {
    request.header.push({ key: 'Content-Type', value: 'application/json' });
    request.body = { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } };
  }
  for (const [key, value] of Object.entries(headers)) {
    request.header = request.header.filter(h => h.key.toLowerCase() !== key.toLowerCase());
    request.header.push({ key, value });
  }
  return { name, request, event: [event('prerequest', `pm.variables.set('_expected', '${JSON.stringify([].concat(expected))}');\n${pre}`), event('test', tests + '\n' + extra)] };
}
function folder(name, mode, item, description) {
  return { name, description, item, event: [event('prerequest', `
if (pm.collectionVariables.get('runMode') !== '${mode}') pm.execution.skipRequest();
`)] };
}
const saveList = key => `
if (pm.response.code === 201) {
  const p = pm.response.json();
  const owned = JSON.parse(pm.collectionVariables.get('ownedLists') || '{}');
  const prefix = pm.collectionVariables.get('runPrefix');
  if (!p.nome.startsWith(prefix)) throw new Error('Nome retornado não pertence a esta execução.');
  owned[p.id] = p.nome;
  pm.collectionVariables.set('ownedLists', JSON.stringify(owned));
  pm.collectionVariables.set('${key}', p.id);
}
`;
const saveItem = key => `
if (pm.response.code === 201) {
  const p = pm.response.json();
  pm.collectionVariables.set('${key}', p.id);
  pm.test('Item pertence à lista criada', () => pm.expect(p.listaId).to.eql(pm.collectionVariables.get('listaId')));
}
`;
const init = `
const owned = JSON.parse(pm.collectionVariables.get('ownedLists') || '{}');
if (Object.keys(owned).length) {
  pm.test('Sem listas pendentes de execução anterior', () => pm.expect(Object.keys(owned), 'Use runMode=cleanup antes de recomeçar').to.have.lengthOf(0));
  pm.execution.setNextRequest(null);
  pm.execution.skipRequest();
  throw new Error('Há listas de execução anterior. Use runMode=cleanup antes de iniciar outra execução.');
}
pm.collectionVariables.set('runPrefix', 'postman-' + pm.variables.replaceIn('{{$guid}}'));
pm.collectionVariables.set('missingId', pm.variables.replaceIn('{{$guid}}'));
['listaId', 'segundaListaId', 'itemId', 'leiteId', 'page0Id', 'persistCreatedAt'].forEach(k => pm.collectionVariables.unset(k));
`;
const createdList = saveList('listaId') + `
if (pm.response.code === 201) pm.collectionVariables.set('listaCreatedAt', pm.response.json().criadaEm);
`;
const auto = [];
auto.push(req('01 — API disponível', 'GET', '/hello', 200, undefined,
  `pm.test('Hello legado disponível', () => pm.expect(pm.response.text()).to.eql('Hello from Quarkus REST'));`, init, { Accept: 'text/plain' }));
auto.push(req('02 — Criar lista principal', 'POST', root, 201, { nome: '{{runPrefix}}-principal' }, createdList));
auto.push(req('03 — Criar segunda lista', 'POST', root, 201, { nome: '{{runPrefix}}-segunda' }, saveList('segundaListaId')));
auto.push(req('04 — Consultar lista por UUID', 'GET', list, 200, undefined, `
pm.test('Dados da lista e datas ISO', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.eql(pm.collectionVariables.get('listaId'));
  pm.expect(p.nome).to.eql(pm.collectionVariables.get('runPrefix') + '-principal');
  pm.expect(Number.isNaN(Date.parse(p.criadaEm))).to.eql(false);
  pm.expect(Number.isNaN(Date.parse(p.atualizadaEm))).to.eql(false);
  pm.expect(p).not.to.have.property('quantidadeComprada');
});`));
auto.push(req('05 — Listar listas: página zero', 'GET', root + '?nome={{runPrefix}}&page=0&size=1', 200, undefined, `
pm.test('Página com total e tamanho', () => {
  const p = pm.response.json(); pm.expect(p.total).to.eql(2); pm.expect(p.page).to.eql(0);
  pm.expect(p.size).to.eql(1); pm.expect(p.items).to.have.lengthOf(1);
  pm.collectionVariables.set('page0Id', p.items[0].id);
});`));
auto.push(req('06 — Listar listas: página seguinte', 'GET', root + '?nome={{runPrefix}}&page=1&size=1', 200, undefined, `
pm.test('Sem repetir recurso entre páginas', () => {
  const p = pm.response.json(); pm.expect(p.total).to.eql(2); pm.expect(p.items).to.have.lengthOf(1);
  pm.expect(p.items[0].id).not.to.eql(pm.collectionVariables.get('page0Id'));
});`));
auto.push(req('07 — Página de listas além do fim', 'GET', root + '?nome={{runPrefix}}&page=2&size=1', 200, undefined,
  `pm.test('Página vazia preserva total', () => { const p = pm.response.json(); pm.expect(p.items).to.eql([]); pm.expect(p.total).to.eql(2); });`));
auto.push(req('08 — Renomear lista', 'PATCH', list, 200, { nome: '{{runPrefix}}-mercado' }, `
pm.test('Nome atualizado e criação preservada', () => {
  const p = pm.response.json(); pm.expect(p.nome).to.eql(pm.collectionVariables.get('runPrefix') + '-mercado');
  pm.expect(Date.parse(p.criadaEm)).to.eql(Date.parse(pm.collectionVariables.get('listaCreatedAt')));
});`));
auto.push(req('09 — Nome de lista duplicado', 'POST', root, 409, { nome: '  {{runPrefix}}-mercado  ' }));
auto.push(req('10 — Renomear lista com conflito', 'PATCH', list, 409, { nome: '{{runPrefix}}-segunda' }));
auto.push(req('11 — Criar item completo', 'POST', items, 201,
  { nome: 'Café com leite', quantidade: 2, unidade: 'UNIDADE', categoria: 'ALIMENTOS', precoEstimado: 6.5 }, saveItem('itemId')));
auto.push(req('12 — Criar Leite 200g', 'POST', items, 201, { nome: 'Leite 200g', categoria: 'ALIMENTOS' }, saveItem('leiteId')));
auto.push(req('13 — Criar Leite 400g (nome distinto)', 'POST', items, 201, { nome: 'Leite 400g', categoria: 'ALIMENTOS' }));
auto.push(req('14 — Consultar item individual', 'GET', item, 200, undefined, `
pm.test('Campos do item', () => { const p = pm.response.json();
  pm.expect(p.id).to.eql(pm.collectionVariables.get('itemId')); pm.expect(p.listaId).to.eql(pm.collectionVariables.get('listaId'));
  pm.expect(p.quantidade).to.eql(2); pm.expect(p.precoEstimado).to.eql(6.5);
});`));
auto.push(req('15 — Itens: filtro e paginação', 'GET', items + '?nome=leite&categoria=ALIMENTOS&page=0&size=1', 200, undefined,
  `pm.test('Filtro inclui três itens, página contém um', () => { const p = pm.response.json(); pm.expect(p.total).to.eql(3); pm.expect(p.items).to.have.lengthOf(1); pm.collectionVariables.set('itemPage0Id', p.items[0].id); });`));
auto.push(req('16 — Itens: próxima página', 'GET', items + '?nome=leite&categoria=ALIMENTOS&page=1&size=1', 200, undefined,
  `pm.test('Próxima página não repete ID', () => { const p = pm.response.json(); pm.expect(p.items).to.have.lengthOf(1); pm.expect(p.items[0].id).not.to.eql(pm.collectionVariables.get('itemPage0Id')); });`));
for (const [name, query] of [['Categoria sem resultado', 'categoria=OUTRA'], ['Percentual literal, não curinga SQL', 'nome=%25'], ['Página além do fim', 'page=10&size=1']]) {
  auto.push(req(name, 'GET', items + '?' + query, 200, undefined, `pm.test('Sem itens', () => pm.expect(pm.response.json().items).to.eql([]));`));
}
auto.push(req('Nome normalizado duplicado (caixa/acento/espaços)', 'POST', items, 409, { nome: '  CAFE   COM LEITE ' }));
auto.push(req('PATCH parcial preserva campos ausentes', 'PATCH', item, 200, { quantidade: 3 }, `
pm.test('Quantidade alterada sem apagar outros campos', () => { const p = pm.response.json(); pm.expect(p.quantidade).to.eql(3); pm.expect(p.precoEstimado).to.eql(6.5); pm.expect(p.categoria).to.eql('ALIMENTOS'); });`));
auto.push(req('PATCH null limpa opcional', 'PATCH', item, 200, { quantidade: null, nome: 'CAFÉ COM LEITE' }, `
pm.test('Null explícito e nome equivalente permitidos', () => { const p = pm.response.json(); pm.expect(p.quantidade).to.eql(null); pm.expect(p.precoEstimado).to.eql(6.5); });`));
auto.push(req('PATCH item não permite nome de outro item', 'PATCH', item, 409, { nome: 'Leite 200g' }));
auto.push(req('Conflito não modifica item', 'GET', item, 200, undefined,
  `pm.test('Rollback preservou nome', () => pm.expect(pm.response.json().nome).to.eql('CAFÉ COM LEITE'));`));
const cross = `${root}/{{segundaListaId}}/itens/{{itemId}}`;
for (const method of ['GET', 'PATCH', 'DELETE']) auto.push(req(`Item de outra lista — ${method}`, method, cross, 404, method === 'PATCH' ? { nome: 'Outro' } : undefined));
for (const [name, body] of [['sem nome', {}], ['vazio', { nome: '' }], ['espaços', { nome: '   ' }], ['null', { nome: null }], ['acima de 120', { nome: 'x'.repeat(121) }]]) {
  auto.push(req(`Lista inválida — ${name}`, 'POST', root, 422, body));
}
for (const [name, body] of [['corpo null', null], ['nome numérico', { nome: 42 }], ['array', []], ['campo desconhecido', { nome: 'x', extra: 1 }]]) {
  auto.push(req(`JSON inválido — ${name}`, 'POST', root, body === null ? 422 : 400, body));
}
for (const raw of ['{', '{"nome":"x"} {}']) {
  const r = req('JSON malformado ou múltiplos documentos', 'POST', root, 400, {});
  r.request.body.raw = raw; auto.push(r);
}
for (const [field, value] of [['quantidade', 0], ['quantidade', -1], ['quantidade', 1.2345], ['quantidade', 1e9],
  ['precoEstimado', -1], ['precoEstimado', 1.234], ['precoEstimado', 1e9], ['unidade', ''], ['unidade', 'x'.repeat(31)], ['categoria', ''], ['categoria', 'x'.repeat(61)]]) {
  auto.push(req(`Item inválido — ${field}=${JSON.stringify(value)}`, 'POST', items, 422, { nome: 'Inválido', [field]: value }));
}
auto.push(req('Número como string não é aceito', 'POST', items, 400, { nome: 'Tipo errado', quantidade: '2' }));
for (const [name, body, code] of [['vazio', {}, 422], ['nome null', { nome: null }, 422], ['quantidade zero', { quantidade: 0 }, 422], ['campo desconhecido', { extra: 1 }, 400]]) {
  auto.push(req(`PATCH inválido — ${name}`, 'PATCH', item, code, body));
}
for (const [query, code] of [['size=0', 422], ['size=101', 422], ['page=-1', 422], ['page=2147483647&size=100', 422],
  ['page=abc', 400], ['page=', 400], ['size=', 400], ['size=1&size=2', 400], ['extra=x', 400]]) {
  auto.push(req(`Parâmetros de lista — ${query}`, 'GET', root + '?' + query, code));
  auto.push(req(`Parâmetros de itens — ${query}`, 'GET', items + '?' + query, code));
}
auto.push(req('Nome de filtro acima do limite', 'GET', items + '?nome=' + 'x'.repeat(121), 422));
auto.push(req('Categoria de filtro vazia', 'GET', items + '?categoria=', 422));
auto.push(req('Categoria de filtro acima do limite', 'GET', items + '?categoria=' + 'x'.repeat(61), 422));
auto.push(req('UUID de lista malformado', 'GET', root + '/invalido', 400));
auto.push(req('UUID de item malformado', 'GET', items + '/invalido', 400));
for (const method of ['GET', 'PATCH', 'DELETE']) auto.push(req(`Lista inexistente — ${method}`, method, missing, 404, method === 'PATCH' ? { nome: 'Ausente' } : undefined));
auto.push(req('Listar itens de lista inexistente', 'GET', missing + '/itens', 404));
auto.push(req('Criar item de lista inexistente', 'POST', missing + '/itens', 404, { nome: 'Ausente' }));
auto.push(req('Item inexistente', 'GET', items + '/{{missingId}}', 404));
auto.push(req('Método não contratado', 'PUT', list, 405, { nome: 'Outro' }));
const media = req('Content-Type não suportado', 'POST', root, 415, {}, '', '', { 'Content-Type': 'text/plain' });
media.request.body.raw = 'texto'; auto.push(media);
auto.push(req('Accept não suportado', 'GET', root, 406, undefined, '', '', { Accept: 'text/plain' }));
auto.push(req('Unicidade com duas escritas concorrentes', 'GET', items, 200, undefined, `
if (pm.response.code === 200) {
  const results = [];
  for (let i = 0; i < 2; i++) {
    pm.sendRequest({
      url: pm.variables.replaceIn('{{baseUrl}}/api/v1/listas/{{listaId}}/itens'),
      method: 'POST', header: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: { mode: 'raw', raw: JSON.stringify({ nome: 'Concorrente-' + pm.collectionVariables.get('runPrefix') }) }
    }, (err, response) => {
      pm.test('Escrita concorrente ' + (i + 1) + ' respondeu sem erro de transporte', () => pm.expect(err).not.to.exist);
      results.push(response ? response.code : 0);
      if (response && response.code === 409) pm.test('Conflito concorrente usa Problem Details', () => {
        pm.expect(response.headers.get('Content-Type')).to.match(/^application\\/problem\\+json/);
        pm.expect(response.json().status).to.eql(409);
      });
      if (results.length === 2) pm.test('Uma criação e um conflito, nunca 500', () => pm.expect(results.sort()).to.eql([201,409]));
    });
  }
}
`));
auto.push(req('Só um item da disputa foi persistido', 'GET', items + '?nome=Concorrente-{{runPrefix}}', 200, undefined,
  `pm.test('Restrição única persistiu apenas um item', () => pm.expect(pm.response.json().total).to.eql(1));`));
auto.push(req('Exclusão de item', 'DELETE', item, 204));
auto.push(req('Item excluído não existe', 'GET', item, 404));
auto.push(req('Repetir exclusão do item', 'DELETE', item, 404));
auto.push(req('OpenAPI gerado', 'GET', '/q/openapi?format=json', 200, undefined, `
pm.test('Dez operações, UUIDs, Location e Problem Details documentados', () => {
  const api = pm.response.json();
  const paths = ['/api/v1/listas','/api/v1/listas/{listaId}','/api/v1/listas/{listaId}/itens','/api/v1/listas/{listaId}/itens/{itemId}'];
  pm.expect(Object.keys(api.paths).sort()).to.eql(paths.sort());
  const resolve = s => s.$ref ? api.components.schemas[s.$ref.split('/').pop()] : s;
  let count = 0;
  Object.values(api.paths).forEach(methods => Object.entries(methods).forEach(([method, op]) => {
    count++;
    ['400','404','409','422','500','503'].forEach(code => pm.expect(op.responses[code].content).to.have.property('application/problem+json'));
    (op.parameters || []).filter(p => p.in === 'path').forEach(p => pm.expect(resolve(p.schema).format).to.eql('uuid'));
    if (method === 'post') pm.expect(op.responses['201'].headers).to.have.property('Location');
  }));
  pm.expect(count).to.eql(10);
});`));
auto.push(req('Swagger UI empacotada', 'GET', '/q/swagger-ui/', 200, undefined,
  `pm.test('HTML do Swagger', () => pm.expect(pm.response.text()).to.match(/swagger-ui/i));`, '', { Accept: 'text/html' }));

// A limpeza não aceita IDs arbitrários: exige ID capturado de criação desta collection.
function cleanup(key) {
  return req('Limpar somente ' + key + ' desta execução', 'DELETE', `${root}/{{${key}}}`, [204, 404], undefined, `
if ([204,404].includes(pm.response.code)) {
  const owned = JSON.parse(pm.collectionVariables.get('ownedLists') || '{}');
  delete owned[pm.collectionVariables.get('${key}')];
  pm.collectionVariables.set('ownedLists', JSON.stringify(owned));
}`, `
const id = pm.collectionVariables.get('${key}');
const owned = JSON.parse(pm.collectionVariables.get('ownedLists') || '{}');
if (!id || !Object.prototype.hasOwnProperty.call(owned, id) || !owned[id].startsWith(pm.collectionVariables.get('runPrefix'))) {
  pm.execution.skipRequest();
}
`);
}
const cleanupFolder = {
  name: '02 — Limpeza segura (automática ou recuperação)',
  description: 'Executada após a suíte automática. Se interromper o Runner, use runMode=cleanup e execute novamente. Nunca apaga listas não capturadas pela collection.',
  event: [event('prerequest', `
if (!['automatic','cleanup'].includes(pm.collectionVariables.get('runMode'))) pm.execution.skipRequest();
if (!pm.collectionVariables.get('listaId')) pm.execution.skipRequest();
`)],
  item: [cleanup('listaId'), cleanup('segundaListaId'),
    req('Lista removida não é mais consultável', 'GET', list, 404),
    req('Itens da lista removida não são acessíveis', 'GET', items, 404),
    req('Item remanescente não é acessível após excluir lista', 'GET', `${items}/{{leiteId}}`, 404, undefined, '',
      `if (!pm.collectionVariables.get('leiteId')) pm.execution.skipRequest();`),
  ],
};
const seed = [
  req('Semear lista para reinício/troca de dono', 'POST', root, 201, { nome: '{{runPrefix}}-persistencia' }, createdList, init),
  req('Semear item persistente', 'POST', items, 201, { nome: 'Item persistente', quantidade: 2, precoEstimado: 3.45 }, saveItem('itemId')),
];
const guard = `
if (!pm.collectionVariables.get('listaId') || !pm.collectionVariables.get('itemId')) {
  pm.test('Dados da semeadura estão salvos', () => {
    pm.expect(pm.collectionVariables.get('listaId'), 'Execute seed e persista as variáveis primeiro').to.be.a('string').and.not.empty;
    pm.expect(pm.collectionVariables.get('itemId')).to.be.a('string').and.not.empty;
  });
  pm.execution.setNextRequest(null); pm.execution.skipRequest(); throw new Error('Execute runMode=seed primeiro.');
}`;
const manual = [
  folder('03 — Semear teste manual de persistência', 'seed', seed, 'runMode=seed. Execute, reinicie a API sem apagar o banco e use runMode=verify. Não execute seed novamente antes da limpeza.'),
  folder('04 — Verificar persistência após reinício', 'verify', [
    req('Mesma lista após reinício', 'GET', list, 200, undefined,
      `pm.test('Nome e UUID persistiram', () => { const p = pm.response.json(); pm.expect(p.id).to.eql(pm.collectionVariables.get('listaId')); pm.expect(p.nome).to.eql(pm.collectionVariables.get('runPrefix') + '-persistencia'); });`, guard),
    req('Mesmo item após reinício', 'GET', item, 200, undefined,
      `pm.test('Valores persistiram', () => { const p = pm.response.json(); pm.expect(p.id).to.eql(pm.collectionVariables.get('itemId')); pm.expect(p.quantidade).to.eql(2); pm.expect(p.precoEstimado).to.eql(3.45); });`, guard),
  ], 'runMode=verify, após seed e reinício da API com o mesmo dono. Depois use runMode=cleanup.'),
  folder('05 — Isolamento entre donos (configuração manual)', 'other-owner', [
    ...['GET', 'PATCH', 'DELETE'].map(method => req(`Lista de outro dono — ${method}`, method, list, 404, method === 'PATCH' ? { nome: 'Outro dono' } : undefined, '', guard)),
    req('Item de outro dono', 'GET', item, 404, undefined, '', guard),
    req('Itens de lista de outro dono', 'GET', items, 404, undefined, '', guard),
    req('Listagem não revela lista de outro dono', 'GET', root + '?nome={{runPrefix}}', 200, undefined,
      `pm.test('Nenhum recurso visível', () => pm.expect(pm.response.json().total).to.eql(0));`, guard),
  ], 'Depois de seed, reinicie o servidor com outro DEV_USER_ID e runMode=other-owner. Header não altera dono. Restaure o dono original antes de verify/cleanup. Não limpar com outro dono: 404 não significa remoção do recurso original.'),
  folder('06 — Identidade desabilitada (configuração manual)', 'disabled', [
    req('Leitura indisponível', 'GET', root, 503),
    req('Escrita indisponível', 'POST', root, 503, { nome: 'Não deve ser criada' }),
  ], 'Reinicie com DEV_IDENTITY_ENABLED=false e use runMode=disabled. Restaure true para os outros testes.'),
];
const collection = {
  info: { name: 'TáNaLista — Sprint 1 — CRUD e validações', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    description: 'Importe este único arquivo. API iniciada e identidade de desenvolvimento habilitada; baseUrl padrão http://localhost:8081. Execute a collection inteira no Runner, 1 iteração, na ordem, runMode=automatic. Scripts capturam UUIDs e conferem respostas, inclusive duas escritas concorrentes via pm.sendRequest. Dados próprios são removidos na pasta 02. Não use produção ou banco com dados sensíveis. Modos manuais seed/verify/other-owner/disabled exigem configuração/reinício do servidor; cleanup recupera execução interrompida com o dono original. Não cobre gRPC/compras/autenticação reais (não implementados) nem falhas 500 induzidas. Não define segredos nem requer environment separado.' },
  variable: Object.entries({ baseUrl: 'http://localhost:8081', runMode: 'automatic', runPrefix: '', listaId: '', segundaListaId: '', itemId: '', leiteId: '', missingId: '', ownedLists: '{}' })
    .map(([key, value]) => ({ key, value, type: 'string' })),
  auth: { type: 'noauth' },
  event: [event('prerequest', `
const base = pm.collectionVariables.get('baseUrl').replace(/\\/+$/, '');
if (!/^https?:\\/\\//.test(base)) throw new Error('baseUrl deve começar com http:// ou https://');
pm.variables.set('baseUrl', base);
const mode = pm.collectionVariables.get('runMode');
if (!['automatic','cleanup','seed','verify','other-owner','disabled'].includes(mode)) {
  pm.execution.setNextRequest(null); pm.execution.skipRequest(); throw new Error('runMode inválido.');
}
`)],
  item: [folder('01 — Suíte automática (executar na ordem)', 'automatic', auto, 'CRUDs, normalização, filtros, paginação, limites, JSON/HTTP inválidos, isolamento entre listas, OpenAPI e Swagger. Pasta 02 limpa os dados ao terminar.'), cleanupFolder, ...manual],
};
await mkdir('postman', { recursive: true });
await writeFile('postman/TaNaLista-Sprint1.postman_collection.json', JSON.stringify(collection, null, 2) + '\n');
console.log(`Collection gerada: ${auto.length} requisições automáticas + limpeza e ${manual.length} pastas manuais.`);
