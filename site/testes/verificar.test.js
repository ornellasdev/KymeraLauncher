import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const ler = (arquivo) => readFileSync(new URL(`../publico/${arquivo}`, import.meta.url), 'utf8')

/** Roda a página com um Turnstile de mentira, ou sem ele, e devolve o que ela fez. */
function abrir(search, { comTurnstile = true, origem = 'kymera-app://app', recusada } = {}) {
  const feito = { recados: [], destino: null, opcoes: null, classes: [], situacao: '', textos: {} }
  const situacao = {
    set textContent(texto) {
      feito.situacao = texto
    },
    append: ({ textContent }) => (feito.situacao += textContent)
  }
  const mundo = {
    URLSearchParams,
    location: { search, href: `https://kymera.ornsoft.com.br/verificar${search}`, replace: (d) => (feito.destino = d) },
    document: {
      documentElement: {},
      querySelector: (qual) => (feito.textos[qual] = {}),
      body: { classList: { add: (c) => feito.classes.push(c) } },
      getElementById: () => situacao,
      createElement: () => ({})
    },
    // Como o navegador, só entrega o recado feito para a origem de quem mostra a página.
    parent: { postMessage: (recado, alvo) => {
      if (alvo === recusada) throw new SyntaxError('Invalid target origin')
      if (alvo === '*' || alvo === origem) feito.recados.push(recado.token)
    } }
  }
  if (comTurnstile) mundo.turnstile = { render: (_, opcoes) => (feito.opcoes = opcoes) }
  mundo.window = mundo
  runInNewContext(ler('verificar.js'), mundo)
  return feito
}

test('no navegador, volta ao login com o mesmo pedido e o token', () => {
  const pagina = abrir('?porta=50000&desafio=abc&provedor=google')
  assert.equal(pagina.opcoes.action, 'entrar')
  pagina.opcoes.callback('t+1')
  assert.equal(pagina.destino, '/api/entrar?porta=50000&desafio=abc&provedor=google&humano=t%2B1')
  assert.deepEqual(pagina.recados, [])
})

test('dentro do aplicativo, entrega o token e avisa quando ele vence', () => {
  const pagina = abrir('?em=app')
  assert.equal(pagina.opcoes.action, 'email')
  pagina.opcoes.callback('t1')
  pagina.opcoes['expired-callback']()
  assert.deepEqual(pagina.recados, [null, 't1', null])
  assert.deepEqual(pagina.classes, ['no-app'])
  assert.equal(pagina.destino, null)
})

test('só o aplicativo do computador e o do celular recebem o token', () => {
  for (const [origem, recebe] of [['kymera-app://app', true], ['file://', true], ['https://localhost', true], ['https://exemplo.com', false], ['http://localhost', false]]) {
    const pagina = abrir('?em=app', { origem })
    pagina.opcoes.callback('t1')
    assert.deepEqual(pagina.recados, recebe ? [null, 't1'] : [], origem)
  }
})

test('o celular recebe o token mesmo sem conhecer o endereço do aplicativo do computador', () => {
  const pagina = abrir('?em=app', { origem: 'https://localhost', recusada: 'kymera-app://app' })
  pagina.opcoes.callback('t1')
  assert.deepEqual(pagina.recados, [null, 't1'])
})

test('avisa quando o Turnstile não carrega ou falha', () => {
  assert.match(abrir('?em=app', { comTurnstile: false }).situacao, /não carregou.*Tentar de novo/)
  const pagina = abrir('?porta=50000&desafio=abc')
  assert.equal(pagina.opcoes['error-callback'](), true)
  assert.match(pagina.situacao, /não carregou/)
})

test('fora do login, só manda abrir o aplicativo', () => {
  const pagina = abrir('')
  assert.equal(pagina.opcoes, null)
  assert.match(pagina.situacao, /pelo aplicativo Kymera/)
})

test('esta página troca as regras de segurança do site', () => {
  const [geral, daPagina] = ler('_headers').split('\n/verificar\n')
  assert.match(geral, /frame-ancestors 'none'/)
  // Uma regra só para `/` seria somada a esta, e bloquearia o script e a fonte da página inicial.
  assert.match(geral, /script-src 'self'; .*media-src 'self'; font-src 'self'/)
  assert.equal(geral.match(/Content-Security-Policy/g).length, 1)
  assert.match(daPagina, /! Content-Security-Policy\n/)
  assert.match(daPagina, /frame-ancestors kymera-app: https:\/\/localhost file:\n/)
  assert.match(geral, /Strict-Transport-Security: max-age=31536000/)
  assert.match(geral, /Permissions-Policy: camera=\(\), microphone=\(\)/)
})

test('fala inglês quando o aplicativo está em inglês', () => {
  const pagina = abrir('?porta=50000&desafio=abc&idioma=en')
  assert.equal(pagina.opcoes.language, 'en')
  assert.equal(pagina.textos.h1.textContent, 'Confirm that you are human')
  pagina.opcoes['error-callback']()
  assert.match(pagina.situacao, /did not load/)
  assert.equal(abrir('?porta=50000&desafio=abc').opcoes.language, 'pt-br')
})
