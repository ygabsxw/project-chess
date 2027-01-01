# Roadmap de implementação e critérios de conclusão
Os marcos verificados e as limitações estão no log ao fim do documento.
 
## Fase 0 — Fundação e design exploratório
- [x] Inspecionar repo; escolher stack/versões suportadas e registrar ADR curta. Preparar app, gitignore, .env.example, README, banco/Auth, lint/typecheck/test runner e migrations.
- [x] Montar identidade original, tokens, estrutura responsiva, wire-flow Hoje/Partidas/Revisão/Treino; deixar design visual ao agente de design.
- [x] Modelo de dados mínimo e políticas de acesso. Fixtures sintéticas só para testes ou demo identificada.
Aceite: dev server e build executam, usuário entra em shell navegável, acesso isolado, setup reproduzível.
 
## Fase 1 — Importação real
- [x] Adaptadores Chess.com e Lichess, perfis vinculados, importação incremental/paginada com respeito a limites, jobs, status/retry. PGN local.
- [x] Normalização e persistência idempotente; filtros, detalhe, replay legal, relógios opcionais, origem, estados vazios.
- [x] Bloquear variantes não suportadas e partidas não terminadas com mensagens úteis.
Aceite: importar uma partida terminada de cada plataforma com nomes fornecidos em configuração/teste manual, executar sync duas vezes sem duplicação, replay consistente; não inventar dados se acesso falhar.
 
## Fase 2 — Revisão com motor
- [x] Adapter UCI Worker/WASM, budgets e escopo do MVP, logs de licença, progresso/cancelamento, persistência de resultados versionados.
- [x] Comparar alternativas e jogo real, normalizar perspectiva branco/preto, métricas próprias e seleção de momentos críticos; graph, eval, SAN, variantes e explorações.
- [x] Review guiado, explicações factuais sem LLM, precisão própria claramente definida.
Aceite: uma partida real analisada, engine legal e UI responsiva; testar sinais/mate e casos PGN; cancelar/retomar sem perda; não copiar classificação proprietária.
 
## Fase 3 — Evolução e insights
- [x] Ratings observados por origem/modalidade; resultados, séries temporais; precisão, métricas e cobertura.
- [x] Filtros, categorias, por fase/cor/abertura, exemplos e metas.
- [x] Perfil de habilidades com confiança, evidências e amostra; ausência de dados tratada.
Aceite: dashboard útil para usuário novo e experiente, números auditáveis e coerentes com filtros; não misturar escalas nem imputar horas.
 
## Fase 4 — Treino dos próprios erros e repetição
- [x] Extrair candidatos de partidas, validar soluções/alternativas; dicas, temas, replay e feedback.
- [x] Registrar tentativas e agendamento espaçado, revisão vencida e sessão Hoje com duração.
- [x] Garantir treino sem IA e histórico persistente.
Aceite: erro real -> exercício -> tentativa -> feedback -> due date -> nova sessão; alternativas fortes aceitas.
 
## Fase 5 — Repertório, aberturas e fundamentos
- [x] Biblioteca de aberturas com fonte/licença verificada, múltiplos repertórios/tags, editor e transposições, treino por cor e respostas.
- [x] Trilhas iniciante/intermediário e finais básicos, estudos/PGN; sugestões baseadas em evidências.
- [x] Plano diário adaptativo com edição, metas e reflexão.
Aceite: configurar linha própria, praticar variação, lidar com desvio jogável, resumir dificuldades de abertura e agendar revisão.
 
## Fase 6 — Treinador com IA (opcional)
- [x] Adapter LLM configurável, orçamento, prompts grounded, validação de variante/esquema, fallback, privacidade.
- [x] Chat contextual, perguntas guiadas e explicação adaptada, links para evidências, erros e incerteza.
Aceite: explicar posição real usando engine, rejeitar linha ilegal e evidência ausente; sem chave, app continua funcional.
 
## Fase 7 — PWA, refinamento e entrega
- [x] Revisão visual do aplicativo no Chrome (desktop e viewport móvel, claro/escuro, teclado, toque simulado e estados).
- [x] Jobs robustos, limites, performance medida no computador local; PWA instalável, offline parcial de estudos se viável.
- [x] Revisão segurança/isolamento/licenças/fair play e custo; instruções de deploy gratuito/baixo custo sem provisionamento pago automático.
- [x] Smoke test ponta a ponta: conectar/importar, analisar, estudar, revisar, acompanhar evolução.
Aceite: deploy opcional reproduzível, sem credenciais, sem funcionalidade crítica mock, limites documentados e cada fase atualizada.
 
## Backlog futuro (não bloquear)
Importação em lote, adapter engine nativo, tablebase, treinamento de cálculo/visualização mental, estudo de partidas licenciadas, modos desafio, estatísticas de repertório mais profundas, notificações opt-in, análises de hábito, compartilhamento/exportação, internacionalização, app nativo se realmente necessário.
 
## Estratégia de execução
Começar com fases 0–1 e validar fluxo real; depois 2 (núcleo), 3–5 e finalmente IA opcional. Pode implementar em uma sessão longa, mas deixar cada marco utilizável e estado documentado para retomar. Evitar gastar cota em análises repetitivas ou pesquisa sem impacto. Testar pontos críticos e build uma vez por marco e repetir apenas após mudanças relevantes. Priorizar qualidade do produto e funcionalidade real.
 
## Log de decisões
- Inicial: Supabase como primeira opção (alternativa Neon), Next.js, engine local Worker, IA opcional, PT-BR, projeto pessoal. Confirmar versões/limites e custos oficiais antes de escolher provedores.
- Em 01/01/2027 (UTC), os marcos abaixo foram implementados em branches por fase e integrados em `dev/project-chess`.
- F0 · phase/foundation · 8b5f6b3 a ea00b17. Next 16, CSS, SQLite local e Supabase opcional (docs/storage.md). Lint, tipos, build, 5 testes e Chrome 360/1366 passaram. Auth remota depende de configuração. Próxima entrega é a importação.
- F1 · phase/import · 710374a a 339c244. Chrome validou PGN encerrado, rejeição de ativo, replay, notas e duas sincronizações reais por plataforma, com 31 jogos Chess.com em duas páginas e 16 Lichess sem duplicação. Próxima entrega é a análise local.
- F2 · phase/analysis · fe4c99e. Worker Stockfish 19 Lite, expectativa v1, checkpoints atômicos e reanálise. Chrome local analisou PGN real de 27 meios-lances com pausa, reload, retomada e revisão guiada em 3,9 s na primeira medição. 26 testes passaram. Segue evolução por amostra.
- F3 · phase/progress · 94a7c75. Segmentação por origem, ritmo, perfil e preset. Cinco testes de agregação e smoke de meta e precisão no Chrome. Segue treino personalizado.
- F4 · phase/training · 156d7ee. O smoke do PGN real incluiu a solução de um erro das pretas e a confirmação de intervals-v1 após recarregar. 38 testes. Próxima etapa é ampliar o material do plano.
- F5 · phase/study · 86e68df a cc68c1c. Quatro linhas originais, transposições, cartões e PGN, 11 lições e três práticas. Chrome verificou resposta real no final de torre, empate defensivo, sessão e reflexão. Segue professor opcional.
- F6 · phase/coach · 55f3b05. Fallback no Chrome com a partida real, limpeza do histórico e validação de linha e nível testadas. Integração Ollama opcional não executada com modelo real. Próxima tarefa é PWA e revisão de entrega.
- F7 · phase/release · 1d5ead7, a351f53, 52b09c3 e f2de457. Revisão independente de segurança, xadrez e produto. Foram corrigidos o vínculo da sessão e da análise, direitos especiais de FEN, retomada de posições, agenda e navegação móvel. A PWA preserva apenas lições públicas offline. Instruções de implantação no README.
- Validação final em 01/01/2027 (UTC). Lint, tipos, 57 testes, build e auditoria de dependências de produção passaram. Chrome local, partida real com 27 meios-lances em 3,7 s na Rápida incluindo pausa e recarga. Exercício, agenda, evolução, Professor, aprofundamento, conta local, cartão e reconexão verificados. Migração e permissões testadas em Postgres local via PGlite com papéis equivalentes.
- Limites de validação. Telas móveis de 360 e 390 px no Chrome, sem celular físico. Não houve publicação externa. Para uso remoto, o próximo passo é configurar a instalação privada e validar Supabase Auth no projeto escolhido. O modelo local opcional do Ollama depende de instalação e teste no ambiente de destino.
