# Project Chess

Treinador individual em português para estudar partidas **encerradas**. Projeto independente, sem afiliação com Chess.com ou Lichess.

[Abrir a versão hospedada do Project Chess](https://project-chess.gabrieldrvianna.workers.dev)

## Executar localmente

Use Node.js 24.4 ou superior e npm. Na raiz, execute `npm ci` e `npm run dev`. Abra [127.0.0.1:3000](http://127.0.0.1:3000). Para produção local, rode `npm run build` e `npm start`. Não são necessárias chaves para o modo local. Valide com `npm run lint`, `npm run typecheck` e `npm test`.

Entre com seu e-mail e senha do Project Chess para acessar os estudos. No cadastro, você pode indicar seus nomes públicos no Chess.com e no Lichess. Abra **Meu perfil** pelo avatar para editar nome e foto, gerenciar vínculos e consultar os ratings públicos por modalidade. Quem já estudou como visitante pode fazer o cadastro no mesmo navegador para manter os registros. A base SQLite em `.chess/` requer disco persistente e fica fora do Git. Veja [persistência e Supabase](docs/storage.md) para configurar outra instalação com Postgres e RLS.

## Decisões

Next.js 16 App Router e TypeScript compartilham os tipos entre navegador e rotas do servidor. A navegação por fragmento mantém o estado da sessão e permite voltar a uma posição sem recarregar a aplicação. A API armazena registros individuais por usuário, coleção e chave em lotes atômicos. SQLite dá acesso imediato sem provisionamento. O modo Supabase é opcional, sem migração automática dos perfis locais. A conta local não verifica posse do e-mail.

A paleta usa pinho, marfim e ocre. A mesma hierarquia de título, ação e conteúdo acompanha o usuário do plano semanal até a posição estudada. O tabuleiro sálvia tem peças, setas e ilustrações vetoriais originais. CSS com variáveis de tema mantém os estilos locais e evita um segundo sistema de componentes. DM Sans via Fontsource (OFL), ícones Lucide (ISC), regras chess.js (BSD-2-Clause).

## Importação

Em **Partidas → Importar**, escolha o nome público no Chess.com ou no Lichess. Cada ação carrega uma página. Use **Sincronizar** para continuar ou consultar jogos recentes e **Mais antigas** para retroceder. A origem pode atrasar a publicação. Se ela solicitar uma pausa, espere o intervalo exibido. Consulte os [contratos e limites](docs/providers.md).

Também é possível enviar um PGN ou colar até 40 partidas por lote, 768 KiB no total, até 96 KiB por jogo. Escolha a cor antes de enviar e corrija em **Notas e arquivo original** se necessário. Só use jogos encerrados com o marcador de resultado. Um arquivo local não comprova o encerramento na plataforma. A revisão permite girar o tabuleiro, usar as setas fora dele, escolher um lance SAN e explorar variantes sem alterar o arquivo.

Com o servidor ativo e Chrome instalado, `node tests/flow.mjs` usa uma sessão descartável para testar o fluxo. `CHESSCOM_HANDLE=nome LICHESS_HANDLE=nome node tests/online.mjs` acessa as APIs reais duas vezes com os nomes informados. Para capturas, use `node tests/screens.mjs today review/example/5 train games/import settings`.

## Análise local

Stockfish.js **19.0.2** Lite single-thread (NNUE nn-61e7af4bb97d, hash UCI de 16 MiB). Os scripts predev e prebuild verificam os SHA-256 em [scripts/engine.mjs](scripts/engine.mjs) e servem o Worker e WASM inalterados de node_modules. O navegador só baixa o motor ao usá-lo. Stockfish.js © 2026 Chess.com LLC, Nathan Rugg e colaboradores, baseado em Stockfish de T. Romstad, M. Costalba, J. Kiiski, G. Linscott e colaboradores, rede de Chris Bao. [Fonte correspondente e instruções de compilação](https://github.com/nmrugg/stockfish.js/tree/6ab3d63f7fe06d609b113f1caff2eac039542843) e [GPLv3](https://github.com/nmrugg/stockfish.js/blob/6ab3d63f7fe06d609b113f1caff2eac039542843/Copying.txt), também servida em /engine/GPL.txt. Ao redistribuir o motor, mantenha avisos, termos e acesso à fonte correspondente.

Cada busca recebe a posição inicial e o histórico. Rápida, Completa e Profunda usam 100, 360 e 1400 ms por busca com 2, 3 e 4 variantes respectivamente. Se o lance jogado não constar entre as opções, o motor avalia separadamente com searchmoves. A interface guarda cada posição concluída e permite pausar, retomar após recarga e criar novas análises. O processamento depende da aba e pode ser suspenso em segundo plano. As análises do navegador são evidências privadas, sem autoridade sobre ratings oficiais.

Na revisão, **Ver melhor lance** mostra a seta e o lance que o Stockfish recomenda. Ao revisar um lance da partida, a seta parte da posição anterior a ele. Jogue no tabuleiro para testar uma linha e receber a classificação, avaliação e explicação de cada lance da variante. **Voltar à partida** retorna ao lance original. O motor calcula as variantes no navegador e a revisão salva continua associada à partida original.

Em expectation-v1, E = 1 / (1 + exp(−cp/250)) do ponto de vista de quem joga. Mates valem 0 ou 1 conforme o lado. A perda é max(0, E da melhor linha − E do lance). Precisão própria = 100 × (1 − média das perdas). O gráfico mostra E das brancas. Lances forçados e inconclusivos são excluídos. Veja [regras de comparação e classificação](src/domain/review.ts). A escala é heurística. O orçamento rápido serve de triagem, aprofunde momentos importantes.

## Evolução

Selecione o perfil, origem, ritmo, período e preset. A série usa ratings observados por jogo, sem misturar modalidades. A última análise completa compatível por partida alimenta as médias. Os exemplos apontam para o lance. Aberturas contam decisões na abertura, a dimensão de tempo conta decisões sob pressão apenas quando há relógio e controle simples. Os limites de 20 e 100 observações descrevem o tamanho da amostra, sem inferência estatística de domínio.

## Treinar

As decisões do próprio lado com perda acima de 15 pontos percentuais e comparação confiável geram até cinco posições distintas por jogo. A solução inclui variantes próximas e uma nova busca compara lances legais fora da lista. O treino usa o motor local, sem IA externa. O plano em **Aprender** admite 5–60 minutos disponíveis e estima dois minutos por posição, limitado ao material disponível. É possível excluir tarefas antes de começar e pular durante a sessão.

O algoritmo intervals-v1 usa 1, 3, 7, 14, 30 e 60 dias de 24 horas. Erros e ajuda reiniciam em um dia, com uma repetição adicional no fim da sessão em caso de erro. Fácil avança uma etapa extra e Difícil reduz o intervalo. Horários ficam em UTC e o dia aparece no fuso local.

## Material de estudo

As lições, exemplos e comentários de abertura foram escritos para este projeto. As linhas ilustram conceitos e escolhas pessoais, sem classificar todo desvio como erro. As ideias do repertório e as linhas salvas aparecem no plano diário ao lado das revisões e problemas das próprias partidas. O plano combina vencimento, frequência de erros, nível e tema escolhido. Uma sessão já iniciada preserva sua sequência.

Em **Aprender → Repertório**, a biblioteca tem 25 linhas comentadas e três partidas clássicas. O **Catálogo ECO** oferece 3.865 linhas pesquisáveis dos 500 códigos ECO, com a opção de salvar a sequência no repertório. A base de nomes e lances está em `public/chess-openings.json` e foi extraída dos volumes A a E da revisão `468fab651fdf9d85683f1536b60a90c069b45c32`, publicada sob CC0. As três partidas clássicas usam os registros históricos de lances, com comentários escritos para o Project Chess. [Catálogo de aberturas do Lichess](https://github.com/lichess-org/chess-openings/tree/468fab651fdf9d85683f1536b60a90c069b45c32) · [Registros das partidas clássicas](https://szachmaty.pl/en/famous-chess-games/)

Em **Aprender → Meus estudos**, crie coleções, monte uma sequência ou carregue FEN e PGN de estudo. A revisão também oferece **Salvar posição**. Uma linha com lances vira cartão de memória para reproduzir o primeiro lance escolhido. Os estudos manuais ficam separados do histórico competitivo e não recebem sugestões do motor. Em **Trilhas e finais**, o adversário local só joga em posições próprias do curso. A prática com motor usa busca limitada, sem garantia de jogo perfeito.

Os scripts de navegador usam uma sessão nova e gravam capturas apenas em /tmp. Rode `node tests/study.mjs` para testar estudo por toque, resolução, retomada e diário, ou `node tests/account.mjs` para testar uma conta local descartável. Use este último somente no modo SQLite, sem serviços de e-mail. Para o teste com PGN próprio, use `PGN_PATH=/caminho/partida.pgn SIDE=b node tests/flow.mjs` com uma partida encerrada em que o lado escolhido tenha um erro claro que gere exercício.

## Professor contextual

Disponível para partidas com análise concluída e decisões verificáveis. Sem modelo, usa as evidências do Stockfish, identifica o foco da pergunta e oferece comparação, resposta ou treino. Não é um chat geral. A conversa conserva até 16 interações por decisão no perfil e permite exclusão.

Para orientação opcional por IA, execute [Ollama](https://docs.ollama.com/api/chat) com um modelo **local** que aceite [saídas estruturadas](https://docs.ollama.com/capabilities/structured-outputs) na mesma máquina do Next.js. Configure `OLLAMA_MODEL` em `.env.local`, reinicie e marque o consentimento no Professor. Use apenas modelos já disponíveis localmente e desative recursos de nuvem no Ollama. O servidor usa 127.0.0.1:11434, não instala modelos e não utiliza créditos de API. Considere o uso de CPU e memória do modelo escolhido.

O modelo recebe pergunta, nível, posição, tema, explicação e variantes, sem nomes nem PGN inteiro. A IA escolhe o foco, um prefixo de variante e uma pergunta de reflexão. O servidor reconstrói a evidência e valida a linha antes de responder. O modelo não gera avaliações. Há limite de 190 tokens de saída, 20 s e 4 chamadas por minuto por usuário e processo (ajuste `COACH_PER_MINUTE`, máximo 20). O cache temporário de orientações dura até dez minutos, sem texto da pergunta na chave. A falta de confirmação aciona a explicação local.

## PWA e instalação pessoal

Os sons do tabuleiro usam WAV PCM com o silêncio inicial aparado. Os arquivos MP3 originais ficam em `src/components/audio/` junto das versões usadas na reprodução e no cache offline.

Para usar a versão instalável, rode `npm ci`, `npm run build` e `npm start`. Abra a página em localhost, 127.0.0.1 ou HTTPS e escolha a opção de instalação ou de adicionar à tela de início no navegador compatível. Aguarde o primeiro carregamento com conexão. O service worker é ativado apenas na versão de produção.

Sem rede, abra **Lições offline** pelo aviso ou recarregue a página inicial. As 11 lições públicas permitem mover peças e receber dicas. As tentativas offline são descartadas. **Tentar reconectar** volta ao aplicativo. O service worker guarda somente arquivos públicos em `/offline/`. Perfil, conversas, análises e partidas dependem de acesso ao servidor. Para validar as duas formas de entrar e sair do modo offline, use `BASE_URL=http://127.0.0.1:3000 node tests/offline.mjs` com o Chrome instalado.

### Hospedagem de baixo custo

1. A opção mais simples é executar na própria máquina, com SQLite e sem serviço pago. Para acesso privado em outro aparelho, use um servidor com Node.js, disco persistente e acesso restrito. Não use SQLite em armazenamento efêmero.
2. Configure `CHESS_DB_PATH` como caminho absoluto para o arquivo em um diretório privado e persistente fora da pasta da versão. Como alternativa, configure [Supabase e RLS](docs/storage.md) em um projeto dedicado. Confira [preços e quotas](https://supabase.com/pricing) antes de ativar recursos. Guarde variáveis no servidor e mantenha arquivos de ambiente fora do Git.
3. No servidor, instale com `npm ci` incluindo dependências de desenvolvimento, compile com `npm run build` e execute `npm start` em um único processo. Os scripts geram os arquivos públicos da PWA e do motor. Mantenha a pasta `public` ao lado de `.next` e das dependências. Os limites de sincronização e IA são por processo.
4. Para acesso remoto, defina `CHESS_PUBLIC_ORIGIN` com a origem HTTPS exata. Use proxy reverso com TLS para 127.0.0.1:3000, preservando o Host e a origem. Restrinja o acesso, limite requisições e evite cache intermediário de `/api/`. Não registre cookies, PGNs ou mensagens em logs. Mantenha a porta do Ollama privada.
5. Antes de atualizar, guarde a versão anterior e um backup consistente do banco. Use a operação de backup do SQLite ou copie a base com o servidor parado. Verifique login, importação e retomada após reinício. Se a atualização falhar, volte à versão anterior e teste a restauração em uma cópia separada.

### Limites da análise

A busca pode ser repetida uma vez se o motor não confirmar a variante principal. **Aprofundar lance** guarda a busca separada e permite alternar entre ela e a original. A precisão e o gráfico mantêm a configuração de origem. Um exercício já praticado permanece no calendário após nova análise se sua posição, cor e solução continuarem válidas. A leitura inicial traz o histórico do perfil em páginas e o mantém em memória. Para acervos grandes, acompanhe tempo de abertura e memória do navegador.

### Cloudflare Workers

O OpenNext empacota as rotas do Next.js para Workers. O build mantém a PWA e o Stockfish em Workers Static Assets, com a análise executada no navegador. O Worker usa Supabase para autenticação e dados. SQLite e o Ollama continuam disponíveis na instalação local. [Documentação do adaptador](https://developers.cloudflare.com/workers/framework-guides/web-apps/opennext/)

1. Crie um projeto dedicado e siga a [configuração do Supabase](docs/storage.md). Aplique a migração, habilite entrada anônima e mantenha a confirmação de e-mail. O SMTP padrão do Supabase serve apenas aos endereços da equipe e tem limites de envio. [Configuração de SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
2. Instale com `npm ci`, autorize o Wrangler com `npx wrangler login` e execute `npm run build:cloudflare`. Para testar no runtime do Worker, guarde os valores de `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` no arquivo local ignorado `.dev.vars` e rode `npm run preview:cloudflare`.
3. Para publicar, use `npm run deploy:cloudflare -- --secrets-file /caminho/privado/worker.json`. Esse arquivo JSON deve conter os três valores do Supabase e, se a URL já for conhecida, `CHESS_PUBLIC_ORIGIN`. Mantenha o arquivo fora do repositório. O Wrangler guarda os valores como secrets do Worker. Depois de obter a URL HTTPS, configure `CHESS_PUBLIC_ORIGIN` e o Site URL no Supabase Auth com a mesma origem.
4. No endereço publicado, verifique a entrada, a gravação após recarregar, a importação de PGN e a análise. O plano gratuito do Workers limita o tempo de CPU por requisição. A validação de importações grandes pode atingir esse limite. Em caso de regressão numa atualização, use `npx wrangler rollback` para voltar a uma versão anterior do Worker e preserve o banco. [Limites do Workers](https://developers.cloudflare.com/workers/platform/limits/)

Na instalação hospedada, as chaves do Supabase ficam nos segredos do Worker. Para atualizar essa instalação, rode `npm run build:cloudflare` e `npm run deploy:cloudflare -- --keep-vars`, preservando a origem HTTPS e a URL do Supabase configuradas na Cloudflare.
