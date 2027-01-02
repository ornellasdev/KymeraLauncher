const TODAS = 2 ** 23 - 1
/** Ver, convidar, mudar o apelido, enviar, anexar, reagir, ler o que passou, entrar na voz, criar eventos, chamar todo mundo e fazer enquetes. */
const DE_TODOS = [1, 6, 7, 12, 13, 14, 17, 19, 20, 21, 22].reduce((soma, bit) => soma + 2 ** bit, 0)
const VER_CANAIS = 2
const pessoa = (id, nome, papel, cargos = []) => ({ id, nome, conta: nome, apelido: null, avatar: null, papel, cargos, entrouEm: '2026-01-01T00:00:00.000Z', castigoAte: null })

/** A Ana põe ou tira uma reação de uma mensagem. */
export function reagir(mensagem, { emoji, por }) {
  const outras = (mensagem.reacoes ?? []).filter((r) => r.emoji !== emoji)
  const { quantas = 0, minha = false, nomes = [] } = mensagem.reacoes?.find((r) => r.emoji === emoji) ?? {}
  const nova = {
    emoji,
    quantas: quantas + Number(por) - Number(minha),
    minha: por,
    nomes: [...nomes.filter((n) => n !== 'Ana'), ...(por ? ['Ana'] : [])]
  }
  mensagem.reacoes = nova.quantas > 0 ? [...outras, nova] : outras
}

/** O que uma resposta mostra da mensagem respondida. */
export function resumir(mensagens, id) {
  const original = mensagens.find((m) => m.id === id)
  if (!original) return { id }
  const { minha, texto, autor, gif, imagens } = original
  return { id, minha, texto: texto.slice(0, 200), ...(autor && { autor }), ...((gif || imagens) && { anexo: gif ? 'gif' : 'imagem' }) }
}

/** Imita os servidores com canais. A Ana é dona do que cria e membro da Taverna, que entra por convite. */
export function criarServidores(ana, anexos, bloqueou = () => false) {
  /** O aparelho do Caio. Sem ele, as chamadas ficam desligadas. */
  let estudio = null
  let avisar
  /** Quem está nas chamadas. Na sala da Taverna, o Caio está com a câmera, e ele e a Duda transmitem a tela. */
  const naVoz = (id, nome, mais) => ({ id, nome, avatar: null, mudo: false, surdo: false, tela: false, camera: false, entrou: 1, ...mais })
  const sala = [naVoz('caio', 'Caio', { tela: true, camera: true }), naVoz('duda', 'Duda', { verificacao: 'personalidade', tela: true, mudo: true, entrou: 2 })]
  let quando = 1
  let minha = null
  const servidores = []
  let proximo = 1
  const novoCanal = (nome, mensagens = []) => ({ id: proximo++, tipo: 'texto', nome, mensagens, lida: 0, topico: '', lento: 0, regras: [] })
  const deTodos = (permissoes = DE_TODOS) => ({ id: 900 + proximo++ * 100, nome: 'todos', cor: null, permissoes, separado: false, todos: true, mencionavel: false })
  /** As imagens enviadas, pelo id do endereço. */
  const imagens = new Map()
  const registrar = (servidor, acao, mais = {}) => servidor.registro.unshift({ id: proximo++, acao, em: new Date().toISOString(), motivo: '', quem: { id: ana, nome: 'Ana', avatar: null }, pessoa: null, dados: {}, ...mais })
  const mensagem = (autor, texto) => ({
    id: proximo++,
    minha: autor.id === ana,
    texto,
    em: '2026-02-01T12:00:00.000Z',
    autor: { id: autor.id, nome: autor.nome, avatar: null, verificacao: autor.verificacao ?? null },
    reacoes: [],
    fixada: false
  })
  const eu = pessoa(ana, 'Ana', 'dono')
  const bia = { ...pessoa('bia', 'Bia', 'dono'), verificacao: 'criador' }
  const caio = pessoa('caio', 'Caio', 'membro')
  const duda = { ...pessoa('duda', 'Duda', 'membro', [901, 902]), verificacao: 'personalidade' }
  /** O que cada um faz agora. O Davi não está. */
  const AGORA = {
    [ana]: { estado: 'online', jogo: null },
    bia: { estado: 'online', jogo: { nome: 'Farol', appId: '100' } },
    caio: { estado: 'ausente', jogo: null },
    duda: { estado: 'online', jogo: { nome: 'Pedra', appId: '702' } },
    davi: { estado: 'offline', jogo: null }
  }
  const entrar = () => {
    const mensagens = [
      { ...mensagem(bia, 'Bem-vinda!'), fixada: true },
      mensagem(bia, 'Hoje tem farol às 21h.'),
      { ...mensagem(caio, `Vou levar a lanterna. <@${ana}>, chame os <@&901>!`), mencionado: true, responde: proximo - 2, reacoes: [{ emoji: '🔥', quantas: 2, minha: false, nomes: ['Bia', 'Duda'] }] }
    ]
    servidores.push({
      id: 'taverna',
      nome: 'Taverna do Farol',
      selo: 'comunidade',
      simbolo: 'gato',
      cor: 'roxo',
      convite: 'TAVE2345',
      links: [],
      cargos: [
        { id: 901, nome: 'Faroleiros', cor: '#e67e22', permissoes: DE_TODOS, separado: true, todos: false, mencionavel: true },
        { id: 902, nome: 'Veteranos', cor: '#3498db', permissoes: DE_TODOS, separado: false, todos: false, mencionavel: false },
        // Como em um servidor de antes dos cargos, em que os membros não convidam.
        deTodos(DE_TODOS - 2 ** 6 - 2 ** 21)
      ],
      registro: [],
      banidos: [],
      membros: [bia, { ...eu, papel: 'membro' }, caio, duda, pessoa('davi', 'Davi', 'membro')],
      canais: [
        { ...novoCanal('geral', mensagens), topico: 'Combinados da semana e avisos do farol' },
        novoCanal('dicas'),
        { ...novoCanal('Sala da galera', [mensagem(caio, 'Abri a transmissão!')]), tipo: 'voz', lida: proximo }
      ]
    })
    return { id: 'taverna' }
  }
  const citados = ({ membros, cargos }) => ({
    pessoas: Object.fromEntries(membros.map((m) => [m.id, m.apelido ?? m.nome])),
    cargos: Object.fromEntries(cargos.map((c) => [c.id, { nome: c.nome, cor: c.cor }]))
  })
  const posicoes = ({ cargos }) => cargos.map((c, i) => ({ ...c, posicao: cargos.length - 1 - i }))
  const podeNo = (servidor) => (servidor.membros.find((m) => m.id === ana).papel === 'dono' ? TODAS : servidor.cargos.at(-1).permissoes)
  const naLista = (servidor) => (({ id, nome, selo = null, simbolo, cor, icone = null, banner = null, membros, canais }) => ({
    id,
    nome,
    selo,
    simbolo,
    cor,
    icone,
    banner,
    papel: membros.find((m) => m.id === ana).papel,
    permissoes: podeNo(servidor),
    altura: membros.find((m) => m.id === ana).papel === 'dono' ? 2 ** 31 - 1 : 0,
    castigoAte: null,
    semTodos: servidor.semTodos === true,
    semCargos: servidor.semCargos === true,
    canais: canais.map(({ mensagens, lida, regras, ...canal }) => ({
      ...canal,
      permissoes: podeNo(servidor),
      privado: regras.some((r) => r.cargo === servidor.cargos.at(-1).id && r.nega & VER_CANAIS),
      ...(canal.tipo === 'voz' && { pessoas: sala, quando }),
      novas: mensagens.filter((m) => !m.minha && m.id > lida).length,
      mencoes: mensagens.filter((m) => m.mencionado && m.id > lida).length,
      ultima: mensagens.at(-1)?.id ?? 0
    }))
  }))(servidor)

  const naSala = () => ({ pessoas: minha ? [...(minha.amigo ? [naVoz('bia', 'Bia', { tela: true })] : sala), minha.pessoa] : sala, quando: ++quando })
  const voz = async (metodo, acao, corpo) => {
    if (acao === 'entrar') {
      if (corpo.oculto) return { erro: 'O Kymera ainda não consegue ocultar o seu IP.' }
      minha = { amigo: corpo.amigo, pessoa: naVoz(ana, 'Ana', { mudo: corpo.mudo, surdo: corpo.surdo, entrou: quando + 10 }) }
      return { bilhete: 'bilhete', rele: null, ...naSala() }
    }
    if (!acao) {
      if (metodo === 'PUT') Object.assign(minha.pessoa, { mudo: corpo.mudo, surdo: corpo.surdo, tela: corpo.tela, camera: corpo.camera })
      else minha = null
      return naSala()
    }
    // Os outros estão na sala há mais tempo, então é a Ana quem chama.
    const { para, entrou, vez, sdp } = corpo
    // Ela pode sair da sala antes de a resposta ficar pronta.
    const destino = minha?.pessoa.entrou
    const resposta = await estudio.pedir('oferta', { sdp, de: para })
    avisar({ tipo: 'sinal', de: para, entrou, para: destino, sinal: 'resposta', vez, sdp: resposta })
    return { entregue: true }
  }

  const SEM_CONVITE = { erro: 'Esse convite não existe, venceu ou foi cancelado. Peça outro.' }
  const espiar = (codigo) => {
    const dentro = servidores.find((s) => s.convite === codigo || s.links.some((l) => l.codigo === codigo))
    if (!dentro && codigo !== 'TAVE2345') return SEM_CONVITE
    const { id, nome, selo = null, simbolo, cor, icone = null, banner = null, membros } = dentro ?? { id: 'taverna', nome: 'Taverna do Farol', selo: 'oficial', simbolo: 'gato', cor: 'roxo', membros: [bia, caio] }
    const venceEm = dentro?.links.find((l) => l.codigo === codigo)?.venceEm ?? null
    return { convite: { id, nome, selo, simbolo, cor, icone, banner, pessoas: membros.length, venceEm, dentro: dentro !== undefined } }
  }

  /** Devolve a resposta, ou nada se o caminho não for dos servidores. */
  const responder = (metodo, caminho, corpo, texto) => {
    const [area, id, parte, item, mudanca, numero] = caminho.split('/').slice(1)
    if (area === 'voz') return voz(metodo, id, corpo)
    if (area === 'convites' && metodo === 'GET') return espiar(id)
    if (area === 'convites') return corpo.convite === 'TAVE2345' ? entrar() : SEM_CONVITE
    if (area === 'servidores' && !id) {
      if (metodo === 'GET') return { eu: ana, voz: estudio !== null, chamadas: [], servidores: servidores.map((s) => ({ ...naLista(s), avisos: `avisos-${s.id}` })) }
      const novo = { id: `s${proximo++}`, ...corpo, convite: null, links: [], cargos: [deTodos()], registro: [], banidos: [], membros: [eu, caio], canais: [novoCanal('geral')] }
      servidores.push(novo)
      return { id: novo.id }
    }
    if (area === 'servidores') {
      const servidor = servidores.find((s) => s.id === id)
      if (!parte && metodo === 'PUT') {
        registrar(servidor, 'servidor_mudou', { dados: { mudou: { nome: [servidor.nome, corpo.nome] } } })
        Object.assign(servidor, corpo)
      }
      if (parte === 'avisos') Object.assign(servidor, corpo)
      if (parte === 'icone' || parte === 'banner') {
        const imagem = `${id}-${parte}-${proximo++}`
        if (corpo.imagem) imagens.set(imagem, Buffer.from(corpo.imagem, 'base64'))
        servidor[parte] = corpo.imagem && `https://kymera.ornsoft.com.br/api/foto/${imagem}`
        registrar(servidor, corpo.imagem ? 'imagem_trocada' : 'imagem_tirada', { dados: { qual: parte } })
      }
      if (parte === 'registro') return { registro: servidor.registro }
      if (parte === 'banidos') {
        if (metodo === 'GET') return { banidos: servidor.banidos }
        const alvo = servidor.membros.find((m) => m.id === item)
        if (metodo === 'DELETE') servidor.banidos = servidor.banidos.filter((b) => b.id !== item)
        else {
          servidor.banidos.push({ id: item, nome: alvo.nome, avatar: null, motivo: corpo.motivo, em: new Date().toISOString(), por: 'Ana' })
          servidor.membros = servidor.membros.filter((m) => m !== alvo)
          registrar(servidor, 'membro_banido', { pessoa: { id: item, nome: alvo.nome, avatar: null }, motivo: corpo.motivo, dados: { horas: corpo.horas } })
        }
        return { ok: true }
      }
      if (parte === 'cargos') {
        const cargo = servidor.cargos.find((c) => c.id === Number(item))
        if (metodo === 'POST') {
          const novo = { id: proximo++, nome: corpo.nome, cor: null, permissoes: 0, separado: false, todos: false, mencionavel: false }
          servidor.cargos.splice(-1, 0, novo)
          registrar(servidor, 'cargo_criado', { dados: { cargo: corpo.nome } })
          return { id: novo.id }
        }
        if (item === 'ordem') servidor.cargos = [...corpo.cargos.map((n) => servidor.cargos.find((c) => c.id === n)), servidor.cargos.at(-1)]
        else if (metodo === 'DELETE') servidor.cargos = servidor.cargos.filter((c) => c !== cargo)
        else {
          registrar(servidor, 'cargo_mudou', { dados: { cargo: corpo.nome, mudou: { nome: [cargo.nome, corpo.nome], permissoes: [cargo.permissoes, corpo.permissoes] } } })
          Object.assign(cargo, corpo)
        }
        return { ok: true }
      }
      if (metodo === 'DELETE' && (!parte || item === 'eu')) servidores.splice(servidores.indexOf(servidor), 1)
      if (parte === 'convite') {
        if (metodo !== 'GET') servidor.convite = metodo === 'POST' ? 'NOVO2345' : null
        return { convite: servidor.convite, links: servidor.links }
      }
      if (parte === 'links') {
        if (metodo === 'DELETE') servidor.links = servidor.links.filter((l) => l.codigo !== item)
        else {
          const venceEm = new Date(Date.now() + corpo.horas * 3_600_000).toISOString()
          servidor.links.push({ codigo: `NOVO234${servidor.links.length + 5}`, venceEm, para: corpo.para ? 'Bia' : null, de: 'Ana' })
        }
        return servidor.links.at(-1) ?? { ok: true }
      }
      if (parte === 'canais') {
        servidor.canais.push({ ...novoCanal(corpo.nome), tipo: corpo.tipo })
        return { id: servidor.canais.at(-1).id }
      }
      if (parte === 'membros' && metodo === 'GET') return { membros: servidor.membros.map((m) => ({ ...m, nome: m.apelido ?? m.nome, ...AGORA[m.id], ...(bloqueou(m.id) && { bloqueada: true }) })), cargos: posicoes(servidor) }
      if (parte === 'membros' && mudanca) {
        const alvo = servidor.membros.find((m) => m.id === item)
        if (mudanca === 'cargos') alvo.cargos = corpo.cargos
        if (mudanca === 'apelido') alvo.apelido = corpo.apelido || null
        if (mudanca === 'castigo') alvo.castigoAte = corpo.minutos ? new Date(Date.now() + corpo.minutos * 60_000).toISOString() : null
        return { ok: true }
      }
      if (parte === 'membros') {
        servidor.membros = servidor.membros
          .filter((m) => metodo !== 'DELETE' || m.id !== item)
          .map((m) => (metodo === 'PUT' && m.id === item ? { ...m, ...corpo } : m))
      }
      return { ok: true }
    }
    if (area === 'mencoes') {
      const mencoes = servidores.flatMap((s) =>
        s.canais.flatMap((c) =>
          c.mensagens
            .filter((m) => m.mencionado && m.id > c.lida)
            .map((m) => ({ id: m.id, canal: c.id, nomeDoCanal: c.nome, servidor: s.id, nomeDoServidor: s.nome, nome: m.autor.nome, texto: m.texto.replaceAll(`<@${ana}>`, '@Ana') }))
        )
      )
      return { mencoes }
    }
    if (area !== 'canais') return undefined
    const servidor = servidores.find((s) => s.canais.some((c) => c.id === Number(id)))
    const canal = servidor.canais.find((c) => c.id === Number(id))
    const daLista = canal.mensagens.find((m) => m.id === Number(item))
    if (parte === 'lida') canal.lida = corpo.ate
    else if (parte === 'silenciado') canal.silenciado = corpo.silenciado
    else if (parte === 'permissoes') {
      if (metodo === 'GET') return { permissoes: canal.regras }
      canal.regras = [...canal.regras.filter((r) => r.cargo !== corpo.cargo || r.pessoa !== corpo.pessoa), ...(corpo.permite + corpo.nega > 0 ? [corpo] : [])]
    } else if (parte === 'fixadas') return { mensagens: canal.mensagens.filter((m) => m.fixada) }
    else if (parte === 'busca') return { mensagens: canal.mensagens.filter((m) => m.texto.toLowerCase().includes(texto.toLowerCase())) }
    else if (mudanca === 'fixada') daLista.fixada = corpo.fixada
    else if (mudanca === 'reacao') reagir(daLista, corpo)
    else if (mudanca === 'voto') {
      const { enquete } = daLista
      const votava = enquete.opcoes.some((o) => o.minha)
      enquete.opcoes.forEach((o, i) => {
        o.votos += Number(corpo.opcoes.includes(i)) - Number(o.minha)
        o.minha = corpo.opcoes.includes(i)
      })
      enquete.pessoas += Number(corpo.opcoes.length > 0) - Number(votava)
    } else if (mudanca === 'votos') {
      const { votos, minha } = daLista.enquete.opcoes[Number(numero)]
      return { pessoas: [...(minha ? [eu] : []), caio, duda].slice(0, votos).map(({ id, nome }) => ({ id, nome, avatar: null })) }
    } else if (mudanca === 'encerrada') Object.assign(daLista.enquete, { acabou: true, acabaEm: new Date().toISOString() })
    else if (item === 'apagar') {
      canal.mensagens = canal.mensagens.filter((m) => !corpo.ids.includes(m.id))
      registrar(servidor, 'mensagens_apagadas', { dados: { canal: canal.nome, quantas: corpo.ids.length } })
    }
    else if (parte === 'mensagens') {
      if (metodo === 'GET') {
        return {
          mensagens: canal.mensagens.map(({ responde, ...m }) => ({
            ...m,
            citados: citados(servidor),
            ...(responde && { resposta: resumir(canal.mensagens, responde) }),
            ...(bloqueou(m.autor.id) && { bloqueada: true })
          }))
        }
      }
      if (metodo === 'DELETE') canal.mensagens = canal.mensagens.filter((m) => m.id !== Number(item))
      else if (metodo === 'PUT') Object.assign(daLista, { texto: corpo.texto, editadaEm: new Date().toISOString() })
      else {
        const { texto, resposta, avisar: _, enquete, ...resto } = corpo
        canal.mensagens.push({
          ...mensagem(eu, texto),
          aTodos: /@(everyone|here)/.test(texto),
          ...(resposta && { responde: resposta }),
          ...(enquete && {
            enquete: {
              varias: enquete.varias,
              acabaEm: new Date(Date.now() + enquete.horas * 3_600_000).toISOString(),
              acabou: false,
              pessoas: 0,
              opcoes: enquete.opcoes.map((o) => ({ ...o, votos: 0, minha: false }))
            }
          }),
          ...anexos?.ler(resto)
        })
        return { id: canal.mensagens.at(-1).id }
      }
    } else if (metodo === 'PUT') Object.assign(canal, corpo)
    else servidor.canais = servidor.canais.filter((c) => c !== canal)
    return { ok: true }
  }
  /** Alguém da sala começa ou para de transmitir, e quem está nela fica sabendo. */
  const mudarTela = (id, tela) => {
    sala.find((p) => p.id === id).tela = tela
    const canal = servidores.flatMap((s) => s.canais).find((c) => c.tipo === 'voz').id
    const { pessoas, quando } = naSala()
    avisar({ tipo: 'sala', sala: { canal }, pessoas: pessoas.map((p) => ({ ...p, eu: p.id === ana })), quando })
  }
  return Object.assign(responder, { foto: (id) => imagens.get(id), mudarTela, ligarVoz: (novo, aoAvisar) => void ([estudio, avisar] = [novo, aoAvisar]) })
}
