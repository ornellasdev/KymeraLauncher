export function criarServidor(): Promise<{
  endereco: string
  /** Com `true`, a lista de jogos falha, como quando a Steam recusa o pedido. */
  steamFora: boolean
  /** A ligação do RetroAchievements que está na conta. */
  retro: { usuario: string; chave: string } | null
  /** A verificação em duas etapas. Com um `meio`, o login espera o código 654321. */
  etapas: { meio: 'email' | 'app' | null; guard: { id: string; aparelho: string } | null }
  /** O que o celular do Kymera Guard respondeu ao login que espera. */
  responderPeloCelular(resposta: 'esperando' | 'aprovado' | 'recusado' | 'venceu'): void
  consultas: string[][]
  pedirAmizade(nome: string): void
  presencas: { estado: string; jogo: { nome: string; appId: string | null } | null }[]
  fechar(): void
}>
