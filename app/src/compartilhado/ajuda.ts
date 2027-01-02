import { t } from './idioma'

/** Para onde o botão no fim de um tutorial leva. Cada aplicativo sabe abrir os seus. */
export type DestinoDaAjuda = 'biblioteca' | 'amigos' | 'novo-servidor' | 'partidas' | 'conquistas' | 'saves' | 'perfil' | 'backlog' | 'conta' | 'privacidade' | 'atividade' | 'overlay' | 'atalhos'

/** Nos textos, o que está entre `**` é o nome de um botão ou de uma tela, e um teste confere se ele existe. */
export interface Tutorial {
  id: string
  titulo: string
  passos: string[]
  destino: DestinoDaAjuda
}

export interface Pergunta {
  pergunta: string
  resposta: string
}

export interface GrupoDePerguntas {
  nome: string
  perguntas: Pergunta[]
}

/** Os passos de cada aparelho são diferentes, porque os botões ficam em outros lugares. */
export function tutoriais(celular: boolean): Tutorial[] {
  return [
    {
      id: 'jogos',
      titulo: t('Trazer os seus jogos'),
      destino: 'biblioteca',
      passos: celular
        ? [
            t('Entre com a Steam. Se você entrou de outra forma, abra **Configurações**, **Conta**, e ligue a Steam em **Formas de entrar**.'),
            t('Abra a **Biblioteca**. Os jogos da sua conta da Steam aparecem sozinhos.'),
            t('Toque em um jogo para ver preços, análises e conquistas. Os jogos do computador só abrem nele. No celular, o Kymera abre os que você instalou pela Play Store.')
          ]
        : [
            t('Abra a **Biblioteca** e clique em **Adicionar jogo**.'),
            t('Para trazer de uma vez os jogos instalados da Steam, da Epic, da GOG e do Battle.net, escolha **Importar de outro launcher**. No Linux, só os da Steam e do Battle.net são achados assim.'),
            t('Para qualquer outro jogo, escolha **Jogo do PC** e aponte o arquivo que abre o jogo ou a pasta em que ele está.'),
            t('Clique em **Jogar** para abrir. Os jogos da Steam que você ainda não instalou aparecem quando a Steam está ligada à sua conta, em **Configurações**, **Conta**.')
          ]
    },
    {
      id: 'amigos',
      titulo: t('Adicionar um amigo'),
      destino: 'amigos',
      passos: [
        celular
          ? t('Abra **Amigos** e toque no ícone de pessoa com um +, no alto da tela.')
          : t('Na coluna **Amigos**, à direita, clique no ícone de pessoa com um +. Se a coluna estiver fechada, clique em **Mostrar amigos**.'),
        t('Passe o seu código para o seu amigo, ou digite o código dele e escolha **Enviar pedido**.'),
        t('Quem recebe o pedido escolhe **Aceitar**. Depois disso, vocês podem conversar, ligar e ver o perfil um do outro.')
      ]
    },
    {
      id: 'chamada',
      titulo: t('Ligar e transmitir a tela'),
      destino: 'amigos',
      passos: [
        celular
          ? t('Em **Amigos**, abra a conversa e toque no telefone, no alto.')
          : t('Em **Social**, abra a conversa e clique no telefone, no alto.'),
        t('Na chamada, os botões de baixo ligam o microfone, a câmera e os efeitos sonoros.'),
        celular
          ? t('Toque em **Transmitir a tela** e confirme no aviso do Android. O som dos jogos do celular não vai junto.')
          : t('Clique em **Transmitir a tela**, escolha a tela ou a janela e, se quiser, deixe ligado **Com o som do computador**.'),
        t('Para ver a tela de outra pessoa, use **Ver tela**. O **Modo teatro** deixa a transmissão maior.')
      ]
    },
    {
      id: 'servidor',
      titulo: t('Criar um servidor para a galera'),
      destino: 'novo-servidor',
      passos: [
        celular
          ? t('Abra **Servidores** e toque em **Adicionar servidor**.')
          : t('Clique no +, na barra da esquerda, para **Adicionar servidor**.'),
        t('Escolha **Criar novo**, dê um nome e escolha o símbolo e a cor. Se você recebeu um convite, escolha **Usar convite**.'),
        t('Abra as opções ao lado do nome do servidor. Em **Convidar pessoas**, crie um convite e mande o link.'),
        t('Em **Criar canal**, faça canais de texto para conversar e canais de voz para jogar falando. Cada sala de voz leva até 8 pessoas.')
      ]
    },
    {
      id: 'cargos',
      titulo: t('Montar os cargos do servidor'),
      destino: 'novo-servidor',
      passos: [
        t('Abra as opções ao lado do nome do servidor e escolha **Configurações do servidor**.'),
        t('Em **Visão geral**, envie o ícone e o banner.'),
        t('Em **Cargos**, use **Criar cargo**. Dê um nome e uma cor, e ligue o que esse cargo pode fazer.'),
        t('Na mesma tela, em **Quem tem este cargo**, marque as pessoas. Quem tem um cargo mais alto manda em quem tem os de baixo.'),
        t('Para um canal só de alguns cargos, abra as opções do canal, **Configurar canal**, e ligue **Canal privado**. Em **Permissões**, escolha quem vê.')
      ]
    },
    {
      id: 'mensagens',
      titulo: t('Responder, mencionar e fazer enquetes'),
      destino: 'novo-servidor',
      passos: [
        celular
          ? t('Toque em uma mensagem para ver o que dá para fazer com ela: reagir, **Responder**, **Editar** uma sua ou apagar.')
          : t('Passe o mouse em uma mensagem para ver o que dá para fazer com ela: reagir, **Responder**, **Editar** uma sua ou apagar.'),
        t('Em um canal, escreva @ e escolha uma pessoa ou um cargo. Quem for chamado recebe um aviso, e o canal mostra um número com @.'),
        t('Ao lado do campo de mensagem, **Criar enquete** faz uma pergunta com até 10 respostas. Todos do canal veem quem votou.'),
        t('Quem cuida do servidor pode usar **Marcar para apagar várias** em uma mensagem e apagar até 100 de uma vez.')
      ]
    },
    {
      id: 'comandos',
      titulo: t('Formatar textos e usar comandos'),
      destino: 'novo-servidor',
      passos: [
        t('Selecione um trecho do que você escreveu. Aparecem os botões **Negrito**, **Itálico**, **Sublinhado**, **Riscado** e outros.'),
        t('As marcas do Discord também valem: # no começo da linha faz um título, - faz uma lista e > faz uma citação.'),
        t('Escreva / no campo vazio para ver os comandos, como /gif, /enquete e /apelido. Quem cuida do servidor também tem /limpar, /castigo, /expulsar e /banir.'),
        t('Em **Buscar mensagens**, escolha **Em todos os canais** para procurar no servidor inteiro.')
      ]
    },
    {
      id: 'partida',
      titulo: t('Marcar uma partida'),
      destino: 'partidas',
      passos: [
        celular
          ? t('Abra **Amigos** e toque em **Partidas**.')
          : t('Abra **Social** e clique em **Partidas**.'),
        t('Em **Criar partida**, escolha o jogo, a data, o horário e as vagas.'),
        t('Convide amigos ou publique em um canal de um servidor. Quem quiser ir escolhe **Participar**.'),
        t('Não sabe o que jogar? **Jogos em comum** mostra o que vocês têm, se cada um escolheu compartilhar.')
      ]
    },
    {
      id: 'saves',
      titulo: t('Guardar os saves na nuvem'),
      destino: 'saves',
      passos: celular
        ? [
            t('No computador, abra **Saves** e ligue o Google Drive. É lá que as cópias são feitas e restauradas.'),
            t('No celular, abra **Perfil**, **Saves na nuvem**, e ligue a mesma conta do Google.'),
            t('Aqui você vê e apaga as cópias. O Android não deixa o Kymera mexer nos arquivos dos jogos.')
          ]
        : [
            t('Abra **Saves** e clique em **Ligar o Google Drive**. As cópias ficam no seu Drive, e o Kymera só enxerga os arquivos que ele criou.'),
            t('Deixe marcado **Guardar quando um jogo fechar**. Com o Kymera aberto, cada partida gera uma cópia nova.'),
            t('Se um jogo aparecer em **Diga onde o save fica**, clique em **Escolher pasta** e mostre a pasta do save.'),
            t('Para voltar no tempo ou continuar em outro computador, abra o **Histórico** do jogo e use **Restaurar**. O save atual é guardado antes da troca.')
          ]
    },
    {
      id: 'conquistas',
      titulo: t('Acompanhar conquistas e nível'),
      destino: 'conquistas',
      passos: [
        t('Com a Steam ligada à sua conta, as conquistas dela aparecem aos poucos.'),
        t('Os jogos de fora da Steam têm conquistas do próprio Kymera, pelo tempo jogado no computador.'),
        celular
          ? t('Em **Perfil**, abra **Conquistas e RetroAchievements** para ver todas e ligar a sua conta do RetroAchievements.')
          : t('Em **Conquistas**, veja todas e ligue a sua conta do RetroAchievements, se tiver uma.'),
        t('Cada conquista vale 100 XP e cada hora jogada, 50. O nível aparece no seu perfil.')
      ]
    },
    {
      id: 'preco',
      titulo: t('Receber um aviso de preço'),
      destino: 'biblioteca',
      passos: [
        celular
          ? t('Na **Biblioteca**, procure o jogo pelo nome. Os que você não tem aparecem embaixo, em uma lista da loja da Steam.')
          : t('Procure o jogo no campo **Buscar jogos**, no alto da janela. Os que você não tem aparecem embaixo, em uma lista da loja da Steam.'),
        t('Abra o jogo e escolha **Onde comprar**.'),
        t('Em **Criar alerta**, escreva quanto você quer pagar.'),
        celular
          ? t('Quando o preço na Steam chegar nesse valor, o aviso aparece no **Início**. O Kymera precisa estar aberto para conferir.')
          : t('Quando o preço na Steam chegar nesse valor, o aviso aparece em **Avisos**, no sino. O Kymera precisa estar aberto para conferir.')
      ]
    },
    {
      id: 'backlog',
      titulo: t('Anotar o que você joga'),
      destino: 'backlog',
      passos: [
        celular
          ? t('Abra **Perfil**, **Backlog de jogos**, e toque em **Registrar jogo**.')
          : t('Abra o seu **Perfil**, vá em **Backlog** e clique em **Registrar jogo**.'),
        t('Escolha o jogo e a situação, como **Quero jogar**, **Zerei** ou **Platinei**. Se quiser, escreva o que achou.'),
        t('Seus amigos podem ler. Para esconder, abra **Configurações**, **Dados e privacidade**.')
      ]
    },
    {
      id: 'perfil',
      titulo: t('Deixar o perfil com a sua cara'),
      destino: 'perfil',
      passos: [
        celular
          ? t('Abra **Perfil** e toque no lápis, no alto, para **Editar perfil**.')
          : t('Clique no seu nome, no alto da janela, e depois em **Editar perfil**.'),
        t('Troque a foto, o nome, a descrição, as redes sociais e o jogo da capa.'),
        t('Escolha o que aparece para os amigos em **Configurações**, **Dados e privacidade**.')
      ]
    },
    ...(celular
      ? [
          {
            id: 'jogo-no-celular',
            titulo: t('Mostrar o que você joga no celular'),
            destino: 'atividade' as const,
            passos: [
              t('Abra **Configurações**, **Atividade**, e ligue **Mostrar o jogo aberto no celular**.'),
              t('O Android pede o acesso ao uso. Escolha o Kymera na lista e permita.'),
              t('Seus amigos veem só o nome de jogos da Play Store, nunca o de outros aplicativos.')
            ]
          }
        ]
      : [
          {
            id: 'overlay',
            titulo: t('Usar o overlay durante o jogo'),
            destino: 'overlay' as const,
            passos: [
              t('Com um jogo aberto, aperte Ctrl + Shift + O. O painel mostra a chamada, as mensagens, as conquistas e o desempenho por cima do jogo.'),
              t('Para deixar algo sempre à vista, use **Fixar no jogo**.'),
              t('Em **Configurações**, **Overlay**, mude o atalho e as posições. **Experimentar agora** mostra como fica sem abrir um jogo.')
            ]
          },
          {
            id: 'atalhos',
            titulo: t('Usar o Kymera pelo teclado'),
            destino: 'atalhos' as const,
            passos: [
              t('Aperte Ctrl + K e escreva o nome de um canal, servidor, amigo ou jogo para ir direto a ele.'),
              t('Aperte Ctrl + / para ver todos os atalhos, como Alt + ↑ e Alt + ↓ para trocar de canal e Ctrl + Shift + M para o microfone.'),
              t('Em **Configurações**, **Atalhos do teclado**, troque as teclas de um atalho ou desligue os que você não usa.')
            ]
          }
        ]),
    {
      id: 'duas-etapas',
      titulo: t('Proteger a sua conta'),
      destino: 'conta',
      passos: [
        t('Abra **Configurações**, **Conta**, e procure **Verificação em duas etapas**.'),
        celular
          ? t('Para usar o **Kymera Guard**, toque na aba **Guard**, na barra do Kymera, e em **Ligar o Kymera Guard**. Este celular passa a aprovar cada login com um toque e a mostrar um código.')
          : t('Para usar o **Kymera Guard**, abra o Kymera no celular e toque na aba **Guard**. Ele aprova cada login com um toque e mostra um código.'),
        t('O **Aplicativo autenticador**, como o Google Authenticator, também protege bem. O **Código por e-mail** é a opção básica.'),
        t('Guarde os **Códigos reserva** fora do aparelho. Eles abrem a sua conta se você perder o celular ou o e-mail.'),
        t('Ligue também uma segunda opção em **Formas de entrar**, para não depender de uma só.')
      ]
    }
  ]
}

export function perguntas(celular: boolean): GrupoDePerguntas[] {
  return [
    {
      nome: t('Conta e privacidade'),
      perguntas: [
        {
          pergunta: t('O que quer dizer Alpha?'),
          resposta: t('Que o Kymera ainda está em construção. Ele já funciona, mas algumas partes podem falhar ou mudar.')
        },
        {
          pergunta: t('Quem pode usar o Kymera?'),
          resposta: t('Por enquanto, só quem tem 18 anos ou mais.')
        },
        {
          pergunta: t('O Kymera vê a minha senha da Steam ou do Google?'),
          resposta: t('Não. Você digita a senha na página da própria Steam, do Google ou da Epic, e o Kymera só recebe a confirmação de que é você. Por e-mail, não existe senha: chega um código.')
        },
        {
          pergunta: t('Entrei de outra forma e a minha conta apareceu vazia. E agora?'),
          resposta: t('Cada forma de entrar cria uma conta, se não estiver ligada à sua. Entre como antes, abra **Configurações**, **Conta**, e ligue a outra em **Formas de entrar**. Se ela já tiver uma conta, o Kymera oferece **Juntar** as duas.')
        },
        {
          pergunta: t('Quem vê o que eu jogo?'),
          resposta: celular
            ? t('Seus amigos e quem está nos mesmos servidores que você. Para esconder o jogo ou ficar invisível, use o menu ao lado do seu nome no Kymera do computador.')
            : t('Seus amigos e quem está nos mesmos servidores que você. Para mudar, abra a seta ao lado do seu nome, no alto, e escolha **Online, sem mostrar o jogo** ou **Ficar invisível**.')
        },
        {
          pergunta: t('Como bloqueio ou denuncio alguém?'),
          resposta: t('Abra as opções da pessoa, nos três pontos, e escolha **Bloquear** ou **Denunciar**. A pessoa não é avisada, e quem analisa a denúncia é a administração do Kymera. Para desbloquear, abra **Configurações**, **Bloqueios e denúncias**.')
        },
        {
          pergunta: t('Perdi um aparelho. Como saio da conta nele?'),
          resposta: t('Em **Configurações**, **Conta**, use **Sair dos outros aparelhos**. A sua conta continua aberta só neste.')
        },
        {
          pergunta: t('Como apago a minha conta?'),
          resposta: t('Em **Configurações**, **Conta**, use **Apagar minha conta**. Seus dados saem do servidor do Kymera, e não dá para desfazer.')
        }
      ]
    },
    {
      nome: t('Jogos'),
      perguntas: [
        {
          pergunta: t('Por que os meus jogos da Steam não aparecem?'),
          resposta: t('Confira se a Steam está ligada à sua conta, em **Configurações**, **Conta**. Depois, na Steam, abra Editar perfil, Privacidade, e deixe “Detalhes dos jogos” como Público.')
        },
        {
          pergunta: t('O Kymera vende ou fornece jogos?'),
          resposta: t('Não. Ele reúne os jogos que você já tem e mostra onde comprar outros em lojas oficiais.')
        },
        ...(celular
          ? [
              {
                pergunta: t('Dá para jogar os jogos do computador no celular?'),
                resposta: t('Não. No celular, você acompanha a biblioteca, os amigos e as chamadas, e abre os jogos instalados pela Play Store.')
              }
            ]
          : [
              {
                pergunta: t('Como as horas são contadas?'),
                resposta: t('As dos jogos da Steam vêm da própria Steam. Nos outros, o Kymera conta enquanto o jogo e ele estão abertos.')
              },
              {
                pergunta: t('Ocultei um jogo. Como ele volta?'),
                resposta: t('Na **Biblioteca**, clique em **Adicionar jogo**, escolha **Importar de outro launcher** e importe da mesma loja outra vez.')
              },
              {
                pergunta: t('Como abro jogos de Windows no Linux?'),
                resposta: t('Instale o umu-launcher ou o Wine, e o Kymera usa o que encontrar. Para conferir, abra **Configurações**, **Jogos no Linux**.')
              },
              {
                pergunta: t('Por que o overlay não aparece no jogo?'),
                resposta: t('Ele não aparece sobre jogos em tela cheia exclusiva. Nas opções do jogo, escolha “janela sem bordas”.')
              }
            ]),
        {
          pergunta: t('Por que as minhas conquistas demoram a aparecer?'),
          resposta: t('A Steam informa as conquistas aos poucos, alguns jogos de cada vez. Em uma biblioteca grande, a primeira leitura leva mais tempo.')
        }
      ]
    },
    {
      nome: t('Amigos e chamadas'),
      perguntas: [
        {
          pergunta: t('Ninguém me ouve na chamada. O que faço?'),
          resposta: t('Veja se o microfone está ligado nos botões da chamada. Depois, em **Configurações**, **Voz e vídeo**, escolha o aparelho certo e use **Testar microfone**.')
        },
        {
          pergunta: t('Alguém pode descobrir o meu IP?'),
          resposta: t('Amigos em uma chamada com você podem, porque ela vai direto de um aparelho ao outro. Outras pessoas, não. Para esconder também dos amigos, abra **Configurações**, **Dados e privacidade**, e escolha **De todos**.')
        },
        {
          pergunta: t('O convite do servidor não funciona. Por quê?'),
          resposta: t('Ele pode ter vencido, sido cancelado ou ser só para outra pessoa. Peça um novo a quem cuida do servidor.')
        },
        {
          pergunta: t('Como tiro alguém que atrapalha o servidor?'),
          resposta: t('Nas opções da pessoa, na lista de membros, escolha **Pôr de castigo** para ela só ler por um tempo, **Expulsar** para ela sair ou **Banir** para ela não voltar. Só aparece o que o seu cargo permite.')
        },
        {
          pergunta: t('Por que não consigo usar @everyone ou mencionar um cargo?'),
          resposta: t('Um cargo só aparece na lista se estiver ligado **Qualquer pessoa pode mencionar**, nas configurações dele. Para @everyone e @here, o seu cargo precisa de **Mencionar @everyone, @here e todos os cargos**. Nos servidores criados antes da versão 0.59.0, só o dono começa com isso.')
        },
        {
          pergunta: t('Como paro de receber os avisos de @everyone?'),
          resposta: t('Nas opções ao lado do nome do servidor, abra **Notificações do servidor** e ligue **Silenciar @everyone e @here** ou **Silenciar menções de cargos**. Para um canal só, use o sino no alto dele.')
        },
        {
          pergunta: t('Quem mudou isto no servidor?'),
          resposta: t('Em **Configurações do servidor**, o **Registro de auditoria** mostra quem fez cada mudança nos últimos 45 dias. Só o vê quem tem um cargo com essa permissão.')
        }
      ]
    },
    {
      nome: t('Saves e atualizações'),
      perguntas: [
        {
          pergunta: t('O Kymera vê os meus arquivos do Google Drive?'),
          resposta: t('Só os que ele mesmo criou, na pasta “Saves do Kymera”. O resto do seu Drive fica fora do alcance dele.')
        },
        {
          pergunta: t('Como atualizo o Kymera?'),
          resposta: t('Ele procura versões novas sozinho e mostra um botão quando há uma. Para procurar agora, abra **Configurações**, **Sobre e atualizações**.')
        },
        {
          pergunta: t('Achei um erro. Onde aviso?'),
          resposta: t('Toque em **Relatar bug**, o ícone de inseto no alto da tela ou a opção no menu das conversas e dos canais. Conte o que você fez, o que esperava e o que aconteceu. A versão do Kymera e o seu sistema vão junto.')
        }
      ]
    }
  ]
}
