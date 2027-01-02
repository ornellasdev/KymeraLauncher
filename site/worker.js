/** Endereço da função `kymera` no Supabase, sem barra no fim. */
const SERVIDOR = 'https://olozgyqhgdthybrihfnj.supabase.co/functions/v1/kymera'
const API = '/api/'

/** A IA que organiza os relatos de bugs. Trocar o modelo é só aqui. Cada relato gasta de 6 a 80 dos 10.000 neurônios grátis de um dia. */
const IA = '/ia'
const MODELO = '@cf/google/gemma-4-26b-a4b-it'
/** Cabem todos os problemas abertos que o servidor manda, com folga. */
const LETRAS_NA_IA = 200_000
const VALIDADE_MS = 5 * 60_000
const CHAVE_NOVA_MS = 60_000

/** O código de um convite de servidor, com ou sem o traço. */
const CONVITE = /^\/convite\/([A-Z0-9]{4})-?([A-Z0-9]{4})\/?$/i
/** O código de uma partida marcada. */
const PARTIDA = /^\/partida\/([A-Z0-9]{8})\/?$/i
const DOWNLOADS = 'https://github.com/ornellasdev/KymeraLauncher/releases/latest'
/** Quantos pedidos cada um aceita por minuto está em `wrangler.jsonc`. */
const LIMITES = [
  { rota: /^\/api\/(entrar|sessao|sessao\/etapa|sessao\/etapa\/codigo|email|email\/conferir)$/, binding: 'AUTENTICACAO' },
  { rota: /^\/api\/eu\/jogos$/, binding: 'BIBLIOTECA' },
  // O aplicativo faz um pedido por jogo ao montar a coleção, então o limite só segura uma enxurrada.
  { rota: /^\/api\/eu\/conquistas(\/|$)/, binding: 'CONQUISTAS' },
  { rota: /^\/api\/eu\/imagens(\/|$)/, binding: 'IMAGENS' }
]
/** Os mesmos de `publico/_headers`, que não vale para o que sai daqui. */
const CABECALHOS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
}

/** Leva ao aplicativo quem abriu um link. Só ele mostra o que há nele, depois do login. */
const pagina = ({ titulo, resumo, endereco, codigo, ajuda }) => `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${titulo} · Kymera Launcher</title>
    <meta name="description" content="${resumo}">
    <meta name="theme-color" content="#0c0e13">
    <link rel="icon" href="/icone.svg" type="image/svg+xml">
    <link rel="stylesheet" href="/estilo.css">
  </head>
  <body>
    <main>
      <img class="logo" src="/logo.svg" width="1482" height="512" alt="Kymera Launcher">
      <h1>${titulo}</h1>
      <p class="resumo">${resumo}</p>
      <p><a class="botao" href="kymera://${endereco}">Abrir no Kymera</a></p>
${codigo ? `      <p class="codigo">Código do convite <strong>${codigo}</strong></p>\n` : ''}      <p class="detalhe">Ainda não tem o Kymera? <a href="${DOWNLOADS}">Baixe para Windows, Linux ou Android</a>, entre na sua conta e abra este link de novo. ${ajuda}</p>
    </main>
    <footer>O Kymera está em Alpha: ainda em construção, com partes que podem falhar ou mudar.</footer>
  </body>
</html>
`

const paginaDoConvite = (inicio, fim) =>
  pagina({
    titulo: 'Convite para um servidor',
    resumo: 'Abra no Kymera para ver qual é o servidor e entrar.',
    endereco: `convite/${inicio}${fim}`,
    codigo: `${inicio}-${fim}`,
    ajuda: 'Se o botão não funcionar, use o código em Adicionar servidor.'
  })

const CABECALHOS_TEXTO = { ...CABECALHOS, 'Content-Type': 'text/plain; charset=utf-8' }
const CABECALHOS_JSON = { ...CABECALHOS, 'Content-Type': 'application/json; charset=utf-8' }

const paginaDaPartida = (codigo) =>
  pagina({
    titulo: 'Convite para uma partida',
    resumo: 'Abra no Kymera para ver o jogo, a hora e quem vai.',
    endereco: `partida/${codigo}`,
    ajuda: 'Só quem foi convidado, ou está no servidor da partida, consegue ver.'
  })

const responderPagina = (pedido, corpo) => {
  if (pedido.method !== 'GET' && pedido.method !== 'HEAD') {
    return new Response('Método não permitido.', { status: 405, headers: { ...CABECALHOS_TEXTO, Allow: 'GET, HEAD' } })
  }
  return new Response(pedido.method === 'HEAD' ? null : corpo, { headers: CABECALHOS })
}

/** A chave pública de quem assina os pedidos à IA. Ela só muda quando o Supabase troca a chave secreta do projeto. */
let guardada = { chave: null, desde: 0 }
async function chaveDaIA() {
  if (!guardada.chave || Date.now() - guardada.desde > CHAVE_NOVA_MS) {
    const resposta = await fetch(`${SERVIDOR}/chave-da-ia`)
    if (!resposta.ok) throw new Error(`O servidor não deu a chave da IA: ${resposta.status}`)
    const { chave: x } = await resposta.json()
    guardada = { chave: await crypto.subtle.importKey('jwk', { kty: 'OKP', crv: 'Ed25519', x }, 'Ed25519', false, ['verify']), desde: Date.now() }
  }
  return guardada.chave
}

async function assinado(pedido, corpo) {
  const hora = pedido.headers.get('Kymera-Hora') ?? ''
  const assinatura = pedido.headers.get('Kymera-Assinatura') ?? ''
  if (!/^[\w-]{86}$/.test(assinatura) || !(Math.abs(Date.now() - Number(hora)) < VALIDADE_MS)) return false
  const bytes = Uint8Array.from(atob(assinatura.replaceAll('-', '+').replaceAll('_', '/')), (letra) => letra.charCodeAt(0))
  return crypto.subtle.verify('Ed25519', await chaveDaIA(), bytes, new TextEncoder().encode(`${hora}.${corpo}`))
}

/** Só o servidor do Kymera usa a IA. O texto dos relatos passa por aqui e não fica guardado. */
async function responderIA(pedido, env) {
  const recusar = (status, erro) => Response.json({ erro }, { status, headers: CABECALHOS_JSON })
  if (pedido.method !== 'POST') return recusar(405, 'Método não permitido.')
  if (Number(pedido.headers.get('Content-Length')) > LETRAS_NA_IA * 2) return recusar(413, 'Pedido grande demais.')
  try {
    const corpo = await pedido.text()
    if (corpo.length > LETRAS_NA_IA) return recusar(413, 'Pedido grande demais.')
    if (!(await assinado(pedido, corpo))) return recusar(403, 'Este endereço é só do servidor do Kymera.')
    return Response.json(await env.AI.run(MODELO, JSON.parse(corpo)), { headers: CABECALHOS_JSON })
  } catch (erro) {
    console.error(JSON.stringify({ mensagem: 'A IA não respondeu', erro: String(erro) }))
    // 5004 e 5006 são de um pedido que a IA não aceita. O resto passa: cota do dia, falta de espaço ou o servidor fora.
    return recusar(/\b500[46]\b/.test(String(erro)) ? 400 : 503, 'A IA não respondeu.')
  }
}

export default {
  /** Repassa /api/* ao servidor e mostra os convites de servidores e partidas. As outras páginas saem de `publico/` sem passar por aqui. */
  async fetch(pedido, env = {}) {
    const { pathname, search } = new URL(pedido.url)
    const convite = CONVITE.exec(pathname)
    if (convite) {
      const [, inicio, fim] = convite
      return responderPagina(pedido, paginaDoConvite(inicio.toUpperCase(), fim.toUpperCase()))
    }
    const partida = PARTIDA.exec(pathname)
    if (partida) return responderPagina(pedido, paginaDaPartida(partida[1].toUpperCase()))
    if (pathname === IA) return responderIA(pedido, env)
    if (!pathname.startsWith(API)) return new Response('Página não encontrada.', { status: 404, headers: CABECALHOS_TEXTO })

    const caminho = pathname.slice(API.length)
    let decodificado
    try {
      decodificado = decodeURIComponent(caminho)
    } catch {
      return new Response('Pedido inválido.', { status: 400, headers: CABECALHOS_TEXTO })
    }
    if (/(?:^|\/)\.\.(?:\/|$)|\\/.test(decodificado) || /%2f|%5c/i.test(caminho)) {
      return new Response('Pedido inválido.', { status: 400, headers: CABECALHOS_TEXTO })
    }

    const limite = LIMITES.find((l) => l.rota.test(pathname))
    const rateLimiter = limite && env[limite.binding]
    if (rateLimiter) {
      const { success } = await rateLimiter.limit({
        key: `${limite.binding}:${pedido.headers.get('CF-Connecting-IP') ?? 'local'}`
      })
      if (!success) {
        const ingles = pedido.headers.get('Kymera-Idioma') === 'en'
        const erro = ingles
          ? 'Too many requests in a short time. Wait a minute and try again.'
          : 'Muitos pedidos em pouco tempo. Espere um minuto e tente de novo.'
        // Esta abre no navegador, e não no aplicativo.
        if (pathname === '/api/entrar') return new Response(erro, { status: 429, headers: { ...CABECALHOS_TEXTO, 'Retry-After': '60' } })
        return Response.json({ erro }, { status: 429, headers: { ...CABECALHOS_JSON, 'Retry-After': '60' } })
      }
    }

    const repasse = new Request(`${SERVIDOR}/${caminho}${search}`, pedido)
    // O navegador pode mandar cookies de outros sites em ornsoft.com.br, que não interessam ao Supabase.
    repasse.headers.delete('Cookie')

    try {
      // O redirecionamento do login é para o navegador, não para este Worker.
      const resposta = await fetch(new Request(repasse, { redirect: 'manual' }))
      const saida = new Response(resposta.body, resposta)
      saida.headers.delete('Set-Cookie')
      saida.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
      saida.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
      return saida
    } catch (erro) {
      console.error(JSON.stringify({ mensagem: 'O Supabase não respondeu', erro: String(erro) }))
      return Response.json(
        { erro: 'O servidor não respondeu. Tente de novo em alguns minutos.' },
        { status: 502, headers: CABECALHOS_JSON }
      )
    }
  }
}
