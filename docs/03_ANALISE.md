# Motor de análise e revisão de partidas
## Experiência desejada
Um revisor original com funcionalidades familiares de análise: resumo, sequência de jogadas, gráfico, melhores alternativas, avaliação, classificação própria, momentos críticos, exploração e explicação em português. Não copiar interface, símbolos próprios de concorrentes nem fórmulas privadas. Análise posterior à partida exclusivamente.

## Pipeline detalhado
1. Confirme partida encerrada, variante suportada (xadrez padrão inicialmente), PGN consistente. Preserve original e reconstrua todos os meios-lances de forma legal, com histórico.
2. Crie job com motor/build NNUE, threads disponíveis, hash, MultiPV, orçamento e versão de classificação. Suporte execução local em Web Worker com cancelamento e retomada; estudar processo nativo UCI separado se necessário.
3. Para cada posição antes do lance, envie posição inicial + histórico de moves ao engine quando possível (histórico importa para repetição). Handshake uci/isready, opções aplicáveis, position, go com budget, capture info score/PV/depth/nodes e bestmove. Não use eval estático como análise. 
4. Avalie a melhor alternativa e o lance realmente jogado com orçamento comparável. Preferir reutilizar candidato de MultiPV se presente e estável; caso contrário, nova busca restrita via searchmoves quando suportada ou avaliar a posição resultante, normalizando perspectiva. Não penalizar divergência entre buscas instáveis: aprofundar seletivamente ou marcar baixa confiança. Confirmar bestmove legal.
5. Normalizar avaliações CP e mate para perspectiva das brancas no gráfico; comparar para a perspectiva do jogador que fez o lance. Tratar sinais, mate a favor/contra e finais terminados sem conversão arbitrária de mate em centipawns. Armazenar separadamente mate e CP.
6. Classificar lance, identificar evidências e persistir incrementalmente; computar agregados só com amostras válidas. Fechar revisão e derivar exercícios. Não concluir um job parcial como completo.
7. Reanálise cria run novo, preserva a anterior. Permitir aumentar profundidade em um momento específico.

## Presets iniciais (experimentais e adaptativos)
- Rápido: time budget 75–150ms por busca/posição ou limite de nodes validado; MultiPV 1; classificar provisoriamente, aprofundar swings críticos.
- Completo: 250–500ms, MultiPV 2–3 quando necessário, busca comparável do lance jogado.
- Profundo: 1–3s para momentos escolhidos, MultiPV 3–5; pode optar por toda a partida com alerta de custo/tempo.
São parâmetros de partida, não garantia de profundidade ou qualidade. Calibrar no dispositivo, respeitar battery/thermal, permitir limite de duração e memória. Mostrar progresso e estimativa simples, não prometer análise de segundos em hardware desconhecido. Controles de pausa/cancelamento.

## Métricas próprias
- Se WDL calibrado estiver disponível para a versão/configuração, use expectativa E=(win + 0,5*draw)/(win+draw+loss), normalizada para o lado que joga. Senão utilize uma transformação monotônica CP -> expectativa explicitamente heurística; escolher e versionar constante em configuração, testar simetria e casos saturados. Mate forçado calibrado à vitória/derrota somente quando comprovado pelo engine; considerar diferença de distância separadamente. Evitar comparar WDL de configurações incompatíveis.
- Perda esperada do lance L=max(0, E(best)-E(played)); lances com incerteza alta não devem virar falsos erros. Mostrar margem/fonte se necessário.
- Exemplo de precisão própria inicial: 100*(1 - média ponderada de L), limitada a 0–100; publicar fórmula e quantidade de lances válidos, excluir início de linha sem análise e posições sem evidência comparável. Ajustar após observação; não equiparar à precisão do Chess.com. Não confundir precisão com rating.
- CP loss só quando ambas avaliações em CP; agregar separadamente. Para categoria, thresholds de perda de expectativa iniciais e versionados: <=0,01 quase ótimo; <=0,03 muito bom; <=0,07 sólido; <=0,15 impreciso; <=0,30 erro; >0,30 erro crítico. Exemplo não validado, ajustar com fixtures de casos de mate e situações ganhas/perdidas. Forçado ou jogo terminado é categoria especial, não desempenho excepcional; bestmove confirmado pode receber "melhor". Identificar oportunidades perdidas (mate, ganho material, recuperação de posição) como tags adicionais.
- Destaques excepcionais/sacrifícios somente por critérios robustos: perda material voluntária verificável + lance forte + alternativas inferiores consistentes + reanálise. MVP não precisa da categoria "brilhante". Não rotular aleatoriamente para engajar.
- Fases de jogo: abertura por repertório/ECO + desenvolvimento, final por material e estrutura, resto meio-jogo. Marcação heurística versionada e transposições; não corte rígido pela jogada 15.
- Momentos críticos: magnitude de L, passagem de faixa de expectativa (ganha/igual/perde), mate perdido, sequência de erros, time management se relógio presente. Selecionar poucos e diversificados, descartar redundância adjacente. 
- Gráfico: avaliação branca, limite visual de extremos, marca mate separado, tooltip com eval exata e posição. Não truncar os dados persistidos.
- Por-cor: médias e categorias separadas, mostrar qualidade só de lances válidos. Incluir amostra, preset e cobertura. 

## Evidências para explicação e táticas
Derivar fatos objetivos do tabuleiro: material antes/depois da variante, capturas, cheques, mate, peça atacada/protegida, ameaças demonstráveis, mobilidade aproximada, rei exposto, peões passados, identificação temática por regras e variantes; não inferir intenção psicológica. Avaliar também a defesa do adversário. Para conceitos incertos, mostrar "uma possibilidade é..." ou omitir. Exibir linha SAN legal iniciada no FEN correto e cada diferença contextual. 
Para exercícios: extrair FEN anterior à jogada errada, objetivo adequado ("encontre uma maneira de manter vantagem", "defenda a ameaça", "mate em N" apenas confirmado), soluções alternativas próximas ao ótimo, respostas adversárias verificadas. Evitar posições com várias linhas equivalentes não tratadas, horizonte instável, repetição ou erros sem ação didática evidente. Revalidar jogada alternativa com engine sob budget e limiar. Exibir múltiplas soluções aceitas.

## Tela de review
Topo: resultado, plataformas e jogadores, ações sincronização/reanálise, resumo da revisão. Principal: tabuleiro, relógio quando disponível, navegação e árvore de jogadas, eval bar; painel de resumo/detalhes/coach sem poluir. Gráfico seleciona ply, seleção atual atualiza tabuleiro/SAN/explicação; setas e destaques originais, opção desativar. Modo guiado seleciona primeiro momento-chave, pede ao usuário para tentar, revela alternativa após tentativa. Modo livre explora variantes sem alterar PGN original; editor de comentários local. Mobile prioriza tabuleiro, controle, status e painel inferior/abas. Alternar orientação, voltar à linha principal, atalhos com foco e aria.

## Critérios de aceitação
- Reproduzir legalmente uma partida importada e explicar corretamente dois momentos reais.
- Verificar perspectivas para branco/preto, promoção/roque/en passant, mate, partida sem lances ou sem movimento analisável, repetição, abandono.
- Reclassificação determinística com resultados idênticos quando insumos idênticos; sem comparar precisão com terceiro.
- Job cancelável e retomável; interface responsiva com engine ativa; registros de configuração e cobertura; nunca bloquear navegação.
- Nenhum lance de partida ativa exposto como recomendação; sem chamadas para jogar online.
