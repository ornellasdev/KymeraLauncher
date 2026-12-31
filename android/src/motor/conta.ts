import {
  PROVEDORES,
  type ContaNaTela,
  type MudancasDoPerfil,
  type Provedor,
  type RespostaDoGuard,
  type Resultado,
  type ResultadoLogin
} from '@app/compartilhado/api'
import { idioma, t } from '@app/compartilhado/idioma'
import { lerRedes } from '@app/compartilhado/redes'
import { etapaNaTela, type EtapaPendente } from '@app/compartilhado/etapa'
import type { DadosDoRetro } from '@app/main/retro'
import { Avisos } from './avisos'
import type { Colecao } from './conquistas'
import { comCorpo, ErroServidor } from './servidor'
import type { DadosDaConta, JogoDaConta, Partes } from './tipos'

const RETORNO = 'br.com.ornsoft.kymera:'
const MINUTO_MS = 60_000
/** O servidor também guarda as respostas da Steam por este tempo. */
const VALIDADE_MS = 5 * MINUTO_MS
const ESPERA_DOS_JOGOS_MS = MINUTO_MS
const VALIDADE_LOGIN_MS = 15 * MINUTO_MS
/** O mesmo prazo do servidor para a segunda etapa. */
const VALIDADE_ETAPA_MS = 10 * MINUTO_MS

/** Login que espera a volta do navegador. */
interface Login {
  verificador: string
  quando: number
  /** Quando o pedido não é um login: a permissão para ver os saves. */
  para?: 'drive'
}

/** Prova de um login feito agora. */
interface Comprovante {
  codigo: string
  verificador: string
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

async function criarDesafio(): Promise<{ verificador: string; desafio: string }> {
  const verificador = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verificador))
  return { verificador, desafio: base64url(new Uint8Array(hash)) }
}

/** A sessão, o perfil e as formas de entrar. */
export class ContaDoCelular {
  readonly mudou = new Avisos<ContaNaTela>()
  sessao: string | null = null
  dados: DadosDaConta | null = null
  /** O que estava guardado no celular já foi lido. */
  pronto: Promise<void> = Promise.resolve()
  private provedores: Provedor[] | null = null
  private humano: string | null = null
  /** E-mail que recebeu o último código. */
  private email: string | null = null
  private entrando = false
  private abrindo = false
  /** Último login recusado por ser de outra conta que dá para juntar. */
  private aJuntar: Comprovante | null = null
  private etapa: EtapaPendente | null = null
  /** Sessão já entregue pela segunda etapa enquanto o perfil ainda não chegou. */
  private sessaoDaEtapa: { etapa: EtapaPendente; token: string } | null = null
  private trocandoCodigo = false
  private atualizadoEm = 0
  private buscaDosJogos: ReturnType<typeof setTimeout> | undefined
  private atualizando: Promise<Resultado> | null = null

  constructor(private readonly partes: Partes) {}

  /** Começa a ler o que está guardado. Só com todas as partes montadas. */
  comecar(): void {
    this.pronto = this.carregar().catch((erro) => console.error('Dados guardados:', erro))
  }

  async ver(): Promise<ContaNaTela> {
    await this.pronto
    return this.naTela()
  }

  avisar(): void {
    this.mudou.enviar(this.naTela())
  }

  salvar(chave: string, valor: unknown): void {
    this.partes.opcoes.guarda.gravar(chave, valor).catch((erro) => console.error('Não foi possível salvar:', erro))
  }

  /** Contagens novas, que valem até o tempo de jogo mudar. */
  somarConquistas(novas: DadosDaConta['conquistas']): void {
    if (!this.dados) return
    this.dados = { ...this.dados, conquistas: { ...this.dados.conquistas, ...novas } }
    this.salvar('conta', this.dados)
  }

  /** Pergunta ao servidor como dá para entrar. Sem resposta, vale só a Steam. */
  async buscarProvedores(): Promise<void> {
    await this.pronto
    if (this.provedores) return
    const { saves, servidor } = this.partes
    try {
      const { provedores, drive, humano } = await servidor.pedir<{
        provedores: string[]
        drive?: boolean
        humano?: string | null
      }>('/entrar/opcoes', null)
      this.humano = humano ?? null
      saves.saberDoDrive(drive === true)
      this.provedores = PROVEDORES.filter((p) => provedores.includes(p))
      this.avisar()
    } catch (erro) {
      console.error('Formas de entrar:', erro)
      saves.saberDoDrive(false)
    }
  }

  // Entrar

  /** Abre o navegador para entrar, ou para ligar mais um login à conta aberta. O resto acontece em `receberRetorno`, mesmo que o Android feche o aplicativo. */
  async entrar(provedor: Exclude<Provedor, 'email'>): Promise<ResultadoLogin> {
    const resultado = await this.abrirNoNavegador('/entrar', { provedor, ...(idioma() === 'en' && { idioma: 'en' }) })
    if (resultado.ok) this.mudarEntrando(true)
    return resultado
  }

  async abrirNoNavegador(caminho: string, mais: Record<string, string>, para?: 'drive'): Promise<Resultado> {
    await this.pronto
    const { opcoes } = this.partes
    try {
      const { verificador, desafio } = await criarDesafio()
      await opcoes.guarda.gravar('login', { verificador, quando: Date.now(), para } satisfies Login)
      const parametros = new URLSearchParams({ app: 'android', ...mais, desafio })
      await opcoes.abrirPagina(`${opcoes.servidor}${caminho}?${parametros}`)
      return { ok: true }
    } catch (erro) {
      console.error('Login:', erro)
      return { ok: false, erro: t('Não foi possível abrir o navegador.') }
    }
  }

  async pedirCodigoEmail(email: string, humano: string | null): Promise<Resultado> {
    const { servidor } = this.partes
    try {
      await servidor.pedir('/email', null, comCorpo('POST', { email, humano }))
      this.email = email
      return { ok: true }
    } catch (erro) {
      return { ok: false, erro: servidor.mensagem(erro) }
    }
  }

  async entrarComEmail(numero: string): Promise<ResultadoLogin> {
    const { conquistas, servidor } = this.partes
    try {
      const { verificador, desafio } = await criarDesafio()
      const corpo = { email: this.email, numero, desafio }
      const { codigo } = await servidor.pedir<{ codigo: string }>('/email/conferir', null, comCorpo('POST', corpo))
      await this.concluir({ codigo, verificador })
      this.email = null
      void conquistas.completar()
      return { ok: true }
    } catch (erro) {
      return servidor.falhar(erro)
    }
  }

  /** Termina o login com o código do e-mail, do aplicativo autenticador ou com um código reserva. */
  async confirmarEtapa(codigo: string): Promise<ResultadoLogin> {
    const { conquistas, servidor } = this.partes
    if (!this.etapa) return { ok: false, erro: t('O login venceu. Tente de novo.') }
    try {
      const { bilhete } = this.etapa
      await this.abrirSessao(() => servidor.pedir('/sessao/etapa', null, comCorpo('POST', { bilhete, codigo })))
      void conquistas.completar()
      return { ok: true }
    } catch (erro) {
      return servidor.falhar(erro)
    }
  }

  async pedirCodigoDaEtapa(): Promise<Resultado> {
    const { servidor } = this.partes
    if (!this.etapa) return { ok: false, erro: t('O login venceu. Tente de novo.') }
    try {
      await servidor.pedir('/sessao/etapa/codigo', null, comCorpo('POST', { bilhete: this.etapa.bilhete }))
      return { ok: true }
    } catch (erro) {
      return { ok: false, erro: servidor.mensagem(erro) }
    }
  }

  /** Se o celular do Kymera Guard já respondeu. Uma falha da internet não encerra a espera. */
  async conferirGuard(): Promise<RespostaDoGuard> {
    const { conquistas, opcoes, servidor } = this.partes
    const { etapa } = this
    if (!etapa?.guard) return 'venceu'
    if (this.sessaoDaEtapa?.etapa !== etapa) {
      let resposta: { token: string } | { situacao: RespostaDoGuard }
      try {
        resposta = await servidor.pedir('/sessao/etapa/guard', null, comCorpo('POST', { bilhete: etapa.bilhete }))
      } catch (erro) {
        console.error('Kymera Guard:', erro)
        return 'esperando'
      }
      if (!('token' in resposta)) return resposta.situacao
      // A pessoa cancelou ou entrou com o código enquanto o servidor respondia.
      if (this.etapa !== etapa) return 'venceu'
      this.sessaoDaEtapa = { etapa, token: resposta.token }
    }
    try {
      const { token } = this.sessaoDaEtapa
      await this.abrirSessao(async () => ({ token }))
      if (!this.sessao) return 'venceu'
      void conquistas.completar()
      return 'aprovado'
    } catch (erro) {
      console.error('Kymera Guard:', erro)
      if (this.etapa === etapa) return 'esperando'
      opcoes.aoFalhar(servidor.mensagem(erro))
      return 'venceu'
    }
  }

  async cancelarEtapa(): Promise<void> {
    await this.mudarEtapa(null)
    this.avisar()
  }

  /** Fica guardada, porque o Android pode fechar o Kymera enquanto a pessoa busca o código em outro aplicativo. */
  private async mudarEtapa(etapa: EtapaPendente | null): Promise<void> {
    const { guarda } = this.partes.opcoes
    this.etapa = etapa
    if (this.sessaoDaEtapa?.etapa !== etapa) this.sessaoDaEtapa = null
    await (etapa ? guarda.gravar('etapa', { ...etapa, quando: Date.now() }) : guarda.apagar('etapa'))
  }

  async cancelarEntrada(): Promise<void> {
    await this.partes.opcoes.guarda.apagar('login')
    this.mudarEntrando(false)
  }

  /** A pessoa fechou a página. O login ainda vale, caso ela termine em outra janela. */
  paginaFechada(): void {
    if (this.trocandoCodigo) return
    this.mudarEntrando(false)
    this.partes.saves.mudarLigando(false)
  }

  /** Endereço com que o navegador devolve a pessoa ao aplicativo. */
  async receberRetorno(endereco: string): Promise<void> {
    const { conquistas, opcoes, saves, servidor } = this.partes
    // O Android pode entregar o mesmo endereço duas vezes.
    if (!endereco.startsWith(RETORNO) || this.trocandoCodigo) return
    this.trocandoCodigo = true
    try {
      await this.pronto
      const login = await opcoes.guarda.ler<Login>('login')
      if (!login) return
      await opcoes.guarda.apagar('login')
      const codigo = new URL(endereco).searchParams.get('codigo')
      if (!codigo) return
      if (login.para === 'drive') saves.mudarLigando(true)
      else this.mudarEntrando(true)
      if (Date.now() - login.quando > VALIDADE_LOGIN_MS) {
        throw new ErroServidor(t('O login demorou demais. Tente de novo.'))
      }
      const comprovante = { codigo, verificador: login.verificador }
      if (login.para === 'drive') {
        const resultado = await saves.concluir(comprovante)
        if (!resultado.ok) opcoes.aoFalhar(resultado.erro)
      } else await this.concluir(comprovante)
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.juntar) opcoes.aoPrecisarJuntar()
      else opcoes.aoFalhar(servidor.mensagem(erro))
    } finally {
      this.trocandoCodigo = false
      this.mudarEntrando(false)
      saves.mudarLigando(false)
    }
    void conquistas.completar()
  }

  // Logins da conta aberta

  async juntarContas(): Promise<ResultadoLogin> {
    const comprovante = this.aJuntar
    if (!comprovante) return { ok: false, erro: t('O login venceu. Tente de novo.') }
    try {
      await this.concluir(comprovante, true)
      return { ok: true }
    } catch (erro) {
      return this.partes.servidor.falhar(erro)
    }
  }

  async desligarLogin(provedor: Provedor): Promise<Resultado> {
    const { servidor } = this.partes
    const { sessao } = this
    if (!sessao) return { ok: false, erro: t('Entre na sua conta primeiro.') }
    try {
      const { token } = await servidor.pedir<{ token: string }>(`/eu/logins/${provedor}`, sessao, comCorpo('DELETE'))
      await this.trocarSessao(sessao, token)
      return { ok: true }
    } catch (erro) {
      await servidor.conferirSessao(erro, sessao)
      return { ok: false, erro: servidor.mensagem(erro) }
    }
  }

  // Perfil

  async escolherNome(nome: string): Promise<Resultado> {
    const resultado = await this.partes.servidor.pedirPelaPessoa('PUT', '/nome', { nome })
    return resultado.ok ? this.atualizar() : resultado
  }

  async editarPerfil(mudancas: MudancasDoPerfil): Promise<Resultado> {
    const resultado = await this.partes.servidor.pedirPelaPessoa('PUT', '/perfil', mudancas)
    return resultado.ok ? this.atualizar() : resultado
  }

  // Sair

  async sair(): Promise<void> {
    const { sessao } = this
    await this.limpar()
    // A pessoa já saiu daqui. Sem internet, a sessão vence no prazo.
    if (sessao) this.partes.servidor.pedir('/eu/sessao/encerrar', sessao, comCorpo('POST')).catch((erro) => console.error('Saída da conta:', erro))
  }

  /** Apaga a conta do servidor e tudo o que está neste celular. */
  async apagar(): Promise<Resultado> {
    const { guard, retro, saves, servidor } = this.partes
    const conta = this.dados?.perfil.id
    const resultado = await servidor.pedirPelaPessoa('DELETE', '')
    if (!resultado.ok) return resultado
    if (conta) await guard.esquecerConta(conta)
    await saves.desligar()
    await retro.esquecer()
    await this.limpar()
    return resultado
  }

  /** Tira deste celular a sessão e o que veio com ela. */
  async limpar(): Promise<void> {
    await this.partes.opcoes.celular.apagarSessao()
    await this.esquecer()
    this.avisarTudo()
    void this.buscarProvedores()
  }

  // Atualizar

  /** Busca de novo o perfil e os jogos. */
  atualizar(): Promise<Resultado> {
    this.atualizando ??= this.atualizarAgora().finally(() => (this.atualizando = null))
    return this.atualizando
  }

  /** Só se o que se sabe já for velho. Senão, continua a busca que ficou pela metade. */
  async atualizarSeVelha(): Promise<void> {
    if (Date.now() - this.atualizadoEm > VALIDADE_MS) await this.atualizar()
    else await this.partes.conquistas.completar()
  }

  private async atualizarAgora(): Promise<Resultado> {
    await this.pronto
    const { conquistas, servidor } = this.partes
    const { sessao } = this
    if (!sessao) return { ok: true }
    try {
      const novos = await this.buscar(sessao)
      // A pessoa pode ter saído enquanto o servidor respondia.
      if (this.sessao !== sessao) return { ok: true }
      // As conquistas são da conta da Steam, que pode ter mudado.
      if (novos.perfil.steamId !== this.dados?.perfil.steamId) conquistas.recomecar()
      else novos.conquistas = this.dados.conquistas
      this.receber(novos)
      void conquistas.completar()
      return { ok: true }
    } catch (erro) {
      await servidor.conferirSessao(erro, sessao)
      // Sem internet, vale o que já se sabe.
      conquistas.mostrarNivel()
      return { ok: false, erro: servidor.mensagem(erro) }
    }
  }

  /** Com `semJogos`, a falta de resposta da Steam não impede de entrar. */
  private async buscar(sessao: string, semJogos?: () => void): Promise<DadosDaConta> {
    const { servidor } = this.partes
    const [perfil, { jogos }] = await Promise.all([
      servidor.pedir<DadosDaConta['perfil']>('/eu/perfil', sessao),
      servidor.pedir<{ jogos: JogoDaConta[] | null }>('/eu/jogos', sessao).catch((erro) => {
        if (!semJogos || !(erro instanceof ErroServidor) || erro.status !== 502) throw erro
        semJogos()
        return { jogos: [] }
      })
    ])
    return { perfil, jogos, conquistas: {} }
  }

  /** Entra na conta. Quem já está em uma liga o login a ela. */
  private async concluir(comprovante: Comprovante, juntar = false): Promise<void> {
    const { servidor } = this.partes
    this.aJuntar = null
    const { sessao } = this
    const pedido = comCorpo('POST', { ...comprovante, ...(juntar && { juntar }) })
    if (sessao) {
      try {
        const { token } = await servidor.pedir<{ token: string }>('/eu/logins', sessao, pedido)
        return await this.trocarSessao(sessao, token)
      } catch (erro) {
        if (erro instanceof ErroServidor && erro.juntar) this.aJuntar = comprovante
        await servidor.conferirSessao(erro, sessao)
        throw erro
      }
    }
    await this.abrirSessao(() => servidor.pedir('/sessao', null, comCorpo('POST', { ...comprovante, aparelho: 'celular' })))
  }

  /** Troca o login por uma sessão. Se faltar a segunda etapa, guarda o que ela precisa, e a tela pede o código. */
  private async abrirSessao(pegar: () => Promise<{ token: string }>): Promise<void> {
    const { biblioteca, conquistas, opcoes } = this.partes
    const etapaAntes = this.etapa
    this.mudarAbrindo(true)
    try {
      const { token } =
        etapaAntes && this.sessaoDaEtapa?.etapa === etapaAntes
          ? this.sessaoDaEtapa
          : await this.passarPeloGuard(pegar)
      if (etapaAntes) this.sessaoDaEtapa = { etapa: etapaAntes, token }
      let faltamJogos = false
      const novos = await this.buscar(token, () => (faltamJogos = true))
      if (etapaAntes && this.etapa !== etapaAntes) return
      await this.mudarEtapa(null)
      const { steamId } = novos.perfil
      if (steamId === null || steamId !== this.dados?.perfil.steamId) await this.esquecer()
      await biblioteca.abrirFavoritos(novos.perfil.id)
      await opcoes.celular.gravarSessao({ sessao: token })
      this.sessao = token
      conquistas.nivelPronto = false
      this.receber(novos)
      if (faltamJogos) this.insistirNosJogos(token)
    } catch (erro) {
      if (erro instanceof ErroServidor && erro.etapa) {
        await this.mudarEtapa(erro.etapa)
        return
      }
      if (
        etapaAntes &&
        this.sessaoDaEtapa?.etapa === etapaAntes &&
        erro instanceof ErroServidor &&
        erro.status !== undefined &&
        erro.status < 500
      ) {
        await this.mudarEtapa(null)
      }
      throw erro
    } finally {
      this.mudarAbrindo(false)
    }
  }

  /** Se a segunda etapa é o Kymera Guard e a chave está neste celular, ele mesmo dá o código. */
  private async passarPeloGuard(pegar: () => Promise<{ token: string }>): Promise<{ token: string }> {
    const { guard, servidor } = this.partes
    try {
      return await pegar()
    } catch (erro) {
      const etapa = erro instanceof ErroServidor ? erro.etapa : undefined
      const codigo = etapa?.guard && (await guard.usarCodigo(etapa.guard.id))
      if (!etapa || !codigo) throw erro
      try {
        return await servidor.pedir('/sessao/etapa', null, comCorpo('POST', { bilhete: etapa.bilhete, codigo }))
      } catch (outro) {
        console.error('Kymera Guard:', outro)
        // A pessoa ainda pode digitar um código reserva.
        throw erro
      }
    }
  }

  /** Busca os jogos de novo a cada minuto, até a Steam responder ou a pessoa sair. */
  private insistirNosJogos(sessao: string): void {
    // Quem sai do Kymera e volta também busca de novo.
    this.atualizadoEm = 0
    clearTimeout(this.buscaDosJogos)
    this.buscaDosJogos = setTimeout(async () => {
      if (this.sessao !== sessao || this.atualizadoEm > 0) return
      if (!this.partes.visivel() || !(await this.atualizar()).ok) this.insistirNosJogos(sessao)
    }, ESPERA_DOS_JOGOS_MS)
  }

  /** Os logins mudaram, e o servidor deu uma sessão nova. */
  private async trocarSessao(antiga: string, nova: string): Promise<void> {
    // A pessoa pode ter saído enquanto o servidor respondia.
    if (this.sessao !== antiga) return
    await this.partes.opcoes.celular.gravarSessao({ sessao: nova })
    this.sessao = nova
    const resultado = await this.atualizarAgora()
    if (!resultado.ok) throw new ErroServidor(resultado.erro)
  }

  // Guardar e esquecer

  private async carregar(): Promise<void> {
    const { biblioteca, conquistas, opcoes, saves } = this.partes
    const { guarda, celular } = opcoes
    const { sessao } = await celular.lerSessao()
    // Sem a sessão, o que estiver guardado é de quem já saiu.
    if (!sessao) {
      const etapa = await guarda.ler<EtapaPendente & { quando: number }>('etapa')
      if (etapa && Date.now() - etapa.quando < VALIDADE_ETAPA_MS) this.etapa = etapa
      return
    }
    const [dados, colecao, imagens] = await Promise.all([
      guarda.ler<DadosDaConta>('conta'),
      guarda.ler<Colecao>('colecao'),
      guarda.ler<Parameters<typeof biblioteca.carregar>[0]>('imagens')
    ])
    this.sessao = sessao
    this.dados = dados
    conquistas.carregar(colecao, dados?.conquistas)
    await biblioteca.carregar(imagens, dados?.perfil.id)
    saves.usarConta(dados?.perfil.id ?? null)
    this.usarRetro(dados?.perfil.id ?? null)
  }

  private receber(dados: DadosDaConta): void {
    const { biblioteca, partidas, saves } = this.partes
    this.dados = dados
    if (dados.perfil.id) biblioteca.marcarDono(dados.perfil.id)
    this.atualizadoEm = Date.now()
    this.salvar('conta', dados)
    saves.usarConta(dados.perfil.id ?? null)
    this.usarRetro(dados.perfil.id ?? null)
    partidas.jogosMudaram()
    this.avisarTudo()
  }

  private async esquecer(): Promise<void> {
    const { amigos, biblioteca, conquistas, opcoes, saves } = this.partes
    // Sem saber de quem são, os favoritos não podem ficar para a próxima conta.
    const semDono = this.dados !== null && !this.dados.perfil.id
    this.sessao = null
    this.aJuntar = null
    this.sessaoDaEtapa = null
    this.dados = null
    this.atualizadoEm = 0
    conquistas.esquecer()
    biblioteca.esquecer()
    amigos.esquecer()
    saves.usarConta(null)
    this.usarRetro(null)
    await Promise.all(
      ['conta', 'colecao', 'imagens', ...(semDono ? ['favoritos'] : [])].map((chave) => opcoes.guarda.apagar(chave))
    )
  }

  /** O aplicativo não entra em backups, e os dados dele só ele lê. Por isso a chave fica junto. */
  private usarRetro(conta: string | null): void {
    const { opcoes, retro } = this.partes
    const { guarda } = opcoes
    const chave = `retro-${conta}`
    void retro.usar(
      conta,
      conta === null
        ? null
        : {
            ler: () => guarda.ler<DadosDoRetro>(chave),
            gravar: (dados) => guarda.gravar(chave, dados),
            apagar: () => guarda.apagar(chave)
          }
    )
  }

  private avisarTudo(): void {
    const { biblioteca, conquistas, ligarAvisosNaHora, visivel } = this.partes
    if (this.sessao === null || visivel()) ligarAvisosNaHora(this.sessao !== null)
    this.avisar()
    biblioteca.avisar()
    conquistas.avisar()
  }

  private mudarAbrindo(abrindo: boolean): void {
    this.abrindo = abrindo
    this.avisar()
  }

  private mudarEntrando(entrando: boolean): void {
    if (this.entrando === entrando) return
    this.entrando = entrando
    this.avisar()
  }

  private naTela(): ContaNaTela {
    const perfil = this.dados?.perfil
    return {
      id: perfil?.id ?? null,
      disponivel: true,
      entrando: this.entrando,
      abrindo: this.abrindo,
      provedores: this.provedores ?? ['steam'],
      humano: this.humano,
      etapa: this.etapa && etapaNaTela(this.etapa),
      logins: perfil?.logins ?? [],
      semNome: perfil?.semNome ?? false,
      nome: perfil?.nome ?? null,
      avatar: perfil?.avatar ?? null,
      fotoEscolhida: perfil?.fotoEscolhida ?? false,
      descricao: perfil?.descricao ?? '',
      fundo: perfil?.fundo ?? null,
      redes: lerRedes(perfil?.redes),
      redesPara: perfil?.redesPara ?? 'amigos',
      administra: perfil?.administra ?? false,
      assinatura: perfil?.assinatura ?? null,
      verificacao: perfil?.verificacao ?? null,
      jogosPrivados: this.dados?.jogos === null,
      // Sem a Steam, não há conquistas para contar.
      nivelPronto: this.partes.conquistas.nivelPronto || !perfil?.steamId
    }
  }
}
