import { Hash, LogIn, Plus, Server, X } from 'lucide-react'
import { useCallback, useRef, useState } from 'react'
import type { CanalNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { useAtalho } from '../atalhos'
import { BotoesDoCanal, irDepois, LateralDoCanal, useAlvo, type Lateral } from '../componentes/Canal'
import { useComandosDoCanal } from '../componentes/ComandosDoCanal'
import { CategoriaAberta, categoriasDoServidor, type CategoriaDoServidor } from '../componentes/ConfiguracoesDoServidor'
import { ProtejaOServidor } from '../componentes/DuasEtapas'
import { Conversa } from '../componentes/Conversa'
import { JogosEmComum } from '../componentes/JogosEmComum'
import { BotaoCriarPartida, ListaDePartidas } from '../componentes/Partidas'
import { Sala } from '../componentes/Sala'
import {
  CanaisDoServidor,
  canaisDeTexto,
  CapaDoServidor,
  type LugarNoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  salaDoCanal,
  SimboloDoServidor,
  type Membros,
  useMembros
} from '../componentes/Servidores'
import { Vazio } from '../componentes/Vazio'
import { PainelDeVoz } from '../componentes/Voz'
import { mensagensDoCanal, quemDaParaChamar } from '../mensagens'
import { ContextoDosMembros } from '../miniPerfil'
import { useVoltar } from '../useVoltar'
import { useGuardado } from '../useGuardado'
import type { SalaAberta } from '../voz/chamada'
import { pode } from '../../../compartilhado/permissoes'
import { t } from '../../../compartilhado/idioma'

/** A partir desta largura, a coluna dos membros cabe ao lado das mensagens. */
const cabemOsMembros = () => window.matchMedia('(min-width: 1181px)').matches

interface Props {
  entrou: boolean
  /** `null` se a pessoa ainda não escolheu um, ou saiu dele. */
  servidor: ServidorNaTela | null
  /** Ids dos amigos, que são quem dá para convidar para uma partida. */
  amigos: string[]
  lugar?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
  aoAdicionar: () => void
  /** Volta à sala da chamada aberta, que pode ser em outro lugar. */
  abrirSala: (sala: SalaAberta) => void
  abrirPerfil: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor({ entrou, servidor, amigos, lugar, aoAbrir, aoAdicionar, abrirSala, abrirPerfil, aoFalhar }: Props) {
  const membros = useMembros(entrou ? servidor : null)
  if (!entrou) {
    return (
      <Vazio icone={Server} titulo={t('Reúna a galera em um servidor')} texto={t('Entre na sua conta para criar um ou aceitar um convite.')}>
        <div className="acoes">
          <button type="button" className="secundario" onClick={abrirPerfil}>
            <LogIn aria-hidden size={18} />
            {t('Ir para o perfil')}
          </button>
        </div>
      </Vazio>
    )
  }
  if (!servidor) {
    return (
      <Vazio icone={Server} titulo={t('Escolha um servidor')} texto={t('Eles ficam na barra da esquerda. Crie o seu, ou entre em um com o código ou o link do convite.')}>
        <div className="acoes">
          <button type="button" className="principal" onClick={aoAdicionar}>
            <Plus aria-hidden size={18} />
            {t('Adicionar servidor')}
          </button>
        </div>
      </Vazio>
    )
  }

  if (lugar === 'configuracoes' && categoriasDoServidor(servidor).length > 0) {
    return <Configuracoes servidor={servidor} membros={membros} aoFechar={() => aoAbrir(canaisDeTexto(servidor)[0]?.id ?? 'eventos')} aoFalhar={aoFalhar} />
  }
  const [primeiro] = canaisDeTexto(servidor)
  const naPagina = lugar === 'eventos' || lugar === 'jogos'
  // Um canal apagado dá lugar ao primeiro.
  const canal = naPagina ? undefined : (servidor.canais.find((c) => c.id === lugar) ?? primeiro)
  return (
    <ContextoDosMembros value={membros.membros}>
    <div className="social no-servidor">
      <nav aria-label={servidor.nome}>
        <CapaDoServidor servidor={servidor}>
          <OpcoesDoServidor servidor={servidor} aoAbrir={aoAbrir} />
        </CapaDoServidor>
        <ProtejaOServidor dono={servidor.papel === 'dono'} />
        <div className="lugares">
          <CanaisDoServidor servidor={servidor} paginas={['eventos', 'jogos']} aberto={naPagina ? lugar : canal?.id} aoAbrir={aoAbrir} />
        </div>
        <PainelDeVoz aoAbrir={abrirSala} soLigado />
      </nav>
      {lugar === 'eventos' ? (
        <section className="com-partidas" aria-label={t('Eventos')}>
          <ListaDePartidas servidor={servidor.id} rascunho={{ canal: primeiro?.id }} aoFalhar={aoFalhar} />
        </section>
      ) : lugar === 'jogos' ? (
        <section className="com-partidas" aria-label={t('Jogos em comum')}>
          <JogosEmComum pessoas={membros.membros?.filter((m) => !m.eu) ?? null} amigos={amigos} canal={primeiro?.id} />
        </section>
      ) : canal ? (
        <Canal key={canal.id} servidor={servidor} canal={canal} lidos={membros} aoAbrir={aoAbrir} aoFalhar={aoFalhar} />
      ) : (
        <Vazio icone={Hash} titulo={t('Nenhum canal ainda')} texto={t('As conversas do servidor acontecem nos canais.')} />
      )}
    </div>
    </ContextoDosMembros>
  )
}

/** As configurações do servidor, no lugar dos canais. Esc ou o X voltam. */
function Configuracoes({ servidor, membros, aoFechar, aoFalhar }: { servidor: ServidorNaTela; membros: Membros; aoFechar: () => void; aoFalhar: (erro: string) => void }) {
  const categorias = categoriasDoServidor(servidor)
  const [escolhida, setEscolhida] = useState<CategoriaDoServidor>(categorias[0]!.id)
  // Quem perde a permissão no meio vai para a primeira que sobrou.
  const aberta = categorias.find((c) => c.id === escolhida) ?? categorias[0]!
  useVoltar(useCallback(aoFechar, [servidor.id]))
  return (
    <div className="configuracoes do-servidor">
      <nav aria-label={t('Configurações do servidor')}>
        <p className="quem">
          <SimboloDoServidor servidor={servidor} />
          <strong>{servidor.nome}</strong>
        </p>
        <section aria-label={t('Configurações do servidor')}>
          {categorias.map(({ id, nome, icone: Icone }) => (
            <button key={id} type="button" aria-current={id === aberta.id ? 'true' : undefined} onClick={() => setEscolhida(id)}>
              <Icone aria-hidden size={20} />
              {nome}
            </button>
          ))}
        </section>
      </nav>
      <div className="categoria" key={aberta.id}>
        <header>
          <h1>{aberta.nome}</h1>
          <button type="button" className="icone" aria-label={t('Fechar as configurações')} title={t('Fechar as configurações')} onClick={aoFechar}>
            <X aria-hidden size={24} />
          </button>
        </header>
        <CategoriaAberta servidor={servidor} categoria={aberta.id} membros={membros} aoFalhar={aoFalhar} />
      </div>
    </div>
  )
}

interface PropsDoCanal {
  servidor: ServidorNaTela
  canal: CanalNaTela
  lidos: ReturnType<typeof useMembros>
  aoAbrir: (canal: number) => void
  aoFalhar: (erro: string) => void
}

/** O canal aberto: as mensagens com a coluna do lado, ou a sala de voz com o chat dela. */
function Canal({ servidor, canal, lidos, aoAbrir, aoFalhar }: PropsDoCanal) {
  const [membrosFechados, setMembrosFechados] = useGuardado('membros-fechados')
  const [lateral, setLateral] = useState<Lateral | null>(
    membrosFechados === null && cabemOsMembros() ? 'membros' : null
  )
  const [alvo, setAlvo] = useAlvo(canal.id)
  const [emTodos, setEmTodos] = useState(false)
  const secao = useRef<HTMLElement>(null)
  const { comandos, dialogo } = useComandosDoCanal(servidor, canal, lidos.membros)
  /** Com a página de um jogo por cima, ou em uma sala de voz, não há coluna para abrir. */
  const naColuna = (qual: Lateral, todos = false) => {
    if (!secao.current?.offsetParent) return false
    setEmTodos(todos)
    mudarLateral(lateral === qual && (qual !== 'busca' || emTodos === todos) ? null : qual)
  }
  useAtalho('fixadas', () => naColuna('fixadas'))
  useAtalho('membros', () => naColuna('membros'))
  useAtalho('buscar', () => naColuna('busca'))
  useAtalho('buscar-em-todos', () => naColuna('busca', true))
  const membro = (id: string) => lidos.membros?.find((m) => m.id === id)
  const conversa = (
    <>
    <Conversa
      lugar={mensagensDoCanal(servidor, canal)}
      novas={canal.novas}
      quem={membro}
      alvo={alvo}
      chamaveis={quemDaParaChamar(servidor, canal, lidos.membros, lidos.cargos)}
      comandos={comandos}
      acoes={canal.tipo === 'texto' && pode(servidor, 'criar_eventos', canal) && <BotaoCriarPartida rascunho={{ canal: canal.id }} />}
      aoFalhar={aoFalhar}
    />
    {dialogo}
    </>
  )
  const opcoes = <OpcoesDoCanal servidor={servidor} canal={canal} />
  if (canal.tipo === 'voz') {
    return (
      <Sala
        sala={salaDoCanal(servidor, canal)}
        pessoas={canal.pessoas ?? []}
        jogoDe={(id) => membro(id)?.jogo?.nome}
        opcoes={opcoes}
        chat={conversa}
        novas={canal.silenciado ? 0 : canal.novas}
      />
    )
  }
  function mudarLateral(nova: Lateral | null) {
    setLateral(nova)
    // Fechar os membros vale para todos os canais. Trocar pela busca, só por agora.
    // Em uma janela estreita, eles nem abrem sozinhos.
    if (lateral === 'membros' && nova === null && cabemOsMembros()) setMembrosFechados('sim')
    if (nova === 'membros') setMembrosFechados(null)
  }
  return (
    <>
      <section ref={secao} aria-label={canal.nome}>
        <header>
          <Hash aria-hidden size={26} />
          <h2>{canal.nome}</h2>
          {canal.topico && (
            <p className="topico" title={canal.topico}>
              {canal.topico}
            </p>
          )}
          <BotoesDoCanal canal={canal} lateral={lateral} aoMudar={(nova) => {
            setEmTodos(false)
            mudarLateral(nova)
          }} aoFalhar={aoFalhar} />
          {opcoes}
        </header>
        {conversa}
      </section>
      {lateral && (
        <LateralDoCanal
          key={`${lateral} ${emTodos}`}
          servidor={servidor}
          canal={canal}
          qual={lateral}
          membros={lidos}
          emTodos={emTodos}
          aoIr={(id) => setAlvo({ id })}
          aoIrPara={(outro, id) => {
            irDepois(outro, id)
            aoAbrir(outro)
          }}
          aoFechar={() => mudarLateral(lateral !== 'membros' && membrosFechados === null && cabemOsMembros() ? 'membros' : null)}
          aoFalhar={aoFalhar}
        />
      )}
    </>
  )
}
