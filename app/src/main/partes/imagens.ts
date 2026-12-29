import { pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import { PROTOCOLO_CAPA } from '../../compartilhado/api'
import { CapasDasMusicas } from '../capas-das-musicas'
import { enderecoDoIcone } from '../loja-steam'
import { enderecoDoIconeDoPerfil } from '../perfis'
import { enderecoDaImagem } from '../retro'
import { buscar, type Partes } from './comum'

/** As capturas, os vídeos e as capas dos mods. A interface não pode pedir mais nada por aqui. */
const VIDEOS_STEAM = 'https://video.akamai.steamstatic.com/store_trailers/'
const IMAGENS_DA_LOJA = /^https:\/\/([a-z0-9-]+\.)*(steamstatic\.com|images\.steamusercontent\.com)\//
const IMAGENS_STEAM = 'https://cdn.cloudflare.steamstatic.com/steam/apps'

const ausente = () => new Response(null, { status: 404 })
const trazer = async (endereco: string | null | undefined, opcoes?: RequestInit): Promise<Response> =>
  endereco ? net.fetch(endereco, opcoes).catch(ausente) : ausente()
const segura = (endereco: string | null | undefined) => (endereco?.startsWith('https://') ? endereco : null)

/** As imagens e os vídeos que a interface mostra. Ela só conhece endereços daqui, e o Kymera busca o de verdade. */
export class Imagens {
  /** Fotos das pessoas dos servidores. A interface só conhece o id de cada uma. */
  private readonly fotos = new Map<string, string>()
  /** Os jogos das partidas, dos jogos em comum e do perfil dos amigos podem não estar na biblioteca da pessoa. */
  private readonly jogosDeFora = new Set<string>()
  private readonly capasDasMusicas = new CapasDasMusicas(buscar)

  constructor(private readonly partes: Partes) {}

  registrar(): void {
    protocol.handle(PROTOCOLO_CAPA, (pedido) => this.responder(pedido.url, pedido.headers.get('range')))
  }

  /** O endereço da foto de uma pessoa que a interface consegue abrir. */
  readonly foto = (pessoa: string, avatar: string): string => {
    this.fotos.set(pessoa, avatar)
    // O fim muda junto com a foto, para a interface não mostrar a antiga.
    return `${PROTOCOLO_CAPA}://membro/${pessoa}/${encodeURIComponent(avatar.split('/').pop()!)}`
  }

  readonly deFora = (appId: string): { capa: string; arte: string } => {
    this.jogosDeFora.add(appId)
    return { capa: `${PROTOCOLO_CAPA}://capa-de-partida/${appId}`, arte: `${PROTOCOLO_CAPA}://arte-de-partida/${appId}` }
  }

  /** O endereço de uma captura, de um vídeo ou de um ícone da loja que a interface consegue abrir. */
  readonly midia = (endereco: string): string =>
    endereco.startsWith(VIDEOS_STEAM)
      ? `${PROTOCOLO_CAPA}://video/${endereco.slice(VIDEOS_STEAM.length)}`
      : `${PROTOCOLO_CAPA}://loja/${encodeURIComponent(endereco)}`

  readonly responder = async (endereco: string, trecho: string | null = null): Promise<Response> => {
    const { conta, loja, jogos, conquistas, social } = this.partes
    const { hostname, pathname } = new URL(endereco)
    const caminho = pathname.slice(1)
    const [primeiro = '', segundo = ''] = caminho.split('/')
    switch (hostname) {
      case 'conta':
        return trazer(segura(conta.avatar))
      case 'amigo':
        return trazer(segura(social.amigos.avatar(primeiro)))
      case 'membro':
        return trazer(segura(this.fotos.get(primeiro)))
      case 'loja': {
        if (!conta.conectada) return ausente()
        let naLoja: string
        try {
          naLoja = decodeURIComponent(caminho)
        } catch {
          return ausente()
        }
        return trazer(IMAGENS_DA_LOJA.test(naLoja) ? naLoja : null)
      }
      case 'video':
        // O vídeo é pedido em pedaços, para dar para pular partes.
        return trazer(conta.conectada ? VIDEOS_STEAM + caminho : null, { headers: trecho ? { range: trecho } : undefined })
      case 'jogo-de-amigo':
        return (this.alguemJoga(caminho) && (await this.naLoja(caminho, false))) || ausente()
      case 'icone-de-jogo':
        return trazer(this.alguemJoga(caminho) ? (await loja.item(caminho).catch(() => null))?.icone : null)
      case 'musica':
        return trazer(social.amigos.algumEscuta(caminho) ? await this.capasDasMusicas.ver(caminho) : null)
      case 'capa-de-partida':
      case 'arte-de-partida':
        return (this.jogosDeFora.has(caminho) && (await this.naLoja(caminho, hostname === 'arte-de-partida'))) || ausente()
      case 'retro':
        return trazer(conquistas.retro.ligada ? enderecoDaImagem(pathname) : null)
      case 'icone-de-amigo':
        return trazer(conta.conectada ? enderecoDoIconeDoPerfil(caminho) : null)
      case 'conquista':
        return (await this.icone(primeiro, conquistas.iconeNaPosicao(primeiro, Number(segundo)))) ?? ausente()
      case 'feita':
        return (await this.icone(primeiro, conquistas.iconeDaFeita(primeiro, segundo))) ?? ausente()
      case 'steam':
      case 'arte': {
        const jogo = jogos.daSteam().find((j) => j.appId === caminho)
        const arte = hostname === 'arte'
        const local = arte ? jogo?.arte : jogo?.capa
        if (local) return trazer(pathToFileURL(local).href)
        return (jogo && conta.conectada && (await this.naLoja(jogo.appId, arte))) || ausente()
      }
      default:
        return ausente()
    }
  }

  private alguemJoga(appId: string): boolean {
    const { amigos, servidores } = this.partes.social
    return amigos.algumJoga(appId) || servidores.algumJoga(appId)
  }

  /** Capa ou arte na loja da Steam. */
  private async naLoja(appId: string, arte: boolean): Promise<Response | null> {
    const item = await this.partes.loja.item(appId).catch(() => null)
    const arquivo = arte ? 'library_hero.jpg' : 'library_600x900.jpg'
    // O endereço fixo serve aos jogos que saíram da loja. Nos mais novos, ele falta ou está vencido.
    const endereco = (arte ? item?.arte : item?.capa) ?? `${IMAGENS_STEAM}/${appId}/${arquivo}`
    return net.fetch(endereco).catch(() => null)
  }

  private async icone(appId: string, icone: string | null | undefined): Promise<Response | null> {
    if (!icone?.startsWith('https://')) return null
    const atual = await net.fetch(enderecoDoIcone(appId, icone)).catch(() => null)
    return atual?.ok ? atual : net.fetch(icone).catch(() => null)
  }
}
