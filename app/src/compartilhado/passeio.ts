import { t } from './idioma'

/** As telas que o tutorial guiado abre enquanto explica. */
export type TelaDoPasseio = 'inicio' | 'biblioteca' | 'social' | 'conquistas' | 'saves' | 'servidores' | 'guard' | 'amigos' | 'perfil'

export interface PassoDoPasseio {
  /** O `data-passeio` do que o passo mostra. Sem ele, o quadro fica no meio. */
  alvo?: string
  /** Sem ela, o passo fica na tela em que estava. */
  tela?: TelaDoPasseio
  titulo: string
  /** O que está entre `**` é o nome de um botão ou de uma tela, e um teste confere se ele existe. */
  texto: string
}

const comeco = (): PassoDoPasseio => ({
  titulo: t('Boas-vindas ao Kymera'),
  texto: t('Em poucos minutos, mostramos o que cada tela e cada botão faz. Se preferir, pule e veja depois em **Ajuda**.')
})

const noComputador = (): PassoDoPasseio[] => [
  {
    alvo: 'inicio',
    tela: 'inicio',
    titulo: t('Início'),
    texto: t('É a primeira tela. Mostra o último jogo, os favoritos e o que falta pouco para completar. Clique em um jogo para abrir a página dele.')
  },
  {
    alvo: 'biblioteca',
    tela: 'biblioteca',
    titulo: t('Biblioteca'),
    texto: t('Todos os seus jogos, de qualquer loja. Dá para filtrar, ordenar e abrir a página de cada um, com preços, análises, conquistas e mods.')
  },
  {
    alvo: 'adicionar-jogo',
    tela: 'biblioteca',
    titulo: t('Adicionar jogo'),
    texto: t('Traz os jogos instalados das suas lojas, um jogo solto do PC ou um jogo de emulador.')
  },
  {
    alvo: 'social',
    tela: 'social',
    titulo: 'Social',
    texto: t('As conversas com os seus amigos. Mande mensagens, imagens e GIFs, ligue para eles e transmita a sua tela.')
  },
  {
    alvo: 'atalhos-sociais',
    tela: 'social',
    titulo: t('Partidas e jogos em comum'),
    texto: t('**Partidas** marca o dia e a hora de jogar com os amigos. **Jogos em comum** mostra o que vocês têm para jogar juntos.')
  },
  {
    alvo: 'conquistas',
    tela: 'conquistas',
    titulo: t('Conquistas'),
    texto: t('Tudo o que você já conquistou, o que falta em cada jogo e a sua conta do RetroAchievements.')
  },
  {
    alvo: 'saves',
    tela: 'saves',
    titulo: 'Saves',
    texto: t('Guarda uma cópia dos seus saves no seu Google Drive quando o jogo fecha, para continuar em outro computador.')
  },
  {
    alvo: 'busca',
    titulo: t('Buscar jogos'),
    texto: t('Acha um jogo da sua biblioteca ou da loja da Steam de qualquer tela. O atalho é Ctrl + F. Com Ctrl + K, você vai a qualquer canal, servidor, amigo ou jogo.')
  },
  {
    alvo: 'tela-cheia',
    titulo: t('Tela cheia'),
    texto: t('O Kymera ocupa o monitor inteiro. Clique de novo, ou aperte F11, para voltar ao normal.')
  },
  {
    alvo: 'relatar-bug',
    titulo: t('Relatar bug'),
    texto: t('Algo não funcionou? Conte aqui, de qualquer tela. A administração recebe e resolve primeiro o que é mais grave e afeta mais gente.')
  },
  {
    alvo: 'avisos',
    titulo: t('Avisos'),
    texto: t('O sino avisa quando chega um pedido de amizade, um jogo no preço que você quer ou uma versão nova do Kymera.')
  },
  {
    alvo: 'perfil',
    tela: 'perfil',
    titulo: t('Perfil'),
    texto: t('A sua página, com nível, horas, backlog e vitrine de conquistas. É o que os seus amigos veem.')
  },
  {
    alvo: 'editar-perfil',
    tela: 'perfil',
    titulo: t('Editar perfil'),
    texto: t('Troca o nome, a foto, a capa, a descrição e as suas redes sociais.')
  },
  {
    alvo: 'menu-da-conta',
    titulo: t('Menu da conta'),
    texto: t('A seta ao lado do seu nome muda como você aparece para os amigos e tem o botão de sair da conta.')
  },
  {
    alvo: 'conversas',
    titulo: t('Conversas'),
    texto: t('Um atalho para as conversas. O número mostra quantas mensagens você ainda não leu.')
  },
  {
    alvo: 'adicionar-servidor',
    titulo: t('Adicionar servidor'),
    texto: t('Um servidor reúne a galera em canais de texto e de voz. Crie o seu ou entre em um com um convite. Os seus servidores aparecem nesta barra.')
  },
  {
    alvo: 'amigos',
    titulo: t('Amigos'),
    texto: t('Mostra quem está online e o que cada um está jogando. Clique em um amigo para conversar. O ícone de pessoa com um + adiciona alguém pelo código, e a seta esconde a coluna.')
  },
  {
    alvo: 'configuracoes',
    titulo: t('Configurações'),
    texto: t('Conta e segurança, privacidade, overlay, voz e vídeo, idioma e as outras opções do Kymera.')
  },
  {
    alvo: 'ajuda',
    titulo: t('Ajuda'),
    texto: t('Tem o passo a passo de cada função e as dúvidas mais comuns. Para rever este tutorial, abra a **Ajuda** e escolha **Ver o tutorial guiado**.')
  }
]

const noCelular = (): PassoDoPasseio[] => [
  {
    alvo: 'inicio',
    tela: 'inicio',
    titulo: t('Início'),
    texto: t('É a primeira tela. Mostra o último jogo, os favoritos e o que falta pouco para completar. Toque em um jogo para abrir a página dele.')
  },
  {
    alvo: 'atualizar',
    tela: 'inicio',
    titulo: t('Atualizar'),
    texto: t('Busca de novo os seus jogos e as horas jogadas na Steam.')
  },
  {
    alvo: 'relatar-bug',
    tela: 'inicio',
    titulo: t('Relatar bug'),
    texto: t('Algo não funcionou? Conte aqui, de qualquer tela. A administração recebe e resolve primeiro o que é mais grave e afeta mais gente.')
  },
  {
    alvo: 'biblioteca',
    tela: 'biblioteca',
    titulo: t('Biblioteca'),
    texto: t('Os jogos da sua conta da Steam e os instalados neste celular. Toque em um para ver preços, análises e conquistas.')
  },
  {
    alvo: 'busca',
    tela: 'biblioteca',
    titulo: t('Buscar jogos'),
    texto: t('Acha um jogo seu ou da loja da Steam. Ao lado você escolhe a ordem, e embaixo ficam os filtros.')
  },
  {
    alvo: 'servidores',
    tela: 'servidores',
    titulo: t('Servidores'),
    texto: t('Um servidor reúne a galera em canais de texto e de voz. Os seus aparecem aqui.')
  },
  {
    alvo: 'adicionar-servidor',
    tela: 'servidores',
    titulo: t('Adicionar servidor'),
    texto: t('Crie um servidor seu ou entre em um com o código ou o link do convite.')
  },
  {
    alvo: 'guard',
    tela: 'guard',
    titulo: 'Kymera Guard',
    texto: t('Protege a sua conta. Quando alguém entra nela, este celular pergunta se é você.')
  },
  {
    alvo: 'amigos',
    tela: 'amigos',
    titulo: t('Amigos'),
    texto: t('Mostra quem está online e o que cada um está jogando. Toque em um amigo para conversar, ligar e transmitir a tela.')
  },
  {
    alvo: 'adicionar-amigo',
    tela: 'amigos',
    titulo: t('Adicionar amigo'),
    texto: t('Passe o seu código para um amigo ou digite o código dele.')
  },
  {
    alvo: 'atalhos-sociais',
    tela: 'amigos',
    titulo: t('Partidas e jogos em comum'),
    texto: t('**Partidas** marca o dia e a hora de jogar com os amigos. **Jogos em comum** mostra o que vocês têm para jogar juntos.')
  },
  {
    alvo: 'perfil',
    tela: 'perfil',
    titulo: t('Perfil'),
    texto: t('A sua página, com nível, horas, backlog e vitrine de conquistas. É o que os seus amigos veem.')
  },
  {
    alvo: 'editar-perfil',
    tela: 'perfil',
    titulo: t('Editar perfil'),
    texto: t('Troca o nome, a foto, a capa, a descrição e as suas redes sociais.')
  },
  {
    alvo: 'configuracoes',
    tela: 'perfil',
    titulo: t('Configurações'),
    texto: t('Conta e segurança, privacidade, notificações, voz e vídeo, idioma e as outras opções do Kymera.')
  },
  {
    alvo: 'backlog',
    tela: 'perfil',
    titulo: t('Backlog de jogos'),
    texto: t('Anote o que você quer jogar, está jogando ou já zerou, e escreva o que achou.')
  },
  {
    alvo: 'saves',
    tela: 'perfil',
    titulo: t('Saves na nuvem'),
    texto: t('As cópias dos saves que o Kymera do computador guardou no seu Google Drive.')
  },
  {
    alvo: 'conquistas',
    tela: 'perfil',
    titulo: t('Conquistas e RetroAchievements'),
    texto: t('Tudo o que você já conquistou, o que falta em cada jogo e a sua conta do RetroAchievements.')
  },
  {
    alvo: 'ajuda',
    tela: 'perfil',
    titulo: t('Ajuda e tutoriais'),
    texto: t('Tem o passo a passo de cada função e as dúvidas mais comuns. Para rever este tutorial, abra esta tela e escolha **Ver o tutorial guiado**.')
  }
]

/** Os passos do tutorial guiado, na ordem. Cada aparelho tem os botões dele. */
export const passosDoPasseio = (celular: boolean): PassoDoPasseio[] => [comeco(), ...(celular ? noCelular() : noComputador())]
