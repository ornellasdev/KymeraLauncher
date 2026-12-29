/**
 * Imita o perfil completo de um amigo, com textos longos, e o que a própria pessoa esconde. Os outros amigos ainda
 * não enviaram nada.
 */
export function criarPerfis(amigo) {
  const cheio = {
    fundo: null,
    resumo: {
      nivel: { numero: 34, feito: 120, meta: 364 },
      horas: 1234,
      jogos: 321,
      conquistas: { feitas: 2345, platinas: 12 },
      jogados: [
        { nome: 'Farol', appId: '100', segundos: 1_440_000 },
        { nome: 'Crônicas do Vale Esquecido: Edição Definitiva de Aniversário', appId: null, segundos: 540_000 },
        { nome: 'Neblina', appId: '700', segundos: 360_000 },
        { nome: 'Orvalho', appId: '701', segundos: 36_000 },
        { nome: 'Pedra', appId: '702', segundos: 3600 },
        { nome: 'Quilha', appId: '703', segundos: 1500 }
      ],
      vitrine: [
        { nome: 'Terminar o jogo sem perder nenhuma vida e sem salvar', jogo: 'Farol', icone: '100/icone.jpg', raridade: 0.3 },
        { nome: 'Última volta', jogo: 'Sonic', icone: 'Badge/123.png', raridade: 2.1 },
        { nome: 'Primeira noite', jogo: 'Neblina', icone: null, raridade: null }
      ]
    }
  }
  let escondidas = []
  // O backlog da própria pessoa muda com o uso, e o do amigo é fixo.
  const linha = (id, jogo, appId, situacao, dia, texto = '', spoiler = false) => ({ id, jogo, appId, situacao, dia, texto, spoiler })
  const meu = []
  const doAmigo = [
    linha(3, 'Farol', '100', 'platinei', '2026-12-20', 'Todas as conquistas! A última foi a mais difícil.'),
    linha(2, 'Farol', '100', 'zerei', '2026-12-11', 'O faroleiro era o irmão dela.', true),
    linha(1, 'Crônicas do Vale Esquecido: Edição Definitiva de Aniversário', null, 'quero', '2026-12-02')
  ]
  const verBacklog = (registros, situacao) => {
    const vistos = new Set()
    const atuais = registros.filter((r) => !vistos.has(r.jogo) && vistos.add(r.jogo))
    const quantos = {}
    for (const r of atuais) quantos[r.situacao] = (quantos[r.situacao] ?? 0) + 1
    return { total: registros.length, quantos, registros: situacao ? atuais.filter((r) => r.situacao === situacao) : registros }
  }
  const responder = (metodo, caminho, corpo, busca) => {
    if (/^\/backlog(\/|$)/.test(caminho)) {
      const id = Number(caminho.split('/')[2])
      const i = meu.findIndex((r) => r.id === id)
      if (metodo === 'GET') return verBacklog(meu, busca?.get('situacao'))
      if (metodo === 'POST') meu.push({ ...corpo, id: Math.max(0, ...meu.map((r) => r.id)) + 1 })
      else if (metodo === 'PUT') meu[i] = { ...corpo, id }
      else meu.splice(i, 1)
      meu.sort((a, b) => b.dia.localeCompare(a.dia) || b.id - a.id)
      return { ok: true }
    }
    const doBacklog = /^\/amigos\/([^/]+)\/backlog$/.exec(caminho)?.[1]
    if (doBacklog) return verBacklog(doBacklog === amigo ? doAmigo : [], busca?.get('situacao'))
    if (caminho === '/resumo') {
      if (metodo === 'GET') return { escondidas }
      responder.enviados.push(corpo)
      return { ok: true }
    }
    if (caminho === '/resumo/escondidas') {
      escondidas = corpo.escondidas
      return { ok: true }
    }
    const deFora = /^\/pessoas\/([^/]+)\/redes$/.exec(caminho)?.[1]
    if (deFora) return { redes: responder.redesPublicas[deFora] ?? {} }
    const pedido = /^\/amigos\/([^/]+)\/perfil$/.exec(caminho)?.[1]
    if (!pedido) return null
    return pedido === amigo ? responder.doAmigo : { fundo: null, resumo: null }
  }
  /** O que o servidor entrega do amigo. O teste troca para esconder partes. */
  return Object.assign(responder, { enviados: [], backlog: meu, cheio, doAmigo: cheio, redesPublicas: {} })
}
