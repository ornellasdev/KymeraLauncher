// As animações do site. Sem este arquivo, tudo continua legível e os links funcionam.
const CABRA = 'M90 112 C86 50 136 14 184 34 C214 48 224 80 210 116 C202 86 184 70 164 74 C146 78 138 96 140 118 C156 118 172 128 182 146 C168 154 156 154 146 150 C160 180 168 206 172 232 C176 252 192 250 212 234 L216 262 L206 300 C186 280 174 292 173 316 C172 380 168 430 152 480 C146 440 142 396 130 346 C132 396 118 440 72 480 C88 412 98 330 84 262 C80 248 72 243 62 246 C66 270 62 292 46 316 C46 292 40 272 38 250 C32 248 28 244 27 238 L44 232 Q32 232 22 226 C14 218 16 206 24 196 C38 174 52 152 64 134 C70 124 78 116 90 112 Z M70 164 Q84 156 100 157 Q94 174 77 174 Z'
const CORPO = 'M 352.0 51.6 L 346.8 41.2 Q 367.6 53.8 378.7 72.3 L 375.0 63.4 Q 386.1 74.5 394.2 84.9 Q 417.1 93.0 426.0 99.7 C 431.2 103.4 429.0 107.1 434.2 111.5 L 470.4 142.6 Q 478.6 151.5 468.9 150.7 L 457.1 149.3 Q 463.0 154.4 466.0 159.6 C 467.5 164.1 463.0 176.6 457.8 178.1 C 449.7 181.1 434.2 175.9 426.0 184.8 C 439.3 180.3 454.1 182.6 450.4 191.4 C 445.3 205.5 437.9 210.7 427.5 205.5 C 411.2 197.4 392.0 180.3 369.0 181.1 C344 180 312 198 286 230 C284 194 304 158 340 134 C300 148 262 190 238 262 C262 296 324 366 372 414 C392 430 412 418 419 396 Q400 392 383 414 C396 379 424 358 448 365 C459 368 482 367 484 374 C488 384 472 393 455 399 Q442 404 437 420 C424 470 384 486 346 460 C286 418 228 346 188 270 C196 232 214 200 246 170 C220 178 202 192 188 214 C194 164 232 118 290 104 L307 119 C299 104 291 81 302 78 C311 75 341 97 359 107 C338 78 300 66 246 92 C264 56 310 36 352 51.6 Z M 313.5 91.5 Q 324.6 97.5 338.0 107.1 L 322.4 123.4 Q 316.5 110.0 313.5 91.5 Z M 390.5 109.3 Q 402.3 110.8 416.4 116.0 L 420.1 127.1 Q 414.2 124.1 403.8 122.6 Z M431 376 Q441 368 454 375 Q444 383 431 376 Z'
/** Nesta altura do desenho, de 512 por 512, o corpo deixa de ser leão e vira serpente. */
const DIVISA = 262

const $ = (seletor, raiz = document) => raiz.querySelector(seletor)
const $$ = (seletor, raiz = document) => [...raiz.querySelectorAll(seletor)]
const calmo = matchMedia('(prefers-reduced-motion: reduce)').matches
const comMouse = matchMedia('(hover: hover) and (pointer: fine)').matches
const entre = (min, valor, max) => Math.min(max, Math.max(min, valor))
const numero = (n) => n.toLocaleString('pt-BR')

document.documentElement.classList.add('js')

/** Chama `quadro` a cada quadro, só com o elemento na tela e a aba à frente. */
function animar(elemento, quadro) {
  let pedido = 0
  let visivel = false
  const passo = (agora) => {
    quadro(agora)
    pedido = requestAnimationFrame(passo)
  }
  const conferir = () => {
    cancelAnimationFrame(pedido)
    if (visivel && !document.hidden) pedido = requestAnimationFrame(passo)
  }
  new IntersectionObserver(([e]) => {
    visivel = e.isIntersecting
    conferir()
  }).observe(elemento)
  document.addEventListener('visibilitychange', conferir)
}

/** Onde o mouse está dentro do elemento, de 0 a 1. */
function lugar(evento, elemento) {
  const r = elemento.getBoundingClientRect()
  return [(evento.clientX - r.left) / r.width, (evento.clientY - r.top) / r.height]
}

// Topo
{
  const topo = $('.topo')
  const rolar = () => topo.classList.toggle('rolou', scrollY > 24)
  addEventListener('scroll', rolar, { passive: true })
  rolar()
  const menu = $('.abrir-menu')
  const nav = $('.topo nav')
  const abrir = (aberto) => {
    nav.classList.toggle('aberto', aberto)
    menu.setAttribute('aria-expanded', aberto)
  }
  menu.addEventListener('click', () => abrir(!nav.classList.contains('aberto')))
  nav.addEventListener('click', (e) => e.target.closest('a') && abrir(false))
  addEventListener('keydown', (e) => e.key === 'Escape' && abrir(false))
}

// A luz do mouse, o brilho dos botões e as peças que inclinam
{
  const luz = document.createElement('div')
  luz.className = 'luz'
  document.body.prepend(luz)
  if (comMouse && !calmo) {
    addEventListener('pointermove', (e) => {
      luz.classList.add('acesa')
      luz.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`
      const alvo = e.target.closest?.('.botao, .jogo, .sistema, [data-inclina]')
      if (!alvo) return
      const [x, y] = lugar(e, alvo)
      alvo.style.setProperty('--x', `${x * 100}%`)
      alvo.style.setProperty('--y', `${y * 100}%`)
      if (alvo.matches('.botao')) alvo.style.transform = `translate(${(x - 0.5) * 10}px, ${(y - 0.5) * 8}px)`
      if (alvo.matches('.jogo, [data-inclina]')) {
        alvo.style.setProperty('--rx', `${(0.5 - y) * 22}deg`)
        alvo.style.setProperty('--ry', `${(x - 0.5) * 22}deg`)
      }
    }, { passive: true })
    document.addEventListener('pointerout', (e) => {
      const alvo = e.target.closest?.('.botao, .jogo, [data-inclina]')
      if (!alvo || alvo.contains(e.relatedTarget)) return
      alvo.style.transform = ''
      alvo.style.removeProperty('--rx')
      alvo.style.removeProperty('--ry')
    })
    document.documentElement.addEventListener('pointerleave', () => luz.classList.remove('acesa'))
  }
}

// O que aparece ao rolar
{
  const olho = new IntersectionObserver((itens) => {
    for (const i of itens) {
      if (!i.isIntersecting) continue
      i.target.classList.add('veio')
      olho.unobserve(i.target)
    }
  }, { rootMargin: '0px 0px -8% 0px' })
  $$('.surge').forEach((e) => olho.observe(e))
}

// A Quimera de partículas
{
  const heroi = $('.heroi')
  const tela = heroi && $('canvas', heroi)
  if (tela) {
    const pincel = tela.getContext('2d')
    const rotulos = Object.fromEntries($$('.cabecas a').map((a) => [a.dataset.cabeca, a]))
    // Do verde ao branco. A última cor é a das partículas perto do mouse.
    const CORES = ['#1f7a55', '#2f9c70', '#46b98a', '#62d8a4', '#7bf3bb', '#a5f8d1', '#d2fce8', '#ffffff']
    let pontos = []
    let poeira = []
    let largura = 0
    let altura = 0
    let caixa = { x: 0, y: 0, lado: 0 }
    let foco = null
    const mouse = { x: -9999, y: -9999, vx: 0, vy: 0 }

    const montar = () => {
      const r = heroi.getBoundingClientRect()
      if (!r.width || (Math.abs(r.width - largura) < 1 && Math.abs(r.height - altura) < 90)) return
      const primeira = !largura
      largura = r.width
      altura = r.height
      const escala = Math.min(devicePixelRatio || 1, 2)
      tela.width = largura * escala
      tela.height = altura * escala
      pincel.setTransform(escala, 0, 0, escala, 0, 0)
      const estreito = largura <= 1000
      const lado = estreito ? Math.min(largura * 0.86, innerHeight * 0.43) : Math.min(largura * 0.47, altura * 0.8, 720)
      caixa = estreito
        ? { x: (largura - lado) / 2, y: 84, lado }
        : { x: largura - lado - Math.max(largura * 0.055, 24), y: (altura - lado) / 2 + 30, lado }

      // O desenho pequeno diz onde há Quimera e de qual cabeça é cada ponto.
      const molde = document.createElement('canvas')
      molde.width = molde.height = 512
      const m = molde.getContext('2d', { willReadFrequently: true })
      m.fillStyle = '#f00'
      m.fill(new Path2D(CABRA), 'evenodd')
      m.fillStyle = '#00f'
      m.fill(new Path2D(CORPO), 'evenodd')
      const { data } = m.getImageData(0, 0, 512, 512)
      const passo = entre(3.1, 1850 / lado, 5)
      const novos = []
      for (let y = 0; y < 512; y += passo) {
        for (let x = 0; x < 512; x += passo) {
          const px = x + (Math.random() - 0.5) * passo * 0.7
          const py = y + (Math.random() - 0.5) * passo * 0.7
          const i = (Math.floor(entre(0, py, 511)) * 512 + Math.floor(entre(0, px, 511))) * 4
          if (data[i + 3] < 128) continue
          const cabeca = data[i] > 128 ? 'cabra' : py < DIVISA ? 'leao' : 'serpente'
          // A luz vem do alto, à direita, como na tela de entrada do aplicativo.
          const claro = entre(0, 0.15 + (px / 512) * 0.45 + (1 - py / 512) * 0.5 + (Math.random() - 0.5) * 0.3, 0.999)
          novos.push({
            ax: caixa.x + (px / 512) * lado, ay: caixa.y + (py / 512) * lado,
            x: 0, y: 0, vx: 0, vy: 0, cabeca, cor: Math.floor(claro * 7), fase: Math.random() * 6.28,
            tamanho: (lado / 512) * passo * (0.5 + Math.random() * 0.6)
          })
        }
      }
      novos.forEach((p, i) => {
        const antigo = pontos[i]
        if (antigo) [p.x, p.y] = [antigo.x, antigo.y]
        else if (primeira && !calmo) {
          const a = Math.random() * 6.28
          const d = 300 + Math.random() * 900
          p.x = caixa.x + lado / 2 + Math.cos(a) * d
          p.y = caixa.y + lado / 2 + Math.sin(a) * d
        } else [p.x, p.y] = [p.ax, p.ay]
      })
      pontos = novos
      poeira = Array.from({ length: estreito ? 40 : 110 }, () => ({ x: Math.random() * largura, y: Math.random() * altura, z: 0.3 + Math.random() }))
      const pregar = (nome, x, y) => {
        const a = rotulos[nome]
        if (!a) return
        a.style.left = `${entre(12, caixa.x + x * lado, largura - a.offsetWidth - 12)}px`
        a.style.top = `${caixa.y + y * lado}px`
      }
      pregar('cabra', -0.02, estreito ? -0.03 : 0.04)
      pregar('leao', estreito ? 0.66 : 0.74, estreito ? -0.0 : 0.08)
      pregar('serpente', estreito ? 0.6 : 0.68, 0.93)
      if (calmo) desenhar(0)
    }

    const desenhar = (agora) => {
      pincel.clearRect(0, 0, largura, altura)
      const t = agora / 1000
      const RAIO = entre(70, caixa.lado * 0.2, 130)
      pincel.fillStyle = '#7bf3bb'
      for (const g of poeira) {
        g.y -= 0.12 * g.z
        g.x += Math.sin(t * 0.3 + g.z * 20) * 0.1
        if (g.y < -4) g.y = altura + 4
        pincel.globalAlpha = 0.18 * g.z
        pincel.fillRect(g.x + (mouse.x > 0 ? (largura / 2 - mouse.x) * 0.012 * g.z : 0), g.y, 2 * g.z, 2 * g.z)
      }
      const baldes = CORES.map(() => [])
      const apagados = []
      for (const p of pontos) {
        if (!calmo) {
          const respiro = Math.sin(t * 1.1 + p.ay * 0.012 + p.fase * 0.15) * 2.4
          const vivo = foco === p.cabeca
          const ax = p.ax + Math.cos(t * 0.7 + p.fase) * 0.8 + (vivo ? Math.sin(t * 4 + p.ay * 0.03) * 4 : 0)
          const ay = p.ay + respiro + (vivo ? Math.cos(t * 4 + p.ax * 0.03) * 3 : 0)
          const dx = p.x - mouse.x
          const dy = p.y - mouse.y
          const d2 = dx * dx + dy * dy
          if (d2 < RAIO * RAIO) {
            const d = Math.sqrt(d2) || 1
            const f = (1 - d / RAIO) ** 2
            // Empurra para fora, gira em volta e leva junto o movimento da mão.
            p.vx += (dx / d) * f * 5.5 - (dy / d) * f * 2.6 + mouse.vx * f * 0.07
            p.vy += (dy / d) * f * 5.5 + (dx / d) * f * 2.6 + mouse.vy * f * 0.07
          }
          p.vx = (p.vx + (ax - p.x) * 0.042) * 0.86
          p.vy = (p.vy + (ay - p.y) * 0.042) * 0.86
          p.x += p.vx
          p.y += p.vy
        }
        const pressa = Math.abs(p.vx) + Math.abs(p.vy)
        if (foco && foco !== p.cabeca) apagados.push(p)
        else baldes[foco ? Math.min(7, p.cor + 2) : pressa > 2.2 ? 7 : p.cor].push(p)
      }
      pincel.globalAlpha = 0.28
      pincel.fillStyle = CORES[1]
      for (const p of apagados) pincel.fillRect(p.x, p.y, p.tamanho, p.tamanho)
      pincel.globalAlpha = 1
      baldes.forEach((balde, i) => {
        pincel.fillStyle = CORES[i]
        for (const p of balde) pincel.fillRect(p.x, p.y, p.tamanho, p.tamanho)
      })
      mouse.vx *= 0.8
      mouse.vy *= 0.8
    }

    const focar = (nome) => {
      if (foco === nome) return
      foco = nome
      for (const [n, a] of Object.entries(rotulos)) a.classList.toggle('foco', n === nome)
      if (calmo) desenhar(0)
    }
    for (const [nome, a] of Object.entries(rotulos)) {
      a.addEventListener('pointerenter', () => focar(nome))
      a.addEventListener('pointerleave', () => focar(null))
      a.addEventListener('focus', () => focar(nome))
      a.addEventListener('blur', () => focar(null))
    }
    heroi.addEventListener('pointermove', (e) => {
      const r = tela.getBoundingClientRect()
      const [x, y] = [e.clientX - r.left, e.clientY - r.top]
      if (mouse.x > -999) {
        mouse.vx = entre(-60, x - mouse.x, 60)
        mouse.vy = entre(-60, y - mouse.y, 60)
      }
      mouse.x = x
      mouse.y = y
    }, { passive: true })
    const sair = () => { mouse.x = mouse.y = -9999 }
    heroi.addEventListener('pointerleave', sair)
    heroi.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && sair())
    heroi.addEventListener('pointercancel', sair)
    // Um clique desmancha a Quimera, e ela se refaz.
    tela.addEventListener('click', (e) => {
      if (calmo) return
      const r = tela.getBoundingClientRect()
      for (const p of pontos) {
        const dx = p.x - (e.clientX - r.left)
        const dy = p.y - (e.clientY - r.top)
        const d = Math.hypot(dx, dy) || 1
        const f = 46 * Math.exp(-d / 260) * (0.6 + Math.random() * 0.8)
        p.vx += (dx / d) * f
        p.vy += (dy / d) * f
      }
    })
    new ResizeObserver(montar).observe(heroi)
    montar()
    if (!calmo) animar(heroi, desenhar)

    // As letras do título engrossam perto do mouse.
    const titulo = $('h1', heroi)
    if (comMouse && !calmo) {
      titulo.setAttribute('aria-label', titulo.textContent.replace(/\s+/g, ' ').trim())
      for (const linha of $$('span', titulo)) {
        linha.setAttribute('aria-hidden', true)
        linha.replaceChildren(...[...linha.textContent].map((l) => Object.assign(document.createElement('i'), { textContent: l })))
      }
      const letras = $$('i', titulo)
      let pedido = 0
      heroi.addEventListener('pointermove', (e) => {
        cancelAnimationFrame(pedido)
        pedido = requestAnimationFrame(() => {
          const pesos = letras.map((l) => {
            const r = l.getBoundingClientRect()
            return Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2)
          })
          letras.forEach((l, i) => { l.style.fontWeight = Math.round(750 - 420 * Math.max(0, 1 - pesos[i] / 230)) })
        })
      }, { passive: true })
      heroi.addEventListener('pointerleave', () => letras.forEach((l) => { l.style.fontWeight = '' }))
    }
  }
}

// Três cabeças, um corpo
{
  const mito = $('.mito')
  if (mito) {
    const ligar = (nome) => {
      if (nome) mito.dataset.foco = nome
      else delete mito.dataset.foco
      $$('.tres li').forEach((li) => li.classList.toggle('foco', li.dataset.cabeca === nome))
    }
    $$('[data-cabeca]', mito).forEach((e) => {
      e.addEventListener('pointerenter', () => ligar(e.dataset.cabeca))
      e.addEventListener('pointerleave', (ev) => ev.pointerType === 'mouse' && ligar(null))
      e.addEventListener('focusin', () => ligar(e.dataset.cabeca))
      e.addEventListener('focusout', () => ligar(null))
    })
  }
}

// A biblioteca de exemplo
{
  const janela = $('.janela')
  if (janela) {
    const jogos = $$('.jogo', janela)
    const jogar = $('.destaque .botao', janela)
    let espera
    const escolher = (jogo) => {
      jogos.forEach((j) => j.setAttribute('aria-pressed', j === jogo))
      const arte = $('.arte', janela)
      const nova = arte.cloneNode()
      nova.src = $('img', jogo).getAttribute('src')
      arte.replaceWith(nova)
      $('.destaque h3', janela).textContent = $('b', jogo).textContent
      $('.destaque p', janela).textContent = `${$('small', jogo).textContent}, ${jogo.dataset.horas} h jogadas, ${jogo.dataset.conquistas} conquistas`
      clearTimeout(espera)
      jogar.lastElementChild.textContent = 'Jogar'
    }
    jogos.forEach((j) => j.addEventListener('click', () => escolher(j)))
    jogar.addEventListener('click', () => {
      jogar.lastElementChild.textContent = 'Abrindo…'
      clearTimeout(espera)
      espera = setTimeout(() => { jogar.lastElementChild.textContent = 'Jogar' }, 1800)
    })
    const filtros = $$('.filtros button', janela)
    filtros.forEach((f) => f.addEventListener('click', () => {
      filtros.forEach((o) => o.setAttribute('aria-pressed', o === f))
      const loja = f.dataset.loja
      jogos.forEach((j) => j.classList.toggle('fora', Boolean(loja) && $('small', j).textContent !== loja))
      const primeiro = jogos.find((j) => !j.classList.contains('fora'))
      if (primeiro) escolher(primeiro)
    }))
  }
}

// A sala de voz: quem está perto do mouse fala mais alto
{
  const sala = $('.sala')
  if (sala && !calmo) {
    const pessoas = $$('.pessoa', sala).map((e, i) => ({ e, barras: $$('.ondas i', e), i, volume: 0 }))
    let mouse = null
    sala.addEventListener('pointermove', (e) => { mouse = [e.clientX, e.clientY] }, { passive: true })
    sala.addEventListener('pointerleave', () => { mouse = null })
    animar(sala, (agora) => {
      const t = agora / 1000
      const lugares = mouse && pessoas.map(({ e }) => e.getBoundingClientRect())
      pessoas.forEach((p, n) => {
        let alvo = Math.max(0, Math.sin(t * 0.8 + p.i * 1.9) - 0.35) * 1.4
        if (lugares) {
          const r = lugares[n]
          alvo = Math.max(0, 1.15 - Math.hypot(mouse[0] - r.left - r.width / 2, mouse[1] - r.top - r.height / 2) / 170)
        }
        p.volume += (alvo - p.volume) * 0.14
        p.barras.forEach((b, i) => {
          b.style.transform = `scaleY(${entre(0.18, 0.18 + p.volume * Math.abs(Math.sin(t * (7 + i * 1.7) + i * 2 + p.i)), 1)})`
        })
        p.e.classList.toggle('fala-agora', p.volume > 0.3)
      })
    })
  }
  const ir = $('.recado .botao')
  ir?.addEventListener('click', () => {
    const vou = ir.getAttribute('aria-pressed') !== 'true'
    ir.setAttribute('aria-pressed', vou)
    ir.firstElementChild.textContent = vou ? 'Você vai' : 'Participar'
    $('.recado small').textContent = vou ? 'Hoje, 21h, 4 de 4 vagas' : 'Hoje, 21h, 3 de 4 vagas'
  })
}

// O nível, com as contas e as bordas de app/src/renderer/src/nivel.ts
{
  const jornada = $('.jornada')
  if (jornada) {
    const DEZENAS = [
      ['#7bf3bb', 6], ['#5cc4ff', 6, 0, 1], ['#8294ff', 8], ['#bd8bff', 8, 0, 1], ['#ff86d3', 6, 0.84],
      ['#ff6b70', 6, 0.84, 1], ['#ff9d47', 8, 0.84], ['#ffd75e', 8, 0.84, 1], ['#5cf0ff', 12, 0.88], ['#ff6fc4', 12, 0.88, 1]
    ]
    const ENFEITES = [{}, { ponta: 1 }, { ponta: 2 }, { anel: 1 }, { anel: 1, ponta: 1 }, { anel: 1, ponta: 2 }, { cruzada: 1 }, { cruzada: 1, ponta: 1 }, { cruzada: 1, ponta: 2 }, { cruzada: 1, anel: 1, ponta: 2 }]
    const faixaDe = (nivel) => {
      if (nivel >= 1000) return { cores: ['#fff0b0', '#ff5f8f'], lados: 16, entrada: 0.88, dupla: 1, cruzada: 1, anel: 1, ponta: 2 }
      const centena = Math.floor(nivel / 100)
      const dezena = Math.floor(nivel / 10) % 10
      const [cor, lados, entrada, dupla] = DEZENAS[dezena]
      const outra = centena ? DEZENAS[(dezena + centena) % 10][0] : { 8: '#8f7bff', 9: '#ffb347' }[dezena] ?? cor
      return { cores: [cor, outra], lados, entrada, dupla, ...ENFEITES[centena] }
    }
    const pontosDe = ({ lados, entrada }, raio, cruzada) => {
      const giro = (!entrada && lados === 8 ? Math.PI / 8 : 0) + (cruzada ? Math.PI / lados : 0)
      const total = entrada ? lados * 2 : lados
      return Array.from({ length: total }, (_, i) => {
        const a = (i * 2 * Math.PI) / total - Math.PI / 2 + giro
        const r = entrada && i % 2 ? raio * entrada : raio
        return [r * Math.cos(a), r * Math.sin(a)]
      })
    }
    const escrever = (pontos) => pontos.map((p) => p.map((n) => n.toFixed(2)).join()).join(' ')
    const borda = (f) => {
      const raio = 46
      const pontas = pontosDe(f, raio).filter((_, i) => !f.entrada || i % 2 === 0)
      const losango = ([x, y]) => {
        const d = Math.hypot(x, y)
        const [a, b] = [(x / d) * 3.6, (y / d) * 3.6]
        return escrever([[x + a, y + b], [x - b * 0.65, y + a * 0.65], [x - a, y - b], [x + b * 0.65, y - a * 0.65]])
      }
      return `<linearGradient id="nivel" gradientUnits="userSpaceOnUse" x1="-36" y1="-36" x2="36" y2="36"><stop stop-color="${f.cores[0]}"/><stop offset="1" stop-color="${f.cores[1]}"/></linearGradient>
        <g fill="none" stroke="url(#nivel)" stroke-linejoin="round">
        ${f.anel ? `<circle r="${raio + 2.2}" stroke-width=".8"/>` : ''}
        ${f.cruzada ? `<polygon points="${escrever(pontosDe(f, raio, true))}" stroke-width=".8"/>` : ''}
        <polygon points="${escrever(pontosDe(f, raio))}" stroke-width="1.6"/>
        ${f.dupla ? `<polygon points="${escrever(pontosDe(f, raio - 3.4))}" stroke-width=".8"/>` : ''}</g>
        <g fill="url(#nivel)">${f.ponta ? pontas.map((p) => (f.ponta === 1 ? `<circle cx="${p[0]}" cy="${p[1]}" r="2"/>` : `<polygon points="${losango(p)}"/>`)).join('') : ''}</g>`
    }
    const horas = $('#horas')
    const conquistas = $('#conquistas')
    const desenho = $('.medalha svg')
    let bonus = 0
    let faixaAtual = ''
    const contar = () => {
      let resto = horas.value * 50 + conquistas.value * 100 + bonus
      let nivel = 1
      let meta = 100
      while (resto >= meta) {
        resto -= meta
        meta += 8
        nivel++
      }
      const f = faixaDe(nivel)
      const chave = JSON.stringify(f)
      if (chave !== faixaAtual) {
        faixaAtual = chave
        desenho.innerHTML = borda(f)
        jornada.style.setProperty('--n1', f.cores[0])
      }
      if (!calmo) desenho.style.transform = `rotate(${nivel * 3}deg)`
      $('.medalha strong').textContent = numero(nivel)
      for (const c of [horas, conquistas]) {
        c.style.setProperty('--p', `${(c.value / c.max) * 100}%`)
        $('output', c.parentElement).textContent = numero(Number(c.value))
      }
      $('.faltam').textContent = `Faltam ${numero(meta - resto)} XP para o nível ${numero(nivel + 1)}.`
    }
    horas.addEventListener('input', contar)
    conquistas.addEventListener('input', contar)
    const som = new Audio('sons/platina.mp3')
    som.volume = 0.5
    $('[data-platinar]').addEventListener('click', () => {
      // 32 conquistas valem 3.200 XP, e a platina repete esse valor.
      bonus += 6400
      contar()
      som.currentTime = 0
      som.play().catch(() => {})
      if (calmo) return
      const medalha = $('.medalha')
      const cores = JSON.parse(faixaAtual).cores.concat('#fff')
      for (let i = 0; i < 46; i++) {
        const f = document.createElement('i')
        f.className = 'faisca'
        f.style.background = cores[i % 3]
        medalha.append(f)
        const a = Math.random() * 6.28
        const d = 140 + Math.random() * 260
        f.animate(
          [{ transform: 'scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) rotate(${Math.random() * 720}deg) scale(.2)`, opacity: 0 }],
          { duration: 900 + Math.random() * 900, easing: 'cubic-bezier(.1, .8, .3, 1)' }
        ).finished.then(() => f.remove(), () => f.remove())
      }
    })
    contar()
  }
}

// O overlay sobre o jogo
{
  const noite = $('.noite')
  if (noite) {
    const painel = $('.painel', noite)
    const chamar = $('.chamar-overlay', noite)
    const aviso = $('.aviso-conquista', noite)
    const som = new Audio('sons/conquista.mp3')
    som.volume = 0.4
    let espera
    const mudar = (aberto) => {
      painel.classList.toggle('aberto', aberto)
      painel.inert = !aberto
      clearTimeout(espera)
      if (aberto) {
        aviso.classList.remove('veio')
        $('.fechar-overlay').focus({ preventScroll: true })
        return
      }
      chamar.focus({ preventScroll: true })
      espera = setTimeout(() => {
        aviso.classList.add('veio')
        som.play().catch(() => {})
        espera = setTimeout(() => aviso.classList.remove('veio'), 5200)
      }, 500)
    }
    painel.inert = true
    chamar.addEventListener('click', () => mudar(true))
    $('.fechar-overlay').addEventListener('click', () => mudar(false))
    addEventListener('keydown', (e) => {
      const aberto = painel.classList.contains('aberto')
      if (e.key === 'Escape' && aberto) mudar(false)
      // Em alguns navegadores este atalho é deles, e o botão faz o mesmo.
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyO') {
        const r = noite.getBoundingClientRect()
        if (r.top > innerHeight * 0.6 || r.bottom < innerHeight * 0.4) return
        e.preventDefault()
        mudar(!aberto)
      }
    })
    if (comMouse && !calmo) {
      const planos = $$('.plano', noite)
      noite.addEventListener('pointermove', (e) => {
        const [x, y] = lugar(e, noite)
        planos.forEach((p) => { p.style.transform = `translate(${(0.5 - x) * p.dataset.z}px, ${(0.5 - y) * p.dataset.z * 0.5}px)` })
      }, { passive: true })
    }
  }
}

// Kymera Guard: o número do computador precisa ser o do celular
{
  const celular = $('.celular')
  if (celular) {
    const sortear = () => 10 + Math.floor(Math.random() * 90)
    const [pedir, responder] = $$('[data-passo]', celular)
    const certo = $('.pedido strong')
    const mostrar = (respondido) => {
      for (const e of [pedir, $('.numeros', celular), $('.recusa', celular)]) e.hidden = respondido
      for (const e of [responder, $('[data-de-novo]', celular)]) e.hidden = !respondido
    }
    const comecar = () => {
      const opcoes = new Set()
      while (opcoes.size < 3) opcoes.add(sortear())
      const lista = [...opcoes]
      certo.textContent = lista[Math.floor(Math.random() * 3)]
      $$('.numeros button', celular).forEach((b, i) => { b.textContent = lista[i] })
      mostrar(false)
    }
    const terminar = (entrou) => {
      mostrar(true)
      $('h3', responder).textContent = entrou ? 'Login aprovado' : 'Login recusado'
      $('p', responder).textContent = entrou ? 'O computador acabou de entrar na sua conta.' : 'Ninguém entrou. Sem o número certo, a porta não abre.'
      $('[data-de-novo]', celular).focus({ preventScroll: true })
    }
    $$('.numeros button', celular).forEach((b) => b.addEventListener('click', () => terminar(b.textContent === certo.textContent)))
    $('.recusa', celular).addEventListener('click', () => terminar(false))
    $('[data-de-novo]', celular).addEventListener('click', comecar)
    comecar()
  }
}

// Recursos: filtro por aparelho e a marca de onde a leitura está
{
  const botoes = $$('.aparelhos button')
  botoes.forEach((b) => b.addEventListener('click', () => {
    botoes.forEach((o) => o.setAttribute('aria-pressed', o === b))
    $$('.grupo li').forEach((li) => { li.hidden = Boolean(b.dataset.em) && !li.dataset.em.includes(b.dataset.em) })
  }))
  const links = $$('.indice a')
  if (links.length) {
    const olho = new IntersectionObserver((itens) => {
      for (const i of itens) if (i.isIntersecting) links.forEach((a) => a.classList.toggle('aqui', a.hash === `#${i.target.id}`))
    }, { rootMargin: '-30% 0px -60% 0px' })
    $$('.grupo').forEach((g) => olho.observe(g))
  }
}

// Baixar: o sistema de quem visita vem primeiro
{
  const agente = navigator.userAgent
  const sistema = /android/i.test(agente) ? 'android' : /iphone|ipad|mac os/i.test(agente) ? null : /windows/i.test(agente) ? 'windows' : /linux/i.test(agente) ? 'linux' : null
  const nomes = { android: 'Android', windows: 'Windows', linux: 'Linux' }
  const cartao = sistema && $(`.sistema[data-sistema=${sistema}]`)
  if (cartao) {
    cartao.classList.add('seu')
    $('.seu-aparelho', cartao).hidden = false
  }
  if (sistema) {
    $$('[data-baixar]').forEach((a) => {
      a.lastElementChild.textContent = `Baixar para ${nomes[sistema]}`
    })
  }
  const versao = $('[data-versao]')
  if (versao) {
    fetch('/baixar/versao').then((r) => (r.ok ? r.json() : null)).then((r) => {
      if (/^\d+\.\d+\.\d+$/.test(r?.versao)) versao.textContent = `Versão ${r.versao}, em Alpha.`
    }).catch(() => {})
  }
}

// Dúvidas: busca sem contar acentos
{
  const campo = $('.busca')
  if (campo) {
    const limpo = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    campo.addEventListener('input', () => {
      const palavras = limpo(campo.value).split(/\s+/).filter(Boolean)
      let achou = false
      for (const grupo of $$('.duvidas section')) {
        let tem = false
        for (const d of $$('details', grupo)) {
          const texto = limpo(d.textContent)
          d.hidden = !palavras.every((p) => texto.includes(p))
          tem ||= !d.hidden
        }
        grupo.hidden = !tem
        achou ||= tem
      }
      $('.nada').hidden = achou
    })
  }
}

// O recorte da Quimera acompanha o mouse
{
  const recorte = $('[data-recorte]')
  if (recorte && comMouse && !calmo) {
    recorte.addEventListener('pointermove', (e) => {
      const [x, y] = lugar(e, recorte)
      recorte.firstElementChild.style.transform = `translate(${(0.5 - x) * 90}px, ${(0.5 - y) * 50}px) scale(1.03)`
    }, { passive: true })
    recorte.addEventListener('pointerleave', () => { recorte.firstElementChild.style.transform = '' })
  }
}
