const PONTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkmN9QDwAEOQHmYwYpWQAAAABJRU5ErkJggg=='

/** Imita as rotas de `/eu/admin`, com a Ana administrando. Devolve `undefined` para os outros caminhos. */
export function criarAdministracao() {
  const pessoa = (id, nome, mais) => ({
    id, nome, avatar: null, codigo: `${id.toUpperCase().padEnd(4, 'X')}2345`, criadaEm: '2026-12-01T12:00:00.000Z',
    administra: false, suspensa: false, assinatura: null, verificacao: null, seloPausado: null, logins: ['steam'], ...mais
  })
  let pessoas = [
    pessoa('ana', 'Ana', { administra: true, assinatura: { plano: 'pro', ate: null } }),
    pessoa('bia', 'Bia', { logins: ['steam', 'google'] }),
    pessoa('caio', 'Caio dos Santos Pereira de Albuquerque', { suspensa: true, seloPausado: { verificacao: 'criador', nome: 'Caio Joga' } })
  ]
  let servidores = [
    { id: 'farol', nome: 'Taverna do Farol', simbolo: 'gato', cor: 'roxo', criadoEm: '2026-12-02T12:00:00.000Z', dono: 'Bia', pessoas: 2, selo: null, seloPausado: null }
  ]
  let membros = [
    { id: 'bia', nome: 'Bia', avatar: null, papel: 'dono' },
    { id: 'caio', nome: 'Caio', avatar: null, papel: 'membro' }
  ]
  const denuncia = (id, mais) => ({
    id, tipo: 'canal', motivo: 'assedio', texto: '', criadaEm: '2026-12-20T18:30:00.000Z', aberta: true,
    copia: { nome: 'Caio', texto: 'Some daqui, ninguém te quer neste servidor.', gif: null, imagens: 1, em: '2026-12-20T18:12:00.000Z', canal: 'geral', servidor: 'Taverna do Farol' },
    de: { id: 'bia', nome: 'Bia', avatar: null },
    acusada: { id: 'caio', nome: 'Caio', avatar: null, suspensa: false, suspensaAte: null },
    decisao: null, dias: null, explicacao: null, laudo: null, decididaEm: null, contestacao: null, contestadaPor: null, mesmoAlvo: 1, jaPunida: 2,
    ...mais
  })
  const denuncias = [
    denuncia('1', { texto: 'Ele manda isso toda vez que eu entro.' }),
    denuncia('2', { tipo: 'pessoa', motivo: 'crime', copia: { nome: 'Caio', texto: 'Vendo contas.' }, mesmoAlvo: 0, jaPunida: 0 })
  ]
  const bug = (numero, mais) => ({
    numero, titulo: null, texto: '', tela: 'chamada', situacao: 'novo', criticidade: null, prioridade: null, relatos: 1,
    ultimo: '2027-01-02T14:20:00.000Z', analise: 'pronta', ...mais
  })
  const relato = (numero, nome, texto, mais) => ({
    numero, tela: 'chamada', texto, versao: '0.57.0', sistema: 'Linux 6.18', criadoEm: '2027-01-02T14:20:00.000Z', de: nome && { id: nome, nome }, ...mais
  })
  let bugs = [
    bug(3, { titulo: 'Microfone aparece ligado, mas ninguém ouve na chamada', criticidade: 'alta', prioridade: 'urgente', relatos: 3 }),
    bug(7, { titulo: 'Jogo começa do zero depois de restaurar o backup', tela: 'saves', criticidade: 'critica', prioridade: 'urgente', situacao: 'confirmado' }),
    bug(8, { titulo: 'Cor do botão Salvar muito apagada', tela: 'configuracoes', criticidade: 'baixa', prioridade: 'baixa' }),
    bug(9, { texto: 'a tela fica preta quando transmito', analise: 'falhou' })
  ]
  let doMicrofone = [
    relato(6, 'Caio', 'Nobody can hear me in voice channels, mic shows as on', { tela: 'servidores', sistema: 'Android 16; SM-S938B' }),
    relato(5, null, 'sem som na ligação, o microfone está verde'),
    relato(3, 'Bia', 'Meu amigo não me escuta na chamada, e o microfone aparece ligado.')
  ]
  const temSelo = (p) => p.verificacao !== null || p.seloPausado !== null
  return (metodo, caminho, busca, corpo, soComSelo, decididas, filtro) => {
    if (caminho === '/relatos') {
      bugs.push(bug(20, { texto: corpo.texto, tela: corpo.tela, analise: 'esperando' }))
      return { numero: 20 }
    }
    if (!caminho.startsWith('/admin/')) return undefined
    const [, , grupo, id, acao, outro] = caminho.split('/')
    const tem = (texto) => texto.toLowerCase().includes((busca ?? '').toLowerCase())
    if (grupo === 'resumo') {
      return {
        pessoas: pessoas.length,
        servidores: servidores.length,
        assinantes: pessoas.filter((p) => p.assinatura && !p.administra).length,
        suspensas: pessoas.filter((p) => p.suspensa).length,
        verificadas: pessoas.filter(temSelo).length + servidores.filter((s) => s.selo).length,
        denuncias: denuncias.filter((d) => d.aberta).length,
        bugs: bugs.filter((b) => b.situacao === 'novo').length
      }
    }
    if (grupo === 'bugs') {
      const achado = bugs.find((b) => b.numero === Number(id))
      const fechado = (b) => b.situacao === 'corrigido' || b.situacao === 'descartado'
      if (!id) {
        const achados = bugs.filter((b) => fechado(b) === (filtro.get('fechados') === '1') && (!filtro.get('criticidade') || b.criticidade === filtro.get('criticidade')))
        return { total: achados.length, problemas: achados, ia: true }
      }
      if (acao === 'relatos') return { relatos: achado.numero === 3 ? doMicrofone : [relato(achado.numero, 'Bia', achado.texto || achado.titulo, { tela: achado.tela })] }
      if (acao === 'situacao') Object.assign(achado, { situacao: corpo.situacao, criticidade: corpo.criticidade ?? achado.criticidade })
      if (acao === 'analise') achado.analise = 'esperando'
      if (acao === 'igual' && metodo === 'PUT') {
        bugs.find((b) => b.numero === corpo.com).relatos += achado.relatos
        bugs = bugs.filter((b) => b !== achado)
      }
      if (acao === 'igual' && metodo === 'DELETE') {
        doMicrofone = doMicrofone.filter((r) => r.numero !== Number(id))
        bugs[0].relatos--
      }
      return { ok: true }
    }
    if (grupo === 'denuncias') {
      const achada = denuncias.find((d) => d.id === id)
      if (!id) {
        const achadas = denuncias.filter((d) => d.aberta !== decididas)
        return { total: achadas.length, denuncias: achadas }
      }
      if (metodo === 'GET') return { denuncia: { ...achada, foto: null, imagens: achada.copia.imagens ? [{ id: 'i', largura: 40, altura: 40, endereco: PONTO }] : [] } }
      Object.assign(achada, { aberta: false, decididaEm: new Date().toISOString(), dias: null, laudo: null, ...corpo })
      return { ok: true }
    }
    if (grupo === 'pessoas') {
      const achada = pessoas.find((p) => p.id === id)
      if (!id) {
        const achadas = pessoas.filter((p) => tem(p.nome) && (!soComSelo || temSelo(p)))
        return { total: achadas.length, pessoas: achadas }
      }
      if (metodo === 'DELETE') pessoas = pessoas.filter((p) => p !== achada)
      if (acao === 'selo') Object.assign(achada, { verificacao: corpo.verificacao, seloPausado: null })
      if (acao === 'suspensao') achada.suspensa = corpo.suspensa
      if (acao === 'assinatura') {
        const ate = corpo.dias && new Date(Date.now() + corpo.dias * 86_400_000).toISOString()
        achada.assinatura = corpo.plano && { plano: corpo.plano, ate }
      }
      return { ok: true }
    }
    if (!id) {
      const achados = servidores.filter((s) => (tem(s.nome) || tem(s.dono)) && (!soComSelo || s.selo))
      return { total: achados.length, servidores: achados }
    }
    if (metodo === 'GET') return { membros }
    if (acao === 'selo') servidores[0].selo = corpo.selo
    else if (acao === 'dono') {
      membros = membros.map((m) => ({ ...m, papel: m.id === corpo.pessoa ? 'dono' : 'moderador' }))
      servidores[0].dono = membros.find((m) => m.papel === 'dono').nome
    } else if (outro) {
      membros = membros.filter((m) => m.id !== outro)
      servidores[0].pessoas--
    } else servidores = []
    return { ok: true }
  }
}
