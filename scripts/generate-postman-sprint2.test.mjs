import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import vm from 'node:vm';
import { collection, environment, runtimeKeys } from './generate-postman-sprint2.mjs';

const requests = collection.item.flatMap(folder => folder.item);
const find = name => {
  const request = requests.find(r => r.name === name);
  assert.ok(request, name);
  return request;
};
const script = (entity, listen) => entity.event.find(e => e.listen === listen).script.exec.join('\n');
const idA = '11111111-1111-4111-8111-111111111111';
const idList = '22222222-2222-4222-8222-222222222222';

// Pequeno adaptador de assertions para testar scripts/guardas sem enviar HTTP.
function expect(actual, negate = false) {
  const check = condition => assert.equal(Boolean(condition), !negate);
  const chain = {
    eql: expected => {
      let equal = true;
      try { assert.deepEqual(actual, expected); } catch { equal = false; }
      check(equal);
    },
    match: regex => check(regex.test(actual)),
    oneOf: values => check(values.includes(actual)),
    include: part => check(actual?.includes(part)),
    property: key => check(Object.hasOwn(actual, key)),
    lengthOf: value => check(actual?.length === value),
    greaterThan: value => check(actual > value),
    a: type => check(type === 'array' ? Array.isArray(actual) : typeof actual === type),
  };
  chain.an = chain.a;
  for (const name of ['to', 'be', 'have']) Object.defineProperty(chain, name, { get: () => chain });
  Object.defineProperty(chain, 'not', { get: () => expect(actual, !negate) });
  return chain;
}

function sandbox(values = {}, response = {}) {
  const store = new Map(environment.values.map(v => [v.key, v.value]));
  for (const [key, value] of Object.entries(values)) store.set(key, value);
  const local = new Map();
  const state = { skipped: false, stopped: false, results: [], store };
  const pm = {
    environment: {
      name: environment.name, get: key => store.get(key),
      set: (key, value) => store.set(key, value), unset: key => store.delete(key),
    },
    variables: {
      set: (key, value) => local.set(key, value),
      replaceIn: value => value.replace(/\{\{([^}]+)\}\}/g, (_, key) =>
        key === '$guid' ? randomUUID() : String(local.get(key) ?? store.get(key) ?? '')),
    },
    execution: {
      skipRequest: () => { state.skipped = true; },
      setNextRequest: value => { assert.equal(value, null); state.stopped = true; },
    },
    info: { requestName: '' },
    request: {
      url: '{{baseUrl}}/api/v1/listas',
      body: { update: body => { state.body = body; } },
    },
    response: {
      code: response.code ?? 200,
      headers: { get: key => response.headers?.[key] ?? 'application/json' },
      json: () => {
        if (response.invalidJSON) throw new Error('HTML');
        // Igual ao sandbox Postman: objetos de resposta pertencem ao mesmo realm.
        return JSON.parse(JSON.stringify(response.body ?? {}));
      },
      text: () => response.text ?? '',
    },
    expect,
    test: (name, run) => {
      try { run(); state.results.push({ name, pass: true }); }
      catch (error) { state.results.push({ name, pass: false, message: error.message }); }
    },
  };
  const context = vm.createContext({ pm });
  // Usa o JSON do host nas funções dos scripts para comparar realms corretamente.
  context.JSON = JSON;
  state.run = (entity, listen) => {
    vm.runInContext(script(entity, listen), context);
  };
  state.pm = pm;
  return state;
}

test('todos os scripts são JavaScript válido e requests têm auth explícita', () => {
  for (const entity of [collection, ...collection.item, ...requests]) {
    for (const e of entity.event) new vm.Script(e.script.exec.join('\n'));
  }
  for (const request of requests) {
    assert.ok(['noauth', 'bearer'].includes(request.request.auth.type));
    assert.ok(request.request.url.startsWith('{{baseUrl}}/'));
  }
  assert.ok(requests.length > 50);
});

test('environment publicado não contém credenciais, tokens, IDs ou dados de execução', () => {
  for (const key of runtimeKeys) {
    const variable = environment.values.find(v => v.key === key);
    assert.equal(variable.value, '', key);
    if (/^(senha|token)/.test(key)) assert.equal(variable.type, 'secret');
  }
});

test('JSON gerado corresponde exatamente ao gerador', async () => {
  for (const [filename, expected] of [
    ['TaNaLista-Sprint2.postman_collection.json', collection],
    ['TaNaLista-Sprint2.postman_environment.json', environment],
  ]) {
    assert.deepEqual(JSON.parse(await readFile(new URL('../postman/' + filename, import.meta.url))), expected);
  }
});

test('preparação cria duas identidades fictícias distintas e liga execução à origem', () => {
  const s = sandbox();
  s.pm.info.requestName = '00.1 — Iniciar ensaio e verificar readiness';
  s.run(collection, 'prerequest');
  assert.equal(s.skipped, false);
  assert.match(s.store.get('emailA'), /@example\.com$/);
  assert.notEqual(s.store.get('emailA'), s.store.get('emailB'));
  assert.ok(s.store.get('senhaA').length >= 12);
  assert.equal(s.store.get('runBaseUrl'), s.store.get('baseUrl'));
});

test('não sobrescreve referências de limpeza em novo ensaio', () => {
  const s = sandbox({ ownedLists: '{"id":"video-s2-pendente"}', tokenA: 'preservar' });
  s.pm.info.requestName = '00.1 — Iniciar ensaio e verificar readiness';
  s.run(collection, 'prerequest');
  assert.equal(s.skipped, true);
  assert.equal(s.stopped, true);
  assert.equal(s.store.get('tokenA'), 'preservar');
  assert.equal(s.store.get('ownedLists'), '{"id":"video-s2-pendente"}');
});

test('bloqueia troca de ambiente/baseUrl com recursos pendentes', () => {
  const s = sandbox({ runBaseUrl: 'http://outro-host', ownedLists: '{}' });
  s.pm.info.requestName = 'Consultar lista por UUID';
  s.run(collection, 'prerequest');
  assert.equal(s.skipped, true);
  assert.equal(s.stopped, true);
});

test('exige environment ativo e reconhece modo inválido', () => {
  for (const absent of [true, false]) {
    const s = sandbox({ runMode: absent ? 'video' : 'desconhecido' });
    if (absent) s.pm.environment.name = '';
    s.run(collection, 'prerequest');
    assert.equal(s.skipped, true);
  }
});

test('POST/PATCH não prossegue sem token ou ID', () => {
  const s = sandbox();
  s.run(find('PATCH altera somente quantidade'), 'prerequest');
  assert.equal(s.skipped, true);
  assert.equal(s.stopped, true);
});

test('HTML do proxy não é aceito como API saudável', () => {
  const s = sandbox({}, { code: 200, invalidJSON: true });
  s.run(find('00.1 — Iniciar ensaio e verificar readiness'), 'test');
  assert.equal(s.stopped, true);
  assert.ok(s.results.some(r => !r.pass && /JSON/.test(r.name)));
});

test('login mal sucedido não preserva token antigo nem captura token da resposta', () => {
  const s = sandbox({ tokenA: 'antigo', emailA: 'a@example.com', senhaA: 'ficticia' }, {
    code: 401,
    headers: { 'Content-Type': 'application/problem+json' },
    body: { status: 401, type: 'about:blank', title: 'Erro', detail: 'Erro', instance: '/api/v1/auth/login' },
  });
  s.pm.request.url = '{{baseUrl}}/api/v1/auth/login';
  const request = find('Login A — capturar token (ocultar corpo no vídeo)');
  s.run(request, 'prerequest');
  s.run(request, 'test');
  assert.equal(s.store.has('tokenA'), false);
  assert.equal(s.stopped, true);
});

test('barcode indisponível falha o caso de sucesso e não cria sugestão', () => {
  const s = sandbox({ tokenA: 'demo', produtoNome: 'antigo', barcodeConsultado: 'antigo' }, {
    code: 503,
    headers: { 'Content-Type': 'application/problem+json' },
    body: { status: 503, type: 'about:blank', title: 'Erro', detail: 'Indisponível', instance: '/api/v1/listas' },
  });
  const request = find('Consultar produto por código de barras — sucesso obrigatório');
  s.run(request, 'prerequest');
  s.run(request, 'test');
  assert.equal(s.store.has('produtoNome'), false);
  assert.equal(s.store.has('barcodeConsultado'), false);
  assert.equal(s.stopped, true);
  assert.ok(s.results.some(r => !r.pass));
});

test('limpeza confere dono/nome/prefixo antes de autorizar DELETE', () => {
  for (const owner of [idA, 'outro-dono']) {
    const s = sandbox({
      runPrefix: 'video-s2-demo', usuarioA: idA, listaId: idList,
      ownedLists: JSON.stringify({ [idList]: 'video-s2-demo — Mercado' }),
    }, { body: { id: idList, donoId: owner, nome: 'video-s2-demo — Mercado' } });
    s.run(find('Conferir lista própria antes de excluir — listaId'), 'test');
    assert.equal(s.store.get('cleanupLista'), owner === idA ? idList : '');
  }
});

test('DELETE de limpeza exige conferência e consome a autorização', () => {
  for (const verified of ['', idList]) {
    const s = sandbox({
      tokenA: 'demo', listaId: idList, cleanupLista: verified,
      ownedLists: JSON.stringify({ [idList]: 'video-s2-demo — Mercado' }),
    });
    s.run(find('Excluir somente lista conferida e seus itens — listaId'), 'prerequest');
    assert.equal(s.skipped, !verified);
    if (verified) assert.equal(s.store.has('cleanupLista'), false);
  }
});

test('limpeza parcial pula lista já removida e permite continuar a segunda', () => {
  const s = sandbox({ ownedLists: '{"segunda":"video-s2-demo — Reserva"}', listaId: idList });
  for (const name of [
    'Conferir lista própria antes de excluir — listaId',
    'Excluir somente lista conferida e seus itens — listaId',
  ]) {
    s.skipped = false;
    s.run(find(name), 'prerequest');
    assert.equal(s.skipped, true);
    assert.equal(s.stopped, false);
  }
});

test('não apaga referências/credenciais enquanto houver lista pendente', () => {
  const s = sandbox({ ownedLists: '{"pendente":"video-s2-demo"}', tokenA: 'preservar' });
  s.run(find('Limpar credenciais locais do environment'), 'prerequest');
  assert.equal(s.skipped, true);
  assert.equal(s.store.get('tokenA'), 'preservar');
});
