/** Lado da foto enviada, em pixels. O maior lugar em que ela aparece tem 164. */
export const LADO_DA_FOTO = 320

/** O tamanho em que a imagem é enviada. O servidor recusa as que passam de `bytes`. */
export interface Formato {
  largura: number
  altura: number
  bytes: number
}
export const FOTO: Formato = { largura: LADO_DA_FOTO, altura: LADO_DA_FOTO, bytes: 80 * 1024 }
/** O alto da lista de canais é baixo e largo. Com mais do que aparece nele, o convite e o celular também usam. */
export const BANNER: Formato = { largura: 960, altura: 540, bytes: 200 * 1024 }
/** Fotos de câmera são reduzidas antes, para o ajuste não travar. */
const LADO_MAXIMO = 1600
const QUALIDADES = [0.88, 0.75, 0.6, 0.4, 0.2]

export const ZOOM_MAXIMO = 4

/** Parte da imagem que vira a foto, na proporção dela. O centro vai em pixels da imagem. */
export interface Recorte {
  x: number
  y: number
  zoom: number
}

interface Tamanho {
  width: number
  height: number
}

/** Largura e altura do recorte, em pixels da imagem. */
export function medirRecorte({ width, height }: Tamanho, zoom: number, { largura, altura }: Formato = FOTO) {
  const escala = Math.min(width / largura, height / altura) / zoom
  return { largura: largura * escala, altura: altura * escala }
}

export const centralizar = ({ width, height }: Tamanho): Recorte => ({ x: width / 2, y: height / 2, zoom: 1 })

const entre = (minimo: number, valor: number, maximo: number) => Math.max(minimo, Math.min(valor, maximo))

/** Impede que o recorte saia da imagem. */
export function limitar(imagem: Tamanho, recorte: Recorte, formato: Formato = FOTO): Recorte {
  const zoom = entre(1, recorte.zoom, ZOOM_MAXIMO)
  const { largura, altura } = medirRecorte(imagem, zoom, formato)
  return {
    x: entre(largura / 2, recorte.x, imagem.width - largura / 2),
    y: entre(altura / 2, recorte.y, imagem.height - altura / 2),
    zoom
  }
}

/** Falha se o arquivo não for uma imagem que o aplicativo saiba abrir. */
export async function abrirImagem(arquivo: Blob): Promise<HTMLCanvasElement> {
  const imagem = await createImageBitmap(arquivo)
  const escala = Math.min(1, LADO_MAXIMO / Math.max(imagem.width, imagem.height))
  const tela = document.createElement('canvas')
  tela.width = Math.max(1, Math.round(imagem.width * escala))
  tela.height = Math.max(1, Math.round(imagem.height * escala))
  const pincel = tela.getContext('2d')!
  pincel.imageSmoothingQuality = 'high'
  pincel.drawImage(imagem, 0, 0, tela.width, tela.height)
  imagem.close()
  return tela
}

export function desenhar(tela: HTMLCanvasElement, imagem: HTMLCanvasElement, recorte: Recorte, formato: Formato = FOTO): void {
  const { largura, altura } = medirRecorte(imagem, recorte.zoom, formato)
  const pincel = tela.getContext('2d')!
  // O JPEG não tem transparência.
  pincel.fillStyle = '#14171d'
  pincel.fillRect(0, 0, tela.width, tela.height)
  pincel.imageSmoothingQuality = 'high'
  pincel.drawImage(imagem, recorte.x - largura / 2, recorte.y - altura / 2, largura, altura, 0, 0, tela.width, tela.height)
}

/** JPEG em base64. Desenhar de novo também tira o local e os outros dados que a câmera grava no arquivo. */
export function gerarFoto(imagem: HTMLCanvasElement, recorte: Recorte, formato: Formato = FOTO): string {
  const tela = document.createElement('canvas')
  tela.width = formato.largura
  tela.height = formato.altura
  desenhar(tela, imagem, recorte, formato)
  let foto = ''
  for (const qualidade of QUALIDADES) {
    foto = tela.toDataURL('image/jpeg', qualidade).split(',')[1]!
    // Em base64, cada 3 bytes viram 4 letras.
    if (foto.length <= Math.floor(formato.bytes / 3) * 4) break
  }
  return foto
}
