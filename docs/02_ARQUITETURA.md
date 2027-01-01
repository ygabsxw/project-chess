# Arquitetura técnica e dados
## Stack inicial (preferência, não dogma)
Next.js App Router + TypeScript, React, Tailwind e componentes acessíveis; biblioteca de regras como chess.js (validar PGN, FEN, SAN/UCI, variações), tabuleiro interativo com licença adequada, gráficos acessíveis. Postgres via Supabase para DB/Auth/RLS (alternativa Neon + auth explícita caso haja razão documentada). MVP de análise Stockfish em Web Worker/WASM no navegador; adaptador UCI desacoplado para possível worker nativo separado, nunca executar CPU intensiva dentro de uma função HTTP serverless de vida curta. pnpm ou npm, escolha um lockfile. Não criar microsserviços ou broker antes da necessidade. Preparar PWA e i18n após fluxo central.
 
## Organização lógica (ajuste ao projeto real)
- app/(app)/today, games, games/[id], learn, progress, coach, settings
- features/accounts, sync, games, review, analytics, openings, training, coach
- domain/chess (parser, variantes, métrica, normalização)
- domain/training (exercises, mastery, scheduling)
- adapters/providers/chesscom, lichess, pgn; adapters/engine, adapters/llm
- components/ui e components/chess; workers/; migrations/; tests/fixtures
- Não colocar regra de xadrez no componente de apresentação; funções puras e contratos tipados.

## Fluxos
1. Auth local -> perfil de origem -> sync job -> adaptador -> normalização -> upsert transacional -> histórico.
2. Review request validado -> job persistente -> executor local/servidor -> eventos de progresso -> avaliações de posições/lances -> resumo versionado -> insights/exercícios.
3. Exercise attempt -> validação por regras + solução calculada -> histórico de tentativas -> atualização transacional da revisão -> atualização de prioridades.
4. Dashboard consulta agregados/queries por proprietário; compute incrementalmente quando houver benefício, sem reprocessar tudo a cada view.

## Modelo relacional conceitual
- profiles(id user, locale, timezone, study_preferences, created_at)
- linked_accounts(id, user_id, provider, provider_user_id, handle, last_synced_at, cursor, status): único por usuário/provider/identidade; diferença entre username público vinculado e verificação de posse.
- sync_runs(id, user_id, linked_account_id, status, checkpoint, started_at, finished_at, error_code, counts)
- games(id, user_id, provider, provider_game_id, pgn_raw, initial_fen, variant, ended_at, status, rated, time_control, speed, white_handle, black_handle, white_rating, black_rating, result, termination, user_color, opening_eco, source_url): unique por user/provider/provider_game_id; identidade local para PGN e hash de conteúdo para casos sem ID. Não fundir jogos distintos só porque têm mesmos lances; mesma partida em ambos perfis deve ser deduplicada e associada por tabela game_accounts.
- game_moves(game_id, ply, san, uci, fen_before, fen_after, clock_after_ms nullable): unique (game_id, ply). Dados de relógio ausentes não são zero.
- rating_observations(id, account_id, speed, observed_at, rating, source, game_id nullable): distinguir histórico e snapshot, conservar unidades/formatos.
- analysis_jobs(id, user_id, game_id, engine_version, config_hash, status, progress, attempts, heartbeat, error_code, created_at, updated_at)
- analysis_runs(id, job_id, game_id, engine_version, settings_json, classification_version, started_at, completed_at, status)
- position_evals(id, analysis_run_id, ply, fen, depth, nodes, score_type, cp nullable, mate nullable, wdl nullable, principal_variations_json, searched_at)
- move_reviews(run_id, ply, best_uci, played_uci, expected_loss, cp_loss nullable, category, evidence_json, phase, confidence)
- game_reviews(run_id, summary_json, per_color_metrics_json, key_moments_json)
- opening_lines(id, user_id, repertoire_id, parent_id, color, root_fen, move_uci, resulting_position_key, commentary, review_due_at); repertories, transposition edges, opening_taxonomy documentando fonte.
- exercises(id, user_id, source_game_id nullable, source_ply nullable, position_fen, objective, acceptable_solutions_json, verified_engine_version, tags, difficulty, status)
- attempts(id, user_id, exercise_id, moves_json, correct, hints_used, elapsed_ms, timestamp)
- review_states(user_id, exercise_id, due_at, interval, ease, streak, last_outcome)
- skill_observations(user_id, game_id/attempt_id, skill, value, evidence, metric_version, occurred_at)
- study_sessions, session_tasks, goals, coach_threads, coach_messages, coach_evidence (retenção configurável).
- Separação de ownership em todos os caminhos; índices por user_id, data, status, account e due_at. FKs e constraints, deletes em cascata planejados. Não expor dados de outro usuário. Normalizar ISO UTC; códigos de provider e variantes explícitos. JSON apenas para estrutura variável e evidência, não substituir relações essenciais.

## Contratos de domínio
ProviderAdapter: validateHandle, fetchProfile, listFinishedGames(cursor, since), normalizeGame, fetchCurrentRatings facultativo. Erros tipados: NotFound, RateLimited(retryAfter), Unauthorized, Network, InvalidData, UnsupportedVariant. Resultado paginado, checkpoint e idempotência.
EngineAdapter: initialize/options, analyze(positionWithHistory, budget, multiPV, restrictedMoves?), cancel, dispose; UCI, progresso e resultado. Reuso controlado de worker, não bloquear UI. Chave cache inclui versão, configuração, perspectiva, posição e histórico relevante quando necessário (repetições).
CoachAdapter: recebe evidências estruturadas e pergunta; devolve resposta estruturada com referências a lances e nível de certeza. Nada de acesso direto irrestrito a DB, rede ou ações.
 
## Endpoints sugeridos
POST /api/accounts; POST /api/sync; GET /api/sync/:id; GET /api/games?filters; GET /api/games/:id; POST /api/games/:id/analysis; GET /api/analysis/:id; POST /api/analysis/:id/results (validação ownership/esquema e tamanho; browser results são marcação de origem não confiável); POST /api/analysis/:id/cancel; GET /api/progress?period&provider&speed; GET /api/training/today; POST /api/exercises/:id/attempt; POST /api/coach/chat. Upload PGN com limites e validação. Use server actions onde simplificar sem perder autorização. 
- Status jobs: queued/running/partial/completed/failed/cancelled; checkpoints por ply; progresso consistente, retries limitados, cancelamento cooperativo e reprocessamento.
- Nunca aceitar job de análise para game.status ativo/desconhecido sem comprovação de encerramento; estudo manual isolado, sem monitorar plataformas ativas.
- O resultado enviado pelo cliente não deve alterar ratings importados, permissões ou segurança. Se for produto multiusuário competitivo, reavaliar confiança e verificar engine no servidor.

## Segurança, resiliência e performance
RLS + verificação de auth no servidor, validação de todos os payloads, limites de tamanho/tempo, rate limit per user/provider, sem secrets no cliente. Token seguro se OAuth futuro. CSP e sanitização de PGN/tags/chat, não renderizar HTML remoto. TLS e logs sem tokens/PGNs privados. Exportação e exclusão com confirmação. Jobs podem sobreviver ao reload; pausas da aba/energia visíveis, executor não é garantido em background no iOS. Cache incremental, paginação, lazy-load gráficos e engine, evitar baixar motor no dashboard. Benchmark simples em máquina local/mobile antes de ajustar budgets. Observe que PWA não equivale a execução contínua nativa.

## Testes críticos
PGN realista anonimizado com roque, en passant, promoção, mate, repetição, FEN inicial não padrão, relógio ausente, partida abandonada; normalização provider, sincronizações repetidas, perspectiva inversa, rate limit, RLS/ownership, retomada/cancelamento, validação de caminhos legais, treino e métricas sem NaN. Use engine determinística/fake apenas em testes unitários; smoke com engine real. Sem afirmar desempenho sem medir.
