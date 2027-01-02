import { Bell, Check, ChevronDown, Monitor, Search, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MODOS, PREFIXO_RETRO, type TelaDoRelato, type AmigosNaTela, type AtualizacaoNaTela, type ContaNaTela, type JogoNaTela, type Modo, type NovidadesNaTela } from '../../compartilhado/api'
import type { DestinoDaAjuda } from '../../compartilhado/ajuda'
import { useAtalho, useTeclado } from './atalhos'
import { vizinho } from './buscaRapida'
import { useColecao } from './colecao'
import { Ajuda } from './componentes/Ajuda'
import { DialogoDosAtalhos } from './componentes/AtalhosDoTeclado'
import { BuscaRapida } from './componentes/BuscaRapida'
import { PainelDeAdministracao } from './componentes/PainelDeAdministracao'
import { BotaoDeAtualizar } from './componentes/BotaoDeAtualizar'
import { Avatar } from './componentes/Avatar'
import { BarraLateral } from './componentes/BarraLateral'
import { Carregando } from './componentes/Carregando'
import { DialogoNome } from './componentes/Entrar'
import { DialogoAtualizacao, DialogoNovidades } from './componentes/DialogosVersao'
import { Entrada } from './telas/Entrada'
import { Menu } from './componentes/Menu'
import { ComMiniPerfil, ProvedorDoMiniPerfil } from './componentes/MiniPerfil'
import { SeloAlpha } from './componentes/Alpha'
import { canaisDeTexto, type LugarNoServidor } from './componentes/Servidores'
import { DialogoAdicionarServidor } from './componentes/AdicionarServidor'
import { Passeio } from './componentes/Passeio'
import { PainelAmigos } from './componentes/PainelAmigos'
import type { Filtro, Ordem } from './jogos'
import { calcularNivel, coresDaFaixa, faixaDoNivel } from './nivel'
import { formatarPreco, NOMES_DOS_MODOS } from './formato'
import logo from './logo-pequena.svg'
import { Biblioteca, type Vista } from './telas/Biblioteca'
import { Configuracoes, type CategoriaDoComputador } from './telas/Configuracoes'
import { Conquistas } from './telas/Conquistas'
import { Inicio } from './telas/Inicio'
import { Jogo } from './telas/Jogo'
import type { JogoDeFora } from './componentes/jogo/ForaDaBiblioteca'
import { ContextoDosAlertas, useAlertasDaConta } from './usePagina'
import { Saves } from './telas/Saves'
import { Servidor } from './telas/Servidor'
import { Social, type LugarNoSocial } from './telas/Social'
import { ProvedorDePartidas } from './componentes/Partidas'
import { ProvedorDeProtecao } from './componentes/Protecao'
import { BotaoRelatar, ProvedorDeRelato } from './componentes/Relatar'
import { TransmitirTela } from './componentes/TransmitirTela'
import { ContarAoOverlay } from './overlay/ContarAoOverlay'
import { ProvedorDaVoz, useVoz } from './voz/contexto'
import type { SalaAberta } from './voz/chamada'
import { tocarPedido } from './voz/sons'
import { ChamadaRecebida, PainelDeVoz } from './componentes/Voz'
import { DialogoDoJogo } from './componentes/RetroAchievements'
import { Perfil, type AbaDoPerfil } from './telas/Perfil'
import { PerfilDoAmigo } from './telas/PerfilDoAmigo'
import { ContextoDoPerfilDoAmigo, usePublicarPerfil } from './perfilDoAmigo'
import { useAmigos } from './useAmigos'
import { ProvedorDaAtualizacao, useJanelaDaAtualizacao, type JanelaDaAtualizacao } from './atualizar'
import { useAtualizacao } from './useAtualizacao'
import { ContextoDaPessoa, pessoaDaConta, useConta } from './useConta'
import { limparRascunhos } from './componentes/Conversa'
import { useConversas } from './useConversas'
import { useGuardado } from './useGuardado'
import { usePasseio, type Passeio as EstadoDoPasseio } from './usePasseio'
import { useJogos } from './useJogos'
import { useRetro } from './useRetro'
import { ContextoDosServidores, useServidores } from './useServidores'
import { copiasDeFora, ContextoDosSaves, useSavesDoComputador } from './useSaves'
import { t } from '../../compartilhado/idioma'

const ABAS = [
  { id: 'inicio', nome: t('Início') },
  { id: 'biblioteca', nome: t('Biblioteca') },
  { id: 'social', nome: 'Social' },
  { id: 'conquistas', nome: t('Conquistas') },
  { id: 'saves', nome: 'Saves' }
] as const

/** Sempre a mesma lista, para nada ser refeito enquanto a biblioteca não chega. */
const NENHUM_JOGO: JogoNaTela[] = []
const NINGUEM: AmigosNaTela['amigos'] = []

type Tela = (typeof ABAS)[number]['id'] | 'servidores' | 'perfil' | 'configuracoes' | 'ajuda' | 'administracao'

/** A aba que fica marcada em uma tela que não tem a própria. */
const ABA_DA_TELA: Partial<Record<Tela, Tela>> = { servidores: 'social' }

/** Um lugar por onde a pessoa passou, para voltar a ele. */
interface Passado {
  tela: Tela
  servidor: string | null
  lugar: LugarNoServidor | null
  conversa: string | null
  noSocial: LugarNoSocial | null
}
const LUGARES_LEMBRADOS = 50

/** Os atalhos da chamada, que precisam estar dentro dela. */
function AtalhosDaVoz({ aoAbrir }: { aoAbrir: (sala: SalaAberta) => void }) {
  const { chamada, estado } = useVoz()
  const { sala } = estado
  useAtalho('mudo', () => (sala ? chamada.mudarMicrofone() : false))
  useAtalho('surdo', () => (sala ? chamada.mudarFone() : false))
  useAtalho('sala', () => (sala ? aoAbrir(sala) : false))
  return null
}

export function App() {
  const conta = useConta()
  const passeio = usePasseio(conta)
  useEffect(() => {
    limparRascunhos()
  }, [conta?.id])
  const atualizacao = useAtualizacao()
  const janela = useJanelaDaAtualizacao(atualizacao)
  const [novidades, setNovidades] = useState<NovidadesNaTela | null>(null)

  useEffect(() => {
    void window.kymera.verNovidades().then((n) => n.mostrar && setNovidades(n))
  }, [])
  useEffect(() => {
    const telaCheia = (e: KeyboardEvent) => {
      if (e.key !== 'F11') return
      e.preventDefault()
      void window.kymera.alternarTelaCheia()
    }
    window.addEventListener('keydown', telaCheia)
    return () => window.removeEventListener('keydown', telaCheia)
  }, [])

  const dialogoNovidades = novidades && (
    <DialogoNovidades
      novidades={novidades}
      aoFechar={() => {
        setNovidades(null)
        void window.kymera.novidadesVistas()
      }}
    />
  )
  const dialogoAtualizacao = atualizacao && janela.aberta && (
    <DialogoAtualizacao atualizacao={atualizacao} aoFechar={janela.fechar} />
  )

  if (!conta || (conta.disponivel && conta.nome === null)) {
    return (
      <>
        <Entrada conta={conta} />
        {dialogoNovidades || dialogoAtualizacao}
      </>
    )
  }
  return (
    <Aplicativo
      // Outra conta começa do zero, sem nada do que estava aberto.
      key={conta.id}
      conta={conta}
      passeio={passeio}
      versoes={{
        atualizacao,
        janela,
        abrirNovidades: () => void window.kymera.verNovidades().then(setNovidades),
        dialogoNovidades,
        dialogoAtualizacao
      }}
    />
  )
}

interface PropsDoAplicativo {
  conta: ContaNaTela
  passeio: EstadoDoPasseio
  versoes: {
    atualizacao: AtualizacaoNaTela | null
    janela: JanelaDaAtualizacao
    abrirNovidades: () => void
    dialogoNovidades: ReactNode
    dialogoAtualizacao: ReactNode
  }
}

function Aplicativo({ conta, passeio, versoes }: PropsDoAplicativo) {
  const { atualizacao, janela, abrirNovidades } = versoes
  const { etapa, abrir: abrirAtualizacao } = janela
  const [tela, setTela] = useState<Tela>('inicio')
  const [abaDoPerfil, setAbaDoPerfil] = useState<AbaDoPerfil>('geral')
  /** Jogo ou amigo com a página aberta por cima da tela atual. */
  const [aberto, setAberto] = useState<string | JogoDeFora | { amigo: string } | null>(null)
  const [vista, setVista] = useState<Vista>({ busca: '', filtro: 'todos', ordem: 'recentes' })
  const busca = useRef<HTMLInputElement>(null)
  /** Botão que abriu o jogo, para o foco voltar a ele. */
  const origem = useRef<HTMLElement | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const jogos = useJogos()
  const alertas = useAlertasDaConta(conta.nome != null)
  const precosBons = alertas.alertas?.filter((a) => a.chegou) ?? []
  const colecao = useColecao(jogos)
  const retro = useRetro()?.jogos ?? null
  /** Id de um jogo do RetroAchievements que não está na biblioteca. */
  const [noRetro, setNoRetro] = useState<string | null>(null)
  const jogoDoRetro = retro?.find((j) => PREFIXO_RETRO + j.id === noRetro)
  const [amigosFechados, setAmigosFechados] = useGuardado('amigos-fechados')
  const faixa = conta.nome && conta.nivelPronto && jogos && retro ? faixaDoNivel(calcularNivel(jogos, retro).numero) : null
  const amigos = useAmigos()
  const conversas = useConversas()
  usePublicarPerfil({ conta, jogos, retro, colecao })
  /** Amigo da conversa aberta em Social. */
  const [conversa, setConversa] = useState<string | null>(null)
  /** O que está aberto em Social no lugar de uma conversa. */
  const [noSocial, setNoSocial] = useState<LugarNoSocial | null>(null)
  const servidores = useServidores()
  const saves = useSavesDoComputador()
  const savesEsperando = saves?.jogos.filter((s) => copiasDeFora(s).length > 0).length ?? 0
  /** Id do servidor aberto. */
  const [servidor, setServidor] = useState<string | null>(null)
  /** O que está aberto em cada servidor, para a pessoa voltar ao mesmo canal. */
  const [lugares, setLugares] = useState<Record<string, LugarNoServidor>>({})
  /** O convite é o do link que abriu o Kymera, se houve um. */
  const [adicionando, setAdicionando] = useState<{ convite: string | null } | null>(null)
  /** Categoria das Configurações pedida por outra tela. */
  const [categoria, setCategoria] = useState<CategoriaDoComputador>()
  const [nomeAdiado, setNomeAdiado] = useState(false)
  /** O diálogo que um atalho abriu. */
  const [porCima, setPorCima] = useState<'busca-rapida' | 'atalhos' | null>(null)

  const irPara = (destino: Tela) => {
    setErro(null)
    setAberto(null)
    origem.current = null
    setTela(destino)
  }
  const abrirPerfil = (aba: AbaDoPerfil = 'geral') => {
    setAbaDoPerfil(aba)
    irPara('perfil')
  }
  const conversar = (amigo: string) => {
    setConversa(amigo)
    setNoSocial(null)
    irPara('social')
  }
  const abrirServidor = (id: string) => {
    setServidor(id)
    irPara('servidores')
  }
  const abrirCanal = (servidor: string, canal: number) => {
    setLugares((l) => ({ ...l, [servidor]: canal }))
    abrirServidor(servidor)
  }
  const abrirSala = ({ onde, servidor }: SalaAberta) => {
    if ('amigo' in onde) return conversar(onde.amigo)
    if (!servidor) return
    abrirCanal(servidor, onde.canal)
  }
  /** Sem conta, a tela dos servidores explica que é preciso entrar. */
  const adicionarServidor = () => {
    if (conta.nome == null) irPara('servidores')
    else setAdicionando({ convite: null })
  }
  const abrirConfiguracoes = (qual?: CategoriaDoComputador) => {
    setCategoria(qual)
    irPara('configuracoes')
  }
  const abrirDaAjuda = (destino: DestinoDaAjuda) => {
    switch (destino) {
      case 'novo-servidor':
        return adicionarServidor()
      case 'amigos':
        return irPara('social')
      case 'partidas':
        setNoSocial('partidas')
        return irPara('social')
      case 'perfil':
        return abrirPerfil()
      case 'backlog':
        return abrirPerfil('backlog')
      case 'biblioteca':
      case 'conquistas':
      case 'saves':
        return irPara(destino)
      case 'overlay':
        return abrirConfiguracoes('overlay')
      default:
        // As outras categorias só existem para quem entrou na conta.
        return abrirConfiguracoes(conta.nome === null ? undefined : destino)
    }
  }
  useEffect(() => {
    const pegar = () => void window.kymera.pegarConvite().then((convite) => convite && setAdicionando({ convite }))
    pegar()
    return window.kymera.aoReceberConvite(pegar)
  }, [])
  const aoAbrirConversa = useRef(conversar)
  aoAbrirConversa.current = conversar
  useEffect(() => window.kymera.aoAbrirConversa((amigo) => aoAbrirConversa.current(amigo)), [])
  const aoAbrirCanal = useRef(abrirCanal)
  aoAbrirCanal.current = abrirCanal
  useEffect(() => window.kymera.aoAbrirCanal(({ servidor, canal }) => aoAbrirCanal.current(servidor, canal)), [])
  const aoAbrirSaves = useRef(irPara)
  aoAbrirSaves.current = irPara
  useEffect(() => window.kymera.aoAbrirSaves(() => aoAbrirSaves.current('saves')), [])

  const aoAbrirAmigos = useRef(abrirPerfil)
  aoAbrirAmigos.current = abrirPerfil
  useEffect(() => window.kymera.aoAbrirAmigos(() => aoAbrirAmigos.current('amigos')), [])
  useEffect(() => window.kymera.aoReceberPedido(tocarPedido), [])

  const mudarModo = async (modo: Modo) => {
    const resultado = await window.kymera.mudarModo(modo)
    if (!resultado.ok) setErro(resultado.erro)
  }
  const pedidos = (conta.nome != null && amigos?.recebidos) || []
  const mudarVista = (mudanca: Partial<Vista>) => setVista((v) => ({ ...v, ...mudanca }))
  const abrirBiblioteca = (filtro: Filtro = 'todos', ordem: Ordem = 'recentes') => {
    setVista({ busca: '', filtro, ordem })
    irPara('biblioteca')
  }
  const abrirJogo = (id: string) => {
    setErro(null)
    if (id.startsWith(PREFIXO_RETRO)) return setNoRetro(id)
    origem.current = document.activeElement as HTMLElement | null
    setAberto(id)
  }
  /** Um jogo da loja, que abre a página da biblioteca se a pessoa já o tiver. */
  const abrirDaLoja = ({ appId, nome }: JogoDeFora) => {
    const id = `steam:${appId}`
    abrirJogo(id)
    if (!jogos?.some((j) => j.id === id)) setAberto({ appId, nome })
  }
  const voltar = useCallback(() => setAberto(null), [])
  const abrirPerfilDoAmigo = useCallback((amigo: string) => {
    setErro(null)
    origem.current = document.activeElement as HTMLElement | null
    setAberto({ amigo })
  }, [])

  // Um jogo removido ou oculto fecha a própria página.
  const jogo = jogos?.find((j) => j.id === aberto)
  const deFora = aberto !== null && typeof aberto === 'object' && 'appId' in aberto ? aberto : null
  const vendo = aberto !== null && typeof aberto === 'object' && 'amigo' in aberto ? aberto.amigo : null
  // Quem deixou de ser amigo, ou foi bloqueado, também fecha a própria página.
  const amigoAberto = conta.nome != null ? amigos?.amigos.find((a) => a.id === vendo) : undefined
  const comPagina = jogo !== undefined || deFora !== null || amigoAberto !== undefined
  useEffect(() => {
    if (typeof aberto === 'string' && jogos && !jogo) setAberto(null)
  }, [aberto, jogos, jogo])
  useEffect(() => {
    if (vendo !== null && !amigoAberto) setAberto(null)
  }, [vendo, amigoAberto])
  useLayoutEffect(() => {
    if (!comPagina) origem.current?.focus({ preventScroll: true })
  }, [comPagina])

  useTeclado()
  useAtalho('busca-rapida', () => setPorCima('busca-rapida'))
  useAtalho('atalhos', () => setPorCima('atalhos'))
  useAtalho('configuracoes', () => abrirConfiguracoes())
  useAtalho('ajuda', () => irPara('ajuda'))
  useAtalho('adicionar-servidor', adicionarServidor)
  // Em um canal, quem atende é ele.
  useAtalho('buscar', () => busca.current?.select())
  const servidorAberto = tela === 'servidores' ? servidores.find((s) => s.id === servidor) : undefined
  const lugarNele = servidorAberto && lugares[servidorAberto.id]
  const canalAberto = servidorAberto && (typeof lugarNele === 'number' ? lugarNele : lugarNele === undefined ? canaisDeTexto(servidorAberto)[0]?.id : undefined)
  const outroServidor = (sentido: 1 | -1) => () => {
    const novo = vizinho(servidores, servidorAberto ? servidores.indexOf(servidorAberto) : -1, sentido)
    if (!novo) return false
    abrirServidor(novo.id)
  }
  useAtalho('servidor-anterior', outroServidor(-1))
  useAtalho('servidor-proximo', outroServidor(1))
  /** Em Social, as conversas fazem o papel dos canais. Procurar por novas passa por todos os servidores. */
  const outroCanal = (sentido: 1 | -1, qual: 'qualquer' | 'novas' | 'mencoes') => () => {
    if (qual === 'qualquer' && tela === 'social') {
      const nova = vizinho(conversas, conversas.findIndex((c) => c.amigo === conversa), sentido)
      if (!nova) return false
      return conversar(nova.amigo)
    }
    const canais = (qual === 'qualquer' ? (servidorAberto ? [servidorAberto] : []) : servidores).flatMap((s) => s.canais.map((c) => ({ ...c, servidor: s.id })))
    const novo = vizinho(
      canais,
      canais.findIndex((c) => c.id === canalAberto),
      sentido,
      (c) => c.id !== canalAberto && (qual === 'qualquer' || (qual === 'novas' ? c.novas > 0 && !c.silenciado : (c.mencoes ?? 0) > 0))
    )
    if (!novo) return false
    abrirCanal(novo.servidor, novo.id)
  }
  useAtalho('canal-anterior', outroCanal(-1, 'qualquer'))
  useAtalho('canal-proximo', outroCanal(1, 'qualquer'))
  useAtalho('novas-anterior', outroCanal(-1, 'novas'))
  useAtalho('novas-proximo', outroCanal(1, 'novas'))
  useAtalho('mencao-anterior', outroCanal(-1, 'mencoes'))
  useAtalho('mencao-proximo', outroCanal(1, 'mencoes'))
  useAtalho('servidor-lido', () => {
    const comNovas = servidorAberto?.canais.filter((c) => c.novas > 0) ?? []
    if (comNovas.length === 0) return false
    // O servidor para na última mensagem que existe.
    for (const c of comNovas) void window.kymera.servidores.marcarCanalLido(c.id, Number.MAX_SAFE_INTEGER)
  })
  const passado = useRef<{ antes: Passado[]; depois: Passado[] }>({ antes: [], depois: [] })
  const agora: Passado = { tela, servidor: tela === 'servidores' ? servidor : null, lugar: lugarNele ?? null, conversa: tela === 'social' ? conversa : null, noSocial: tela === 'social' ? noSocial : null }
  const aqui = useRef(agora)
  const lugarAgora = JSON.stringify(agora)
  useEffect(() => {
    if (JSON.stringify(aqui.current) === lugarAgora) return
    passado.current = { antes: [...passado.current.antes, aqui.current].slice(-LUGARES_LEMBRADOS), depois: [] }
    aqui.current = JSON.parse(lugarAgora) as Passado
  }, [lugarAgora])
  const andarNoTempo = (de: 'antes' | 'depois', para: 'antes' | 'depois') => () => {
    // A página de um jogo ou de um amigo fica por cima, e voltar fecha primeiro ela.
    if (comPagina && de === 'antes') return setAberto(null)
    const destino = passado.current[de].at(-1)
    if (!destino) return false
    passado.current[de] = passado.current[de].slice(0, -1)
    passado.current[para] = [...passado.current[para], aqui.current]
    aqui.current = destino
    if (destino.servidor) {
      setServidor(destino.servidor)
      setLugares(({ [destino.servidor!]: _, ...resto }) => (destino.lugar === null ? resto : { ...resto, [destino.servidor!]: destino.lugar }))
    }
    if (destino.tela === 'social') {
      setConversa(destino.conversa)
      setNoSocial(destino.noSocial)
    }
    irPara(destino.tela)
  }
  useAtalho('voltar', andarNoTempo('antes', 'depois'))
  useAtalho('avancar', andarNoTempo('depois', 'antes'))

  const telaDoRelato: TelaDoRelato =
    jogo || deFora ? 'jogo' : amigoAberto ? 'perfil' : tela === 'social' && noSocial ? 'partidas' : tela === 'social' && conversa ? 'conversa' : tela
  return (
    <ContextoDosSaves value={saves}>
    <ContextoDosServidores value={{ servidores, abrirServidor }}>
    <ContextoDoPerfilDoAmigo value={abrirPerfilDoAmigo}>
    <ContextoDaPessoa value={pessoaDaConta(conta)}>
    <ContextoDosAlertas value={alertas}>
    <ProvedorDoMiniPerfil conta={conta} jogos={jogos ?? NENHUM_JOGO} amigos={amigos}>
    <ProvedorDeProtecao entrou={conta.nome != null} aoFalhar={setErro}>
    <ProvedorDeRelato entrou={conta.nome != null} tela={telaDoRelato} aoFalhar={setErro}>
    <ProvedorDaVoz amigos={amigos?.amigos ?? []} aoFalhar={setErro} Transmitir={TransmitirTela}>
    <ProvedorDaAtualizacao atualizacao={atualizacao} janela={janela} jogoAberto={jogos?.some((j) => j.rodando) ?? false} aoFalhar={setErro}>
    <ProvedorDePartidas jogos={jogos ?? NENHUM_JOGO} amigos={amigos?.amigos ?? []} aoFalhar={setErro}>
    <div className={amigosFechados ? 'app sem-amigos' : 'app'}>
      <header className="barra">
        <div className="marca">
          <img src={logo} alt="" />
          <span>
            KYMERA <small>Launcher</small>
          </span>
          <SeloAlpha />
        </div>
        <nav aria-label={t('Principal')}>
          {ABAS.map((aba) => (
            <button
              key={aba.id}
              type="button"
              data-passeio={aba.id}
              aria-current={(ABA_DA_TELA[tela] ?? tela) === aba.id ? 'page' : undefined}
              onClick={() => irPara(aba.id)}
            >
              {aba.nome}
              {aba.id === 'saves' && savesEsperando > 0 && (
                <span className="novas" title={t('Saves mais novos na nuvem')}>
                  {savesEsperando}
                  <span className="so-leitor"> {savesEsperando === 1 ? t('save para escolher') : t('saves para escolher')}</span>
                </span>
              )}
            </button>
          ))}
        </nav>
        <label className="busca" data-passeio="busca">
          <Search aria-hidden size={18} />
          <input
            ref={busca}
            type="search"
            placeholder={t('Buscar jogos')}
            aria-label={t('Buscar jogos')}
            title={t('Ctrl + F para buscar jogos, e Ctrl + K para ir a qualquer lugar')}
            value={vista.busca}
            onChange={(e) => {
              mudarVista({ busca: e.target.value, ...(tela !== 'biblioteca' && { filtro: 'todos' }) })
              if (tela !== 'biblioteca' || aberto) irPara('biblioteca')
            }}
          />
        </label>
        <button
          type="button"
          className="icone"
          aria-label={t('Tela cheia')}
          title={t('Tela cheia (F11)')}
          data-passeio="tela-cheia"
          onClick={() => void window.kymera.alternarTelaCheia()}
        >
          <Monitor aria-hidden size={24} />
        </button>
        <BotaoRelatar noPasseio="relatar-bug" />
        <BotaoDeAtualizar />
        <Menu noPasseio="avisos" nome={t('Avisos')} icone={<Bell aria-hidden size={24} />} aviso={etapa !== null || pedidos.length > 0 || precosBons.length > 0}>
          {pedidos.map((p) => (
            <button key={p.id} type="button" onClick={() => abrirPerfil('amigos')}>
              <strong>{t('Pedido de amizade')}</strong>
              {p.nome}
            </button>
          ))}
          {precosBons.map((a) => (
            <button key={a.appId} type="button" onClick={() => abrirDaLoja(a)}>
              <strong>{t('{nome} chegou ao seu preço', { nome: a.nome })}</strong>
              {a.preco ? t('{preco} na Steam', { preco: formatarPreco(a.preco.centavos) }) : t('Grátis na Steam')}
            </button>
          ))}
          {etapa ? (
            <button type="button" onClick={abrirAtualizacao}>
              <strong>{t('Kymera {versao}', { versao: atualizacao?.versao })}</strong>
              {etapa === 'baixar' ? t('Há uma versão nova para baixar.') : t('A versão nova está pronta.')}
            </button>
          ) : (
            pedidos.length + precosBons.length === 0 && <p>{t('Nenhum aviso novo.')}</p>
          )}
          <button type="button" onClick={abrirNovidades}>
            {t('Novidades e histórico')}
          </button>
        </Menu>
        <div className="conta">
          <ComMiniPerfil pessoa={conta.nome === null ? null : pessoaDaConta(conta)} contorno>
            <button
              type="button"
              aria-label={t('Perfil')}
              data-passeio="perfil"
              style={faixa ? coresDaFaixa(faixa) : undefined}
              aria-current={tela === 'perfil' ? 'page' : undefined}
              onClick={() => abrirPerfil()}
            >
              <Avatar conta={conta} />
              <span>{conta.nome ?? t('Entrar')}</span>
            </button>
          </ComMiniPerfil>
          {conta.nome !== null && (
            <Menu noPasseio="menu-da-conta" nome={t('Menu da conta')} icone={<ChevronDown aria-hidden size={20} />}>
              <button type="button" onClick={() => abrirPerfil()}>
                {t('Ver perfil')}
              </button>
              {conta.administra && (
                <button type="button" onClick={() => irPara('administracao')}>
                  {t('Administração')}
                </button>
              )}
              {amigos && (
                <div className="modos" role="group" aria-label={t('Como você aparece')}>
                  {MODOS.map((modo) => (
                    <button
                      key={modo}
                      type="button"
                      aria-pressed={amigos.modo === modo}
                      onClick={() => void mudarModo(modo)}
                    >
                      <Check aria-hidden size={16} />
                      {NOMES_DOS_MODOS[modo]}
                    </button>
                  ))}
                </div>
              )}
              <button type="button" onClick={() => void window.kymera.sair()}>
                {t('Sair')}
              </button>
            </Menu>
          )}
        </div>
      </header>
      <BarraLateral
        tela={tela}
        novas={conversas.reduce((soma, c) => soma + c.novas, 0)}
        abrirSocial={() => irPara('social')}
        servidores={servidores}
        servidor={servidor}
        abrirServidor={abrirServidor}
        adicionarServidor={adicionarServidor}
        abrirAjuda={() => irPara('ajuda')}
        abrirConfiguracoes={() => abrirConfiguracoes()}
      />
      <main key={tela} hidden={comPagina}>
        {tela === 'inicio' && jogos && (
          <Inicio
            jogos={jogos}
            abrirBiblioteca={abrirBiblioteca}
            aoAbrir={abrirJogo}
            aoFalhar={setErro}
          />
        )}
        {tela === 'biblioteca' && jogos && (
          <Biblioteca
            jogos={jogos}
            vista={vista}
            aoMudarVista={mudarVista}
            aoAbrir={abrirJogo}
            aoAbrirDaLoja={abrirDaLoja}
            aoFalhar={setErro}
          />
        )}
        {tela === 'perfil' && jogos && (
          <Perfil
            conta={conta}
            jogos={jogos}
            retro={retro}
            colecao={colecao}
            amigos={amigos}
            conversas={conversas}
            aoConversar={conversar}
            aba={abaDoPerfil}
            aoMudarAba={setAbaDoPerfil}
            aoAbrir={abrirJogo}
            aoFalhar={setErro}
          />
        )}
        {tela === 'conquistas' && jogos && (
          <Conquistas jogos={jogos} retro={retro ?? []} colecao={colecao} aoAbrir={abrirJogo} aoFalhar={setErro} />
        )}
        {tela === 'social' && (
          <Social
            amigos={conta.nome != null ? amigos : null}
            conversas={conversas}
            aberta={conversa}
            aoAbrir={conversar}
            lugar={noSocial}
            aoIrPara={setNoSocial}
            abrirPerfil={() => abrirPerfil()}
            aoFalhar={setErro}
          />
        )}
        {tela === 'servidores' && (
          <Servidor
            key={servidor}
            entrou={conta.nome != null}
            servidor={servidores.find((s) => s.id === servidor) ?? null}
            amigos={amigos?.amigos.map((a) => a.id) ?? []}
            lugar={servidor ? lugares[servidor] : undefined}
            aoAbrir={(lugar) => servidor && setLugares((l) => ({ ...l, [servidor]: lugar }))}
            aoAdicionar={adicionarServidor}
            abrirSala={abrirSala}
            abrirPerfil={() => abrirPerfil()}
            aoFalhar={setErro}
          />
        )}
        {tela === 'saves' && (
          <Saves
            saves={conta.nome != null ? saves : null}
            jogos={jogos ?? []}
            entrou={conta.nome != null}
            abrirPerfil={() => abrirPerfil()}
            aoFalhar={setErro}
          />
        )}
        {tela === 'administracao' && conta.administra && (
          <>
            <header className="cabecalho">
              <h1>{t('Administração')}</h1>
            </header>
            <PainelDeAdministracao />
          </>
        )}
        {tela === 'ajuda' && (
          <>
            <header className="cabecalho">
              <h1>{t('Ajuda e tutoriais')}</h1>
            </header>
            <Ajuda verPasseio={passeio.abrir} aoIr={abrirDaAjuda} />
          </>
        )}
        {tela === 'configuracoes' && atualizacao && (
          <Configuracoes
            inicial={categoria}
            atualizacao={atualizacao}
            abrirAtualizacao={abrirAtualizacao}
            abrirNovidades={abrirNovidades}
            abrirPerfil={() => abrirPerfil()}
            conta={conta}
            jogos={jogos ?? []}
            aoFalhar={setErro}
          />
        )}
      </main>
      {jogo && (
        <main key={jogo.id}>
          <Jogo jogo={jogo} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {deFora && (
        <main key={deFora.appId}>
          <Jogo jogo={null} deFora={deFora} aoVoltar={voltar} aoFalhar={setErro} />
        </main>
      )}
      {amigoAberto && (
        <main key={amigoAberto.id}>
          <PerfilDoAmigo amigo={amigoAberto} aoConversar={() => conversar(amigoAberto.id)} aoVoltar={voltar} />
        </main>
      )}
      <PainelAmigos
        amigos={conta.nome != null ? amigos : null}
        conversas={conversas}
        aoConversar={conversar}
        abrirPerfil={() => abrirPerfil()}
        aoFalhar={setErro}
        fechado={amigosFechados !== null}
        aoAlternar={() => setAmigosFechados(amigosFechados ? null : 'sim')}
      >
        <PainelDeVoz aoAbrir={abrirSala} />
      </PainelAmigos>
      {/* Sem a coluna de amigos, a chamada continua à vista. */}
      <div className="voz-solta">
        <PainelDeVoz aoAbrir={abrirSala} />
      </div>
      <ChamadaRecebida aoAtender={conversar} />
      <AtalhosDaVoz aoAbrir={abrirSala} />
      {porCima === 'atalhos' && <DialogoDosAtalhos abrirConfiguracoes={() => abrirConfiguracoes('atalhos')} aoFechar={() => setPorCima(null)} />}
      {porCima === 'busca-rapida' && (
        <BuscaRapida
          servidores={servidores}
          amigos={(conta.nome != null && amigos?.amigos) || NINGUEM}
          conversas={conversas}
          jogos={jogos ?? NENHUM_JOGO}
          abrirCanal={abrirCanal}
          abrirServidor={abrirServidor}
          conversar={conversar}
          abrirJogo={abrirJogo}
          aoFechar={() => setPorCima(null)}
        />
      )}
      <ContarAoOverlay
        eu={{ ...pessoaDaConta(conta), id: 'eu' }}
        jogos={jogos}
        colecao={colecao}
        conversas={conversas}
        servidores={servidores}
      />
      {/* Nas outras telas, o aviso cobriria o campo de escrever. */}
      {tela !== 'social' && tela !== 'servidores' && <Carregando />}
      {jogoDoRetro && <DialogoDoJogo jogo={jogoDoRetro} aoFalhar={setErro} aoFechar={() => setNoRetro(null)} />}
      {adicionando && (
        <DialogoAdicionarServidor
          // Um link novo troca o que estava aberto.
          key={adicionando.convite}
          convite={adicionando.convite}
          aoAbrir={abrirServidor}
          aoFechar={() => setAdicionando(null)}
        />
      )}
      {versoes.dialogoNovidades ||
        (conta.nome !== null && conta.semNome && !nomeAdiado ? (
          <DialogoNome atual={conta.nome} aoFechar={() => setNomeAdiado(true)} />
        ) : (
          versoes.dialogoAtualizacao ||
          // Espera os jogos, para explicar uma tela pronta, e o convite que a pessoa abriu.
          (jogos && !adicionando && <Passeio passeio={passeio} aoIr={(tela) => tela !== 'guard' && tela !== 'amigos' && irPara(tela)} />)
        ))}
      {erro && (
        <div className="aviso" role="alert">
          <p>{erro}</p>
          <button type="button" className="icone" aria-label={t('Fechar aviso')} onClick={() => setErro(null)}>
            <X aria-hidden size={18} />
          </button>
        </div>
      )}
    </div>
    </ProvedorDePartidas>
    </ProvedorDaAtualizacao>
    </ProvedorDaVoz>
    </ProvedorDeRelato>
    </ProvedorDeProtecao>
    </ProvedorDoMiniPerfil>
    </ContextoDosAlertas>
    </ContextoDaPessoa>
    </ContextoDoPerfilDoAmigo>
    </ContextoDosServidores>
    </ContextoDosSaves>
  )
}
