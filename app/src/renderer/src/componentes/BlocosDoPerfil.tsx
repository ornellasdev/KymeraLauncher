import type { JogoAbertoNaTela, JogoNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import type { Musica } from '../../../compartilhado/musica'
import { formatarUltimaVez } from '../formato'
import { jogadosRecentemente } from '../jogos'
import { meuJogo } from '../miniPerfil'
import { CapaDoJogo, NomeDoJogo, TempoDeJogo } from './JogoAberto'
import { MusicaDoSpotify } from './MusicaDoSpotify'

interface PropsDoMeuPerfil {
  jogos: JogoNaTela[]
  /** O jogo aberto neste computador, com o ícone e o tempo. */
  daqui?: JogoAbertoNaTela | null
  musica: Musica | null | undefined
}

/** O jogo e a música, lado a lado. O que não existe não ocupa lugar. */
export function BlocosDoPerfil({ jogos, daqui, musica }: PropsDoMeuPerfil) {
  const aberto = meuJogo(jogos, undefined, daqui)
  return <Blocos aberto={aberto} ultimo={aberto ? undefined : jogadosRecentemente(jogos)[0]} musica={musica} />
}

interface PropsDosBlocos {
  aberto: JogoAbertoNaTela | null | undefined
  ultimo?: Pick<JogoNaTela, 'nome' | 'capa' | 'ultimaVez'>
  musica: Musica | null | undefined
}

/** Também serve ao perfil de um amigo, que só conta o jogo aberto. */
export function Blocos({ aberto, ultimo, musica }: PropsDosBlocos) {
  const jogo = aberto ?? ultimo
  if (!jogo && !musica) return null
  return (
    <div className="blocos-do-perfil">
      {jogo && (
        <div className={aberto ? 'bloco-do-perfil jogando' : 'bloco-do-perfil'}>
          <span className="figura">
            <CapaDoJogo jogo={jogo} />
          </span>
          <span>
            <small>
              {aberto ? t('Jogando agora') : t('Jogou por último')}
              {aberto?.noCelular && t(' no celular')}
            </small>
            <NomeDoJogo jogo={jogo} />
            <TempoDeJogo desde={aberto?.desde} />
            {!aberto && ultimo && <span>{formatarUltimaVez(ultimo.ultimaVez)}</span>}
          </span>
        </div>
      )}
      {musica && <MusicaDoSpotify musica={musica} forma="bloco" />}
    </div>
  )
}
