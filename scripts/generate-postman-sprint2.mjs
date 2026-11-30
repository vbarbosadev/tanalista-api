import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// JSON v2.1 importável no Postman Desktop; OpenAPI continua gerado pelo Quarkus.
const event = (listen, code) => ({
  listen, script: { type: 'text/javascript', exec: code.trim().split('\n') },
});
const uuid = String.raw`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`;
const env = key => `pm.environment.get('${key}')`;
const set = (key, value) => `pm.environment.set('${key}', ${value});`;

export const runtimeKeys = [
  'runPrefix', 'runBaseUrl', 'emailA', 'senhaA', 'emailB', 'senhaB',
  'tokenA', 'tokenB', 'usuarioA', 'usuarioB', 'listaId', 'reservaId',
  'itemId', 'leiteId', 'itemBarcodeId', 'itemSemGoId', 'ownedLists',
  'listaNome', 'produtoNome', 'produtoUnidade', 'produtoCategoria',
  'cleanupLista', 'cleanupReserva', 'barcodeConsultado',
];

const rootPre = `
function stop(message) {
  pm.test('Pré-condições seguras', () => { throw new Error(message); });
  pm.execution.setNextRequest(null);
  pm.execution.skipRequest();
}
(() => {
  if (!pm.environment || !pm.environment.name) return stop('Selecione o environment Sprint 2 importado.');
  const mode = pm.environment.get('runMode');
  if (!['video', 'automatic', 'go-down', 'persist', 'cleanup'].includes(mode))
    return stop('runMode deve ser video, automatic, go-down, persist ou cleanup.');
  const rawBase = String(pm.environment.get('baseUrl') || '').replace(/\\/+$/, '');
  if (!/^https?:\\/\\/[^\\s/?#@]+(?::\\d+)?$/.test(rawBase))
    return stop('baseUrl deve conter somente origem HTTP(S), sem credenciais ou /api/v1.');
  pm.variables.set('baseUrl', rawBase);
  const init = pm.info.requestName === '00.1 — Iniciar ensaio e verificar readiness';
  let owned;
  try { owned = JSON.parse(pm.environment.get('ownedLists') || '{}'); }
  catch (_) { return stop('ownedLists inválido: preserve o environment e investigue antes de limpar.'); }
  if (!owned || Array.isArray(owned) || typeof owned !== 'object')
    return stop('ownedLists deve ser um objeto.');
  if (init && ['video', 'automatic'].includes(mode)) {
    if (Object.keys(owned).length) return stop('Há listas rastreadas: execute cleanup antes de novo ensaio.');
    ${runtimeKeys.map(key => `pm.environment.unset('${key}');`).join('\n    ')}
    const id = pm.variables.replaceIn('{{$guid}}');
    pm.environment.set('runPrefix', 'video-s2-' + id);
    pm.environment.set('emailA', 'video-a-' + id + '@example.com');
    pm.environment.set('emailB', 'video-b-' + id + '@example.com');
    pm.environment.set('senhaA', 'Demo-A!' + id);
    pm.environment.set('senhaB', 'Demo-B!' + id);
    pm.environment.set('runBaseUrl', rawBase);
    pm.environment.set('ownedLists', '{}');
    pm.environment.set('listaNome', 'video-s2-' + id + ' — Mercado');
  } else if (!init && pm.environment.get('runBaseUrl') !== rawBase) {
    return stop('Execute a preparação primeiro; não troque de baseUrl com recursos pendentes.');
  }
  // Evita que globals/data de Runner substituam silenciosamente tokens e IDs.
  for (const key of ${JSON.stringify(runtimeKeys)}) {
    pm.variables.set(key, pm.environment.get(key) ?? '');
  }
  pm.variables.set('barcode', pm.environment.get('barcode') || '');
})();
`;

function req(name, method, path, expected, options = {}) {
  const { body, after = '', pre = '', auth = 'tokenA', needs = [], description = '', raw = false, when = '' } = options;
  const codes = [].concat(expected);
  const request = {
    method,
    header: [{ key: 'Accept', value: 'application/json, application/problem+json' }],
    auth: auth === null ? { type: 'noauth' } : {
      type: 'bearer', bearer: [{ key: 'token', value: auth === 'invalid' ? 'token-invalido' : `{{${auth}}}`, type: 'string' }],
    },
    url: '{{baseUrl}}' + path,
    description: `${description}\n\nHTTP esperado: ${codes.join(' ou ')}. Somente dados fictícios. Não mostrar tokens ou senhas no vídeo.`,
  };
  if (body !== undefined) {
    request.header.push({ key: 'Content-Type', value: 'application/json' });
    request.body = { mode: 'raw', raw: raw ? body : JSON.stringify(body, null, 2),
      options: { raw: { language: 'json' } } };
  }
  const prerequisites = [...new Set([...needs, ...(auth && auth !== 'invalid' ? [auth] : [])])];
  const before = `
(() => {
  ${when ? `if (!(${when})) { pm.execution.skipRequest(); return; }` : ''}
  const missing = ${JSON.stringify(prerequisites)}.filter(key => !pm.environment.get(key));
  if (missing.length) {
    pm.test('Pré-requisitos disponíveis', () => { throw new Error('Execute etapas anteriores: ' + missing.join(', ')); });
    pm.execution.setNextRequest(null);
    pm.execution.skipRequest();
    return;
  }
  ${pre}
})();
`;
  const tests = `
const expected = ${JSON.stringify(codes)};
pm.test('HTTP esperado: ' + expected.join('/'), () => pm.expect(pm.response.code).to.be.oneOf(expected));
if (!expected.includes(pm.response.code)) pm.execution.setNextRequest(null);
let parsable = true;
if (pm.response.code !== 204) {
  try { pm.response.json(); }
  catch (_) {
    parsable = false;
    pm.test('API respondeu JSON, não página de login/proxy', () => {
      throw new Error('Resposta não JSON. Confira baseUrl e acesso à porta privada do Codespaces; use o túnel do roteiro.');
    });
    pm.execution.setNextRequest(null);
  }
}
if (pm.response.code >= 400 && parsable) {
  pm.test('Problem Details sem detalhes internos', () => {
    pm.expect(pm.response.headers.get('Content-Type')).to.match(/application\\/problem\\+json/i);
    const p = pm.response.json();
    pm.expect(p.status).to.eql(pm.response.code);
    for (const field of ['type', 'title', 'detail', 'instance']) pm.expect(p[field]).to.be.a('string');
    const path = pm.variables.replaceIn(pm.request.url.toString()).replace(/^https?:\\/\\/[^/]+/, '').split('?')[0];
    pm.expect(p.instance).to.eql(path);
    pm.expect(p.detail).not.to.match(/SQLException|stacktrace|jdbc:|BEGIN PRIVATE KEY/i);
  });
}
if (pm.response.code === 204) pm.test('204 sem corpo', () => pm.expect(pm.response.text()).to.eql(''));
// Não captura estado nem token de uma resposta com status inesperado.
if (expected.includes(pm.response.code) && parsable) {
  ${after}
}
`;
  return { name, request, event: [event('prerequest', before), event('test', tests)] };
}

function folder(name, modes, item, description) {
  return { name, description, item, event: [event('prerequest', `
if (!${JSON.stringify(modes)}.includes(pm.environment.get('runMode'))) pm.execution.skipRequest();
`)] };
}

const mainModes = ['video', 'automatic'];
const root = '/api/v1';
const list = `${root}/listas/{{listaId}}`;
const items = `${list}/itens`;
const item = `${items}/{{itemId}}`;
const ready = `
const up = pm.response.json().status === 'UP';
pm.test('API e banco prontos', () => pm.expect(up).to.eql(true));
if (!up) pm.execution.setNextRequest(null);
`;
const profile = who => `
pm.test('Perfil do usuário ${who}', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.eql(${env('usuario' + who)});
  pm.expect(p.email).to.eql(${env('email' + who)});
  pm.expect(p).not.to.have.property('senha');
});
`;
const register = who => req(`Cadastrar usuário ${who}`, 'POST', `${root}/auth/cadastro`, 201, {
  auth: null, needs: ['email' + who, 'senha' + who],
  body: { email: `{{email${who}}}`, senha: `{{senha${who}}}` },
  after: `
const p = pm.response.json();
pm.test('Cadastro sem senha/hash', () => {
  pm.expect(p.id).to.match(${uuid});
  pm.expect(p.email).to.eql(${env('email' + who)});
  pm.expect(Object.keys(p).sort()).to.eql(['email', 'id']);
});
if (${uuid}.test(p.id) && p.email === ${env('email' + who)}) ${set('usuario' + who, 'p.id')}
`,
});
const login = who => req(`Login ${who} — capturar token (ocultar corpo no vídeo)`, 'POST', `${root}/auth/login`, 200, {
  auth: null, needs: ['email' + who, 'senha' + who],
  pre: `pm.environment.unset('token${who}');`,
  body: { email: `{{email${who}}}`, senha: `{{senha${who}}}` },
  after: `
const p = pm.response.json();
pm.test('Bearer com validade de 30 minutos e sem cache', () => {
  pm.expect(p.token_type).to.eql('Bearer');
  pm.expect(p.expires_in).to.eql(1800);
  pm.expect(p.access_token).to.be.a('string');
  pm.expect(p.access_token.split('.')).to.have.lengthOf(3);
  pm.expect(pm.response.headers.get('Cache-Control')).to.include('no-store');
});
if (p.token_type === 'Bearer' && typeof p.access_token === 'string' && p.access_token.split('.').length === 3)
  ${set('token' + who, 'p.access_token')}
`,
});
const saveList = (key, nameExpression) => `
const p = pm.response.json();
const correct = ${uuid}.test(p.id) && p.nome === ${nameExpression} && p.donoId === ${env('usuarioA')};
pm.test('Lista criada pelo dono A, UUID e Location', () => {
  pm.expect(correct).to.eql(true);
  pm.expect(pm.response.headers.get('Location')).to.match(new RegExp('/' + p.id + '$'));
});
if (correct) {
  const owned = JSON.parse(${env('ownedLists')});
  owned[p.id] = p.nome;
  ${set('ownedLists', 'JSON.stringify(owned)')}
  ${set(key, 'p.id')}
}
`;
const checkItem = `
pm.test('Item persistido e relacionado à lista', () => {
  const p = pm.response.json();
  pm.expect(p.id).to.eql(${env('itemId')});
  pm.expect(p.listaId).to.eql(${env('listaId')});
  pm.expect(p.nome).to.eql('Café 500g');
  pm.expect(p.quantidade).to.eql(3);
  pm.expect(p.precoEstimado).to.eql(null);
  pm.expect(p.unidade).to.eql('UNIDADE');
});
`;
const saveItem = (key, listKey = 'listaId') => `
const p = pm.response.json();
pm.test('Item com UUID, relação e Location', () => {
  pm.expect(p.id).to.match(${uuid});
  pm.expect(p.listaId).to.eql(${env(listKey)});
  pm.expect(pm.response.headers.get('Location')).to.match(new RegExp('/' + p.id + '$'));
});
if (${uuid}.test(p.id) && p.listaId === ${env(listKey)}) ${set(key, 'p.id')}
`;
const page = total => `
pm.test('Envelope de paginação e total', () => {
  const p = pm.response.json();
  pm.expect(p.items).to.be.an('array');
  pm.expect(p.page).to.eql(0);
  pm.expect(p.size).to.eql(20);
  pm.expect(p.total).to.eql(${total});
});
`;
const safety = keys => `
const owned = JSON.parse(pm.environment.get('ownedLists') || '{}');
if (!${JSON.stringify(keys)}.every(key => owned[pm.environment.get(key)])) {
  pm.test('Somente recursos rastreados', () => { throw new Error('ID fora das listas criadas por este ensaio.'); });
  pm.execution.setNextRequest(null);
  pm.execution.skipRequest();
  return;
}
`;

const cleanupPair = (key, flag) => [
  req(`Conferir lista própria antes de excluir — ${key}`, 'GET', `${root}/listas/{{${key}}}`, 200, {
    when: `Object.hasOwn(JSON.parse(pm.environment.get('ownedLists') || '{}'), pm.environment.get('${key}'))`,
    needs: [key], pre: `pm.environment.unset('${flag}');\n` + safety([key]),
    after: `
const p = pm.response.json();
const owned = JSON.parse(${env('ownedLists')});
const correct = p.id === ${env(key)} && p.donoId === ${env('usuarioA')}
  && p.nome === owned[p.id] && p.nome.startsWith(${env('runPrefix')});
pm.test('Dono, nome e prefixo conferidos antes da exclusão', () => pm.expect(correct).to.eql(true));
if (correct) ${set(flag, 'p.id')}
`,
  }),
  req(`Excluir somente lista conferida e seus itens — ${key}`, 'DELETE', `${root}/listas/{{${key}}}`, 204, {
    when: `Object.hasOwn(JSON.parse(pm.environment.get('ownedLists') || '{}'), pm.environment.get('${key}'))`,
    needs: [key, flag], pre: safety([key]) + `
if (pm.environment.get('${flag}') !== pm.environment.get('${key}')) {
  pm.execution.setNextRequest(null); pm.execution.skipRequest(); return;
}
// Consome a autorização antes do envio, inclusive se o DELETE falhar.
pm.environment.unset('${flag}');
`,
    after: `
const owned = JSON.parse(${env('ownedLists')});
delete owned[${env(key)}];
${set('ownedLists', 'JSON.stringify(owned)')}
`,
  }),
];

export const collection = {
  info: {
    name: 'TáNaLista — Sprint 2 — Vídeo e validação autenticada',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    description: 'Importe também TaNaLista-Sprint2.postman_environment.json. Leia postman/VIDEO-SPRINT2.md. Execute uma iteração na ordem, sem paralelismo. Modo video preserva recursos; automatic limpa ao final; go-down/persist são manuais. Cria duas contas fictícias por ensaio: não existe exclusão de conta. Não exporte environment preenchido nem mostre tokens/senhas no vídeo. Barcode real exige provedor acessível; não aceita 404/503 como sucesso.',
  },
  auth: { type: 'noauth' },
  event: [event('prerequest', rootPre)],
  item: [
    folder('00 — Preparação', mainModes, [
      req('00.1 — Iniciar ensaio e verificar readiness', 'GET', '/q/health/ready', 200, { auth: null, after: ready }),
      req('OpenAPI gerado inclui autenticação, CRUD e barcode', 'GET', '/q/openapi?format=json', 200, {
        auth: null, after: `
pm.test('Contrato HTTP disponível', () => {
  const paths = pm.response.json().paths;
  for (const path of ['/api/v1/auth/cadastro', '/api/v1/auth/login', '/api/v1/auth/me',
    '/api/v1/listas', '/api/v1/listas/{listaId}/itens', '/api/v1/codigos-barras/{codigo}'])
    pm.expect(paths).to.have.property(path);
});
`,
      }),
    ], 'Gera credenciais fictícias e prefixo único. Bloqueia novo ensaio com listas pendentes.'),
    folder('01 — Cadastro, login e perfil', mainModes, [
      register('A'), login('A'),
      req('Perfil A autenticado', 'GET', `${root}/auth/me`, 200, { after: profile('A') }),
      req('Cadastro duplicado não cria outra conta', 'POST', `${root}/auth/cadastro`, 409, {
        auth: null, body: { email: '{{emailA}}', senha: '{{senhaA}}' },
      }),
      req('Senha incorreta retorna erro genérico', 'POST', `${root}/auth/login`, 401, {
        auth: null, body: { email: '{{emailA}}', senha: 'Senha-Errada-Ficticia!' },
      }),
    ], 'JWT capturado no environment ativo, sem copiar token manualmente.'),
    folder('02 — Listas, filtro e paginação', mainModes, [
      req('Criar lista Mercado', 'POST', `${root}/listas`, 201, {
        body: { nome: '{{listaNome}}' }, after: saveList('listaId', env('listaNome')),
      }),
      req('Criar lista Reserva', 'POST', `${root}/listas`, 201, {
        body: { nome: '{{runPrefix}} — Reserva' },
        after: saveList('reservaId', `${env('runPrefix')} + ' — Reserva'`),
      }),
      req('Listar somente listas deste ensaio', 'GET', `${root}/listas?nome={{runPrefix}}&page=0&size=20`, 200, {
        needs: ['listaId', 'reservaId'], after: page(2),
      }),
      req('Paginar uma lista por página', 'GET', `${root}/listas?nome={{runPrefix}}&page=0&size=1`, 200, {
        after: `pm.test('Página limitada no contrato', () => {
  const p = pm.response.json(); pm.expect(p.items).to.have.lengthOf(1);
  pm.expect(p.total).to.eql(2); pm.expect(p.size).to.eql(1); pm.expect(p.page).to.eql(0);
});`,
      }),
      req('Consultar lista por UUID', 'GET', list, 200, {
        needs: ['listaId'], after: `pm.test('UUID e dono', () => {
  pm.expect(pm.response.json().id).to.eql(${env('listaId')});
  pm.expect(pm.response.json().donoId).to.eql(${env('usuarioA')});
});`,
      }),
      req('Renomear lista por PATCH', 'PATCH', list, 200, {
        needs: ['listaId'], pre: safety(['listaId']),
        body: { nome: '{{runPrefix}} — Mercado atualizado' },
        after: `
const p = pm.response.json();
const name = ${env('runPrefix')} + ' — Mercado atualizado';
pm.test('Nome alterado', () => pm.expect(p.nome).to.eql(name));
if (p.id === ${env('listaId')} && p.nome === name) {
  ${set('listaNome', 'name')}
  const owned = JSON.parse(${env('ownedLists')}); owned[p.id] = name;
  ${set('ownedLists', 'JSON.stringify(owned)')}
}`,
      }),
      req('Nome vazio é rejeitado', 'POST', `${root}/listas`, 422, { body: { nome: '   ' } }),
    ], 'IDs são capturados. Listas continuam existentes ao terminar o modo video.'),
    folder('03 — Itens, PATCH, validação e relacionamento', mainModes, [
      req('Adicionar Café 500g', 'POST', items, 201, {
        needs: ['listaId'], pre: safety(['listaId']),
        body: { nome: 'Café 500g', quantidade: 2, unidade: 'UNIDADE', categoria: 'ALIMENTOS', precoEstimado: 6.5 },
        after: saveItem('itemId'),
      }),
      req('Adicionar Leite 1L', 'POST', items, 201, {
        needs: ['listaId'], pre: safety(['listaId']),
        body: { nome: 'Leite 1L', quantidade: 1, unidade: 'UNIDADE', categoria: 'ALIMENTOS', precoEstimado: 5.5 },
        after: saveItem('leiteId'),
      }),
      req('Listar itens com filtro de categoria', 'GET', `${items}?categoria=ALIMENTOS&page=0&size=20`, 200, {
        needs: ['listaId', 'itemId', 'leiteId'], after: page(2),
      }),
      req('Filtrar item por nome', 'GET', `${items}?nome=Caf&page=0&size=20`, 200, {
        needs: ['listaId', 'itemId'], after: page(1),
      }),
      req('Duplicidade normalizada de item', 'POST', items, 409, {
        needs: ['listaId', 'itemId'], pre: safety(['listaId']),
        body: { nome: '  CAFE 500g  ', quantidade: 1 },
      }),
      req('PATCH altera somente quantidade', 'PATCH', item, 200, {
        needs: ['listaId', 'itemId'], pre: safety(['listaId']), body: { quantidade: 3 },
        after: `pm.test('Omissão preserva campos', () => {
  const p = pm.response.json(); pm.expect(p.quantidade).to.eql(3);
  pm.expect(p.precoEstimado).to.eql(6.5); pm.expect(p.nome).to.eql('Café 500g');
});`,
      }),
      req('PATCH null limpa preço opcional', 'PATCH', item, 200, {
        needs: ['listaId', 'itemId'], pre: safety(['listaId']), body: { precoEstimado: null }, after: checkItem,
      }),
      req('Consultar estado persistido do item', 'GET', item, 200, {
        needs: ['listaId', 'itemId'], after: checkItem,
      }),
      req('Quantidade negativa é rejeitada', 'POST', items, 422, {
        needs: ['listaId'], pre: safety(['listaId']), body: { nome: 'Inválido', quantidade: -1 },
      }),
      req('PATCH vazio é rejeitado', 'PATCH', item, 422, {
        needs: ['listaId', 'itemId'], pre: safety(['listaId']), body: {},
      }),
      req('JSON malformado é rejeitado', 'POST', items, 400, {
        needs: ['listaId'], pre: safety(['listaId']), body: '{"nome":', raw: true,
      }),
      req('UUID malformado é rejeitado', 'GET', `${root}/listas/uuid-invalido`, 400),
      req('Item não pertence à lista Reserva', 'GET', `${root}/listas/{{reservaId}}/itens/{{itemId}}`, 404, {
        needs: ['reservaId', 'itemId'],
      }),
    ], 'Demonstra 201, 200, 400, 404, 409 e 422 com dados reais da API.'),
    folder('04 — Barcode via REST → gRPC → provedor', mainModes, [
      req('Consultar produto por código de barras — sucesso obrigatório', 'GET', `${root}/codigos-barras/{{barcode}}`, 200, {
        pre: `
pm.environment.unset('barcodeConsultado');
pm.environment.unset('produtoNome');
if (!/^(\\d{8}|\\d{12}|\\d{13})$/.test(pm.environment.get('barcode') || '')) {
  pm.test('Código configurado', () => { throw new Error('Configure barcode como string EAN/UPC válida.'); });
  pm.execution.setNextRequest(null); pm.execution.skipRequest(); return;
}`,
        after: `
const p = pm.response.json();
pm.test('Metadados externos sem criar item', () => {
  pm.expect(p.codigo).to.eql(pm.environment.get('barcode'));
  pm.expect(p.nome).to.be.a('string'); pm.expect(p.nome.trim().length).to.be.greaterThan(0);
  pm.expect(p.fonte).to.eql('open-food-facts');
  pm.expect(p).not.to.have.property('id');
});
if (p.codigo === pm.environment.get('barcode') && typeof p.nome === 'string' && p.nome.trim()) {
  ${set('barcodeConsultado', 'p.codigo')}
  ${set('produtoNome', "('Sugestão: ' + p.nome.trim()).slice(0, 120)")}
  ${set('produtoUnidade', "typeof p.unidade === 'string' && p.unidade.trim() ? p.unidade.trim().slice(0, 30) : null")}
  ${set('produtoCategoria', "typeof p.categoria === 'string' && p.categoria.trim() ? p.categoria.trim().slice(0, 60) : null")}
}`,
      }),
      req('Consulta barcode não adicionou itens automaticamente', 'GET', `${items}?page=0&size=20`, 200, {
        needs: ['listaId', 'barcodeConsultado'], after: page(2),
      }),
      req('Confirmar sugestão e criar item separadamente', 'POST', items, 201, {
        needs: ['listaId', 'barcodeConsultado', 'produtoNome'], pre: safety(['listaId']) + `
pm.request.body.update(JSON.stringify({
  nome: pm.environment.get('produtoNome'), quantidade: 1,
  unidade: pm.environment.get('produtoUnidade'), categoria: pm.environment.get('produtoCategoria')
}));`,
        body: { nome: '{{produtoNome}}', quantidade: 1 }, after: saveItem('itemBarcodeId'),
        description: 'Passo explícito de confirmação da sugestão. Não é escrita feita pela consulta de barcode.',
      }),
      req('Listagem agora contém três itens', 'GET', `${items}?page=0&size=20`, 200, {
        needs: ['listaId', 'itemBarcodeId'], after: page(3),
      }),
      req('Código de barras inválido retorna 422', 'GET', `${root}/codigos-barras/invalido`, 422),
      req('Barcode também exige Bearer', 'GET', `${root}/codigos-barras/{{barcode}}`, 401, { auth: null }),
    ], 'Provedor real pode falhar ou não conhecer o produto: isso falha o teste de sucesso, sem mascarar 404/503.'),
    folder('05 — Segurança e isolamento entre usuários', mainModes, [
      register('B'), login('B'),
      req('Perfil B diferente de A', 'GET', `${root}/auth/me`, 200, {
        auth: 'tokenB', after: profile('B') + `
pm.test('Identidades distintas', () => pm.expect(${env('usuarioB')}).not.to.eql(${env('usuarioA')}));
`,
      }),
      req('B não lista recursos do ensaio de A', 'GET', `${root}/listas?nome={{runPrefix}}&page=0&size=20`, 200, {
        auth: 'tokenB', after: page(0),
      }),
      req('B não consulta lista de A', 'GET', list, 404, { auth: 'tokenB', needs: ['listaId'] }),
      req('B não consulta item de A', 'GET', item, 404, { auth: 'tokenB', needs: ['listaId', 'itemId'] }),
      req('B não altera lista de A', 'PATCH', list, 404, {
        auth: 'tokenB', needs: ['listaId'], pre: safety(['listaId']), body: { nome: '{{runPrefix}} — alteração proibida' },
      }),
      req('B não exclui lista de A', 'DELETE', list, 404, {
        auth: 'tokenB', needs: ['listaId'], pre: safety(['listaId']),
      }),
      req('Sem token não lista recursos', 'GET', `${root}/listas`, 401, { auth: null, after: `
pm.test('Desafio Bearer presente', () => pm.expect(pm.response.headers.get('WWW-Authenticate')).to.include('Bearer'));
` }),
      req('Token inválido é rejeitado', 'GET', `${root}/listas`, 401, { auth: 'invalid' }),
      req('A continua acessando sua lista intacta', 'GET', list, 200, {
        needs: ['listaId'], after: `pm.test('Tentativa de B não alterou o recurso', () =>
  pm.expect(pm.response.json().nome).to.eql(${env('listaNome')}));`,
      }),
      req('A exclui o item Leite — 204 sem corpo', 'DELETE', `${items}/{{leiteId}}`, 204, {
        needs: ['listaId', 'leiteId'], pre: safety(['listaId']),
      }),
      req('Item Leite excluído não é encontrado', 'GET', `${items}/{{leiteId}}`, 404, {
        needs: ['listaId', 'leiteId'],
      }),
    ], 'Token A e B independentes; não muda dono no servidor. Não demonstra compartilhamento de listas.'),
    folder('06 — Manual: API sem Go', ['go-down'], [
      login('A'),
      req('Readiness continua UP sem Go', 'GET', '/q/health/ready', 200, { auth: null, after: ready }),
      req('Barcode indisponível não inventa produto', 'GET', `${root}/codigos-barras/{{barcode}}`, [503, 504]),
      req('CRUD continua lendo lista sem Go', 'GET', list, 200, { needs: ['listaId'] }),
      req('CRUD continua criando item manualmente sem Go', 'POST', `${root}/listas/{{reservaId}}/itens`, 201, {
        needs: ['reservaId'], pre: safety(['reservaId']),
        body: { nome: 'Inclusão manual sem Go', quantidade: 1 }, after: saveItem('itemSemGoId', 'reservaId'),
      }),
      req('Remover item criado sem Go', 'DELETE', `${root}/listas/{{reservaId}}/itens/{{itemSemGoId}}`, 204, {
        needs: ['reservaId', 'itemSemGoId'], pre: safety(['reservaId']),
        after: `pm.environment.unset('itemSemGoId');`,
      }),
    ], 'Pare barcode ANTES de executar. Restaure depois. Não executar durante o modo video/automatic.'),
    folder('07 — Manual: persistência após reiniciar API', ['persist'], [
      login('A'),
      req('Mesma lista após reinício', 'GET', list, 200, {
        needs: ['listaId'], after: `pm.test('UUID, dono e nome preservados', () => {
  const p = pm.response.json(); pm.expect(p.id).to.eql(${env('listaId')});
  pm.expect(p.donoId).to.eql(${env('usuarioA')}); pm.expect(p.nome).to.eql(${env('listaNome')});
});`,
      }),
      req('Mesmo item e PATCH preservados após reinício', 'GET', item, 200, {
        needs: ['listaId', 'itemId'], after: checkItem,
      }),
    ], 'Reinicie somente a API antes. Mesmo Neon, chaves e environment. Não altera dados.'),
    folder('08 — Limpeza restrita e encerramento', ['automatic', 'cleanup'], [
      login('A'),
      ...cleanupPair('listaId', 'cleanupLista'),
      ...cleanupPair('reservaId', 'cleanupReserva'),
      req('Limpar credenciais locais do environment', 'GET', '/q/health/ready', 200, {
        auth: null, pre: `
if (Object.keys(JSON.parse(pm.environment.get('ownedLists') || '{}')).length) {
  pm.test('Limpeza concluída antes de apagar referências', () => { throw new Error('Ainda há listas rastreadas. Preserve IDs e execute cleanup novamente.'); });
  pm.execution.setNextRequest(null); pm.execution.skipRequest(); return;
}`, after: ready + '\n' + runtimeKeys.map(key => `pm.environment.unset('${key}');`).join('\n'),
      }),
    ], 'Consulta dono/nome/prefixo antes de apagar somente as duas listas criadas. Exclusão em cascata remove seus itens. Contas fictícias permanecem no banco.'),
  ],
};

export const environment = {
  name: 'TáNaLista — Sprint 2 — LOCAL PRIVADO',
  values: [
    { key: 'baseUrl', value: 'https://opulent-space-lamp-jj599jg5qwpgf5q6q-8081.app.github.dev', type: 'default', enabled: true },
    { key: 'runMode', value: 'video', type: 'default', enabled: true },
    { key: 'barcode', value: '3017624010701', type: 'default', enabled: true },
    ...runtimeKeys.map(key => ({
      key, value: '', enabled: true,
      type: /^(token|senha)/.test(key) ? 'secret' : 'default',
    })),
  ],
  _postman_variable_scope: 'environment',
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await writeFile(new URL('../postman/TaNaLista-Sprint2.postman_collection.json', import.meta.url), JSON.stringify(collection, null, 2) + '\n');
  await writeFile(new URL('../postman/TaNaLista-Sprint2.postman_environment.json', import.meta.url), JSON.stringify(environment, null, 2) + '\n');
  console.log(`Sprint 2: ${collection.item.reduce((n, f) => n + f.item.length, 0)} requisições, ${collection.item.length} capítulos e environment sem credenciais reais.`);
}
