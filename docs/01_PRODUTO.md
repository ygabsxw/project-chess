# Project Chess — visão do produto
Versão inicial da especificação | nome provisório

## Proposta
Um personal chess coach que transforma partidas terminadas do Chess.com e Lichess em treinamento personalizado. Em vez de apenas visualizar erros, o usuário entende por que errou, pratica a mesma posição, aprende conceitos e acompanha o progresso. Inicialmente para uso pessoal, mas preparado para múltiplos usuários. Web responsiva instalável como PWA; aplicativo nativo é opcional no futuro. Priorizar custo zero/baixo e dados reais.

## Jornada principal
1. Criar conta local e vincular um ou mais nomes públicos das plataformas, sem solicitar senhas dessas contas.
2. Importar partidas encerradas e apresentar o histórico imediatamente, com sincronização incremental e origem identificada.
3. Selecionar partida ou processar fila de análise com Stockfish; exibir status parcial e completar a revisão.
4. Apresentar resumo: resultado, precisão própria, erros críticos, alternativas, gráfico de avaliação e explicações.
5. Converter posições relevantes em treinos personalizados.
6. Atualizar perfil, repertório, metas e sugestão de sessão do dia com base nas evidências.
7. Revisar erros antigos com repetição espaçada; identificar se o padrão reaparece em partidas novas.

## Navegação proposta
- Hoje: plano da sessão, último jogo, progresso da semana, recomendações acionáveis.
- Partidas: histórico, filtros, importação e revisão interativa.
- Aprender: trilhas, exercícios, repertório, finais e estudos.
- Evolução: rating, precisão, consistência, skills e metas.
- Treinador: conversa com contexto de partida ou estudo, quando configurado.
- Configurações: perfis vinculados, idioma, política de análise, privacidade, exportação, exclusão.

## Escopo funcional
### Dashboard e evolução
- Rating separado por plataforma e modalidade (bullet/blitz/rapid/classical/daily quando aplicável). Jamais combinar escalas como se fossem equivalentes; não recalcular o rating oficial. Distinguir snapshot importado de rating por jogo, não inferir rating anterior indisponível.
- Gráficos temporais; máximos e tendências observados; volume; vitórias/empates/derrotas; cor; força do adversário; abertura, modalidade e período. Denominadores e amostras visíveis. UTC no armazenamento e timezone do usuário na apresentação.
- Precisão, erros por 100 meios-lances próprios, perda de expectativa média; fases da partida, evolução por abertura e aproveitamento de vantagem. Comparações somente de amostras compatíveis e da mesma versão de métrica.
- Metas de rating e hábitos, sem prometer que o usuário atingirá determinada meta.
- Página Hoje mostra a próxima ação recomendada, não uma parede de métricas.

### Partidas
- Importar Chess.com/Lichess nos limites oficiais, permitir PGN local como fallback e estudos manuais.
- Filtros por origem, resultado, cor, data, modalidade, abertura, adversário e status de análise. Paginação, busca, favoritos, tags, notas.
- Replay com teclado/touch, orientação, numeração SAN, variantes, melhor lance, eval bar, gráfico interativo, navegação pelos momentos críticos, relógios quando fornecidos. Exportar PGN original e PGN anotado independentemente.
- Resumo antes dos detalhes: pontos positivos, erros mais prejudiciais, qualidade por fase, sugestão de exercício; revisão guiada opcional e modo exploração livre. A classificação é própria, não a métrica Game Review. Nunca prometer equivalência numérica.

### Aprendizagem
- Aberturas: repertório pessoal com brancas/pretas; linhas principais e alternativas, explicações estratégicas, transposições, testes de memória, erros reais versus linha escolhida. Não afirmar que um desvio é um erro se for jogável. Escolha de preferência conforme estilo e amostra, não imposição de "melhor abertura".
- Táticas: problemas provenientes de partidas do usuário, exercícios curados/licenciados e originais; temas como garfo, cravada, descoberta, mate, peças indefesas, defesa. Dificuldade ajustável, dicas graduais e replay.
- Finais: oposição, quadrado do peão, rei e peão, mates básicos, torres; prática interativa com adversário local e objetivos claros; tablebase opcional para posições elegíveis.
- Estratégia: desenvolvimento, segurança do rei, centro, estruturas de peões, coordenação, trocas, planos de meio-jogo; use posições concretas e alternativas verificáveis.
- Estudos: coleções pessoais de posições, anotações, exportação PGN, flashcards e linhas; conteúdo original e fontes/licenças documentadas.
- Professor: perguntas contextualizadas, explica o raciocínio e propõe treino. Motor fundamenta avaliação, IA comunica sem substituir engine e sem jogar partidas externas.
- Sessão adaptativa diária com duração escolhida (5–60 min), prioridades revisáveis, exercícios vencidos, ênfase em dificuldades e variedade. A experiência se mantém útil sem API de IA.
- Gamificação opcional: metas, consistência, conquistas discretas; nada que desincentive pausas ou induza jogatina excessiva.

## Perfis de competência
Aberturas, tática, estratégia, defesa, finais e tempo. Cada dimensão possui evidência objetiva, período, quantidade de exemplos e grau de confiança; estados "ainda sem dados" e "amostra pequena". Não transformar heurísticas em diagnósticos definitivos. Separar melhoria de treino e melhoria em partidas reais.

## Prioridades
P0: integração, histórico, replay, análise própria, dashboard mínimo e treino dos erros. P1: repertório, repetição espaçada, plano diário, evidências de evolução, IA opcional. P2: finais avançados/tablebase, importação em lote configurável, criação de estudos, visualização cega, desafios de grandes mestres com conteúdo permitido, comparação de estilos, PWA offline parcial. P2 nunca bloqueia P0/P1.

## Limites e ética
Sem engine, dicas, notificações de lances ou coach durante partidas competitivas em andamento; detectar status terminado e rejeitar jogos ativos. Nada de overlay, extensão de trapaça ou automação de partidas externas. Sem scrape de recursos pagos. Limitar dados a fontes permitidas e contas vinculadas; atribuir origem. Não apresentar demo como histórico verdadeiro. Avaliar compromissos de licenças antes de distribuição.

## Indicadores para validar valor
- Primeira partida importada, analisada e revisada sem configuração técnica.
- Usuário consegue explicar a mudança de plano em um momento crítico.
- Posição da própria partida gera exercício resolvível.
- Sessões futuras mostram revisão e transferência da habilidade, em vez de apenas contagem de repetições.
- Controle de custo, latência e qualidade mensuráveis, sem prometer capacidades antes da implementação.
