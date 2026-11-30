import { writeFile } from 'node:fs/promises';

// Regenerar: node scripts/generate-postman-video.mjs
const root = '/api/v1/listas';
const lista = `${root}/{{listaId}}`;
const itens = `${lista}/itens`;
const cafe = `${itens}/{{itemId}}`;
const event = (listen, code) => ({ listen, script: { type: 'text/javascript', exec: code.trim().split('\n') } });
function req(name, method, path, status, body, test = '', pre = '', description = '') {
  const request = {
    method,
    header: [{ key: 'Accept', value: status >= 400 ? 'application/problem+json' : 'application/json' }],
    url: '{{baseUrl}}' + path,
    description: `Status esperado: ${status}. ${description}`,
  };
  if (body !== undefined) {
    request.header.push({ key: 'Content-Type', value: 'application/json' });
    request.body = { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } };
  }
  return { name, request, event: [
    event('prerequest', pre || '// Sem preparação adicional.'),
    event('test', `
pm.test('HTTP ${status}', () => pm.response.to.have.status(${status}));
${status === 204 ? "pm.test('204 sem corpo', () => pm.expect(pm.response.text()).to.eql(''));" : ''}
${status >= 400 ? `pm.test('Problem Details — RFC 9457', () => {
  pm.expect(pm.response.headers.get('Content-Type')).to.match(/^application\\/problem\\+json/);
  const p = pm.response.json();
  pm.expect(p.status).to.eql(${status});
  ['type', 'title', 'detail', 'instance'].forEach(k => pm.expect(p[k], k).to.be.a('string'));
  pm.expect(p.instance).to.eql(pm.variables.replaceIn(pm.request.url.toString()).replace(/^https?:\\/\\/[^/]+/, '').split('?')[0]);
  pm.expect(p.detail).not.to.match(/SQL|Exception|password|stacktrace/i);
});` : ''}
${status === 201 ? `pm.test('UUID e Location', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  pm.expect(pm.response.headers.get('Location')).to.match(new RegExp('/' + p.id + '$'));
});` : ''}
${test}`),
  ] };
}
const save = key => `if (pm.response.code === 201) pm.collectionVariables.set('${key}', pm.response.json().id);`;
const checkLista = `pm.test('Mesma lista Mercado', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.eql(pm.collectionVariables.get('listaId'));
  pm.expect(p.nome).to.eql('Vídeo Sprint 1 — ' + pm.collectionVariables.get('ensaio') + ' — Mercado');
});`;
const checkCafe = quantidade => `pm.test('Café com campos preservados', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.eql(pm.collectionVariables.get('itemId'));
  pm.expect(p.listaId).to.eql(pm.collectionVariables.get('listaId'));
  pm.expect(p.nome).to.eql('Café');
  pm.expect(p.quantidade).to.eql(${quantidade});
  pm.expect(p.unidade).to.eql('UNIDADE');
  pm.expect(p.categoria).to.eql('ALIMENTOS');
  pm.expect(p.precoEstimado).to.eql(6.5);
});`;
const page = (total, index, key) => `pm.test('Paginação, total e tamanho', () => {
  const p = pm.response.json();
  pm.expect(p.total).to.eql(${total}); pm.expect(p.page).to.eql(${index});
  pm.expect(p.size).to.eql(1); pm.expect(p.items).to.have.lengthOf(1);
  ${index === 0 ? `pm.collectionVariables.set('${key}', p.items[0].id);` : `pm.expect(p.items[0].id).not.to.eql(pm.collectionVariables.get('${key}'));`}
});`;
const ownedGuard = key => `
const id = pm.collectionVariables.get('${key}');
if (!id || !pm.collectionVariables.get('ensaio')) {
  pm.execution.skipRequest(); throw new Error('Execute primeiro a criação correspondente nesta collection.');
}`;
const collection = {
  info: {
    name: 'TáNaLista — Vídeo Sprint 1 — Roteiro de demonstração',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    description: 'Baseada em docs/video-sprint1.md. Importe somente este JSON. Inicie a API com DEV_IDENTITY_ENABLED=true em ambiente confiável, mantendo o mesmo DEV_USER_ID. baseUrl padrão: http://localhost:8081. Execute as requisições da pasta 01 na ordem (manualmente ou pelo Runner, uma iteração). Os IDs são capturados automaticamente. O nome recebe um sufixo exclusivo por ensaio; o filtro mantém video sprint 1 e inclui esse sufixo para isolar o total. PARE após a pasta 01, reinicie somente a API sem apagar/parar o PostgreSQL, e execute a pasta 02 para demonstrar persistência real. Depois execute a pasta 03 para os erros. A pasta 04 é limpeza OPCIONAL: somente selecione-a após a demonstração. Não execute a collection inteira no Runner, pois isso não permite a pausa do reinício e limparia os dados. Em execução manual, use a mesma aba/collection e preserve os valores atuais das variáveis; no Runner, habilite Keep variable values para reutilizar os UUIDs entre pastas. Não sobrescreva IDs com dados alheios. Não requer environment nem autenticação real. Swagger, Compose, arquitetura, Actions e publicação do vídeo são evidências fora desta collection.',
  },
  auth: { type: 'noauth' },
  variable: Object.entries({ baseUrl: 'http://localhost:8081', ensaio: '', listaId: '', reservaId: '', itemId: '', leiteId: '', listaPage0Id: '', itemPage0Id: '', missingId: 'ffffffff-ffff-ffff-ffff-ffffffffffff' }).map(([key, value]) => ({ key, value, type: 'string' })),
  item: [
    { name: '01 — 0:30–2:00 — Dois CRUDs, paginação e filtros', description: 'Execute na ordem. Ao terminar, mantenha Mercado e Café e reinicie somente a API antes da pasta 02.', item: [
      req('01 — Criar lista do ensaio', 'POST', root, 201, { nome: 'Vídeo Sprint 1 — {{ensaio}}' }, save('listaId'), `
if (pm.collectionVariables.get('listaId') || pm.collectionVariables.get('reservaId')) {
  pm.execution.skipRequest(); throw new Error('Ensaio anterior pendente. Faça a limpeza opcional antes de criar outro.');
}
pm.collectionVariables.set('ensaio', pm.variables.replaceIn('{{$guid}}'));
['itemId', 'leiteId', 'listaPage0Id', 'itemPage0Id'].forEach(k => pm.collectionVariables.set(k, ''));`),
      req('02 — Consultar lista criada', 'GET', lista, 200, undefined, `pm.test('UUID capturado', () => pm.expect(pm.response.json().id).to.eql(pm.collectionVariables.get('listaId')));`),
      req('03 — Criar lista Reserva', 'POST', root, 201, { nome: 'Vídeo Sprint 1 — {{ensaio}} — Reserva' }, save('reservaId')),
      req('04 — Listas: filtro e primeira página', 'GET', root + '?nome=video%20sprint%201%20%E2%80%94%20{{ensaio}}&page=0&size=1', 200, undefined, page(2, 0, 'listaPage0Id')),
      req('05 — Listas: próxima página', 'GET', root + '?nome=video%20sprint%201%20%E2%80%94%20{{ensaio}}&page=1&size=1', 200, undefined, page(2, 1, 'listaPage0Id')),
      req('06 — Renomear primeira lista para Mercado', 'PATCH', lista, 200, { nome: 'Vídeo Sprint 1 — {{ensaio}} — Mercado' }, checkLista),
      req('07 — Criar Café completo', 'POST', itens, 201, { nome: 'Café', quantidade: 2, unidade: 'UNIDADE', categoria: 'ALIMENTOS', precoEstimado: 6.5 }, save('itemId') + checkCafe(2)),
      req('08 — Criar Leite 200g', 'POST', itens, 201, { nome: 'Leite 200g', categoria: 'ALIMENTOS' }, save('leiteId')),
      req('09 — Itens: primeira página', 'GET', itens + '?page=0&size=1', 200, undefined, page(2, 0, 'itemPage0Id')),
      req('10 — Itens: próxima página', 'GET', itens + '?page=1&size=1', 200, undefined, page(2, 1, 'itemPage0Id')),
      req('11 — Filtrar Leite e ALIMENTOS', 'GET', itens + '?nome=leite&categoria=ALIMENTOS', 200, undefined, `pm.test('Somente Leite', () => { const p = pm.response.json(); pm.expect(p.total).to.eql(1); pm.expect(p.items).to.have.lengthOf(1); pm.expect(p.items[0].id).to.eql(pm.collectionVariables.get('leiteId')); });`),
      req('12 — Consultar Café individual', 'GET', cafe, 200, undefined, checkCafe(2)),
      req('13 — PATCH Café: quantidade 3', 'PATCH', cafe, 200, { quantidade: 3 }, checkCafe(3)),
      req('14 — Excluir Leite', 'DELETE', `${itens}/{{leiteId}}`, 204, undefined, "if (pm.response.code === 204) pm.collectionVariables.set('leiteId', '');", ownedGuard('leiteId')),
      req('15 — Excluir lista Reserva', 'DELETE', `${root}/{{reservaId}}`, 204, undefined, "if (pm.response.code === 204) pm.collectionVariables.set('reservaId', '');", ownedGuard('reservaId')),
    ] },
    { name: '02 — 2:00–3:00 — Persistência APÓS reiniciar a API', description: 'PAUSA MANUAL: execute docker compose restart api ou Ctrl+C seguido de mise run dev. Não pare o PostgreSQL. Só então execute estes GETs; eles não reiniciam a API.', item: [
      req('16 — Mesma lista Mercado após reinício', 'GET', lista, 200, undefined, checkLista),
      req('17 — Mesmo Café após reinício', 'GET', cafe, 200, undefined, checkCafe(3)),
    ] },
    { name: '03 — 4:00–4:35 — Validação e Problem Details', item: [
      req('18 — Nome de lista vazio → 422', 'POST', root, 422, { nome: '' }),
      req('19 — Item equivalente a Café → 409', 'POST', itens, 409, { nome: '  CAFE  ' }),
      req('20 — UUID inválido → 400', 'GET', root + '/invalido', 400),
      req('21 — UUID inexistente → 404', 'GET', root + '/{{missingId}}', 404, undefined, '', '', 'O UUID padrão só retorna 404 se não existir para o dono atual. Se existir, ajuste missingId para outro UUID válido e ausente.'),
    ] },
    { name: '04 — Limpeza OPCIONAL — somente após a demonstração', description: 'Execute com o mesmo DEV_USER_ID. Não altere os UUIDs capturados. Excluir a lista Mercado também remove o Café. Inclui Reserva para recuperar ensaio interrompido. Em caso de 404, confirme o dono original antes de apagar valores das variáveis.', item: [
      req('22 — Limpar Reserva se o ensaio foi interrompido', 'DELETE', `${root}/{{reservaId}}`, 204, undefined, "if (pm.response.code === 204) pm.collectionVariables.set('reservaId', '');", "if (!pm.collectionVariables.get('reservaId')) pm.execution.skipRequest();"),
      req('23 — Excluir Mercado e seus itens', 'DELETE', lista, 204, undefined, `if (pm.response.code === 204) ['listaId', 'itemId', 'leiteId'].forEach(k => pm.collectionVariables.set(k, ''));`, ownedGuard('listaId')),
    ] },
  ],
};
await writeFile('postman/TaNaLista-Video-Sprint1.postman_collection.json', JSON.stringify(collection, null, 2) + '\n');
console.log('Collection do vídeo gerada: 23 requisições em 4 pastas.');
