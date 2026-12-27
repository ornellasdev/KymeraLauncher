import { siSpotify } from 'simple-icons'
import type { Musica } from '../../../compartilhado/musica'
import { t } from '../../../compartilhado/idioma'
import { Imagem } from './JogoAberto'

/**
 * A música, com a marca do Spotify e o link para ouvi-la lá, como pedem as regras dele. A marca fica em uma cor só,
 * porque o verde só pode ir sobre preto ou branco, e nunca com menos de 21 pixels. A capa aparece inteira, sem nada em
 * cima, e sempre com a marca por perto: https://developer.spotify.com/documentation/design
 */
export function MusicaDoSpotify({ musica, forma = 'linha' }: { musica: Musica; forma?: 'linha' | 'inteira' | 'bloco' }) {
  const lado = forma === 'linha' ? 21 : 24
  const texto = `${musica.nome} — ${musica.artista}`
  const marca = (tamanho = lado) => (
    <svg aria-hidden width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor">
      <path d={siSpotify.path} />
    </svg>
  )
  const daMarca = (escrito: string) => (
    <small className="marca-do-spotify">
      {marca(21)}
      <span>{escrito}</span>
    </small>
  )
  const figura = <Imagem endereco={musica.capa} classe="capa-da-musica" reserva={marca()} />
  return (
    <button
      type="button"
      className={{ linha: 'musica', inteira: 'musica inteira', bloco: 'bloco-do-perfil' }[forma]}
      title={t('{texto}\nOuvir no Spotify', { texto })}
      aria-label={t('Ouvir no Spotify: {nome}, de {artista}', { nome: musica.nome, artista: musica.artista })}
      onClick={() => void window.kymera.ouvirMusica(musica)}
    >
      {forma === 'bloco' ? <span className="figura">{figura}</span> : forma === 'inteira' ? figura : marca()}
      {forma === 'linha' ? (
        <span>{texto}</span>
      ) : (
        <span>
          {forma === 'bloco' && daMarca(t('Escutando no Spotify'))}
          <strong>{musica.nome}</strong>
          <span>{musica.artista}</span>
          {forma === 'inteira' && daMarca(t('Ouvir no Spotify'))}
        </span>
      )}
    </button>
  )
}
