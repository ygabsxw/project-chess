# Integrações externas, segurança e custo
## Chess.com
Use Published Data API oficial, somente dados públicos; não pedir senha, cookies, token de sessão nem acessar Game Review privado. Base oficial api.chess.com/pub. Consultar documentação para endpoints de perfil, stats, lista de arquivos mensais e arquivo mensal. Estratégia: importar período recente, estender histórico sob demanda, sincronizar mês atual e anteriores até cobrir lacunas, revalidar cache/ETag quando disponíveis. Respeitar restrições/documentação e tratar 429/503 com backoff, jitter e Retry-After. Não disparar milhares de requests em paralelo. Manter provider id/url, dados originais essenciais e timestamp. Não prometer dados instantâneos, nem importar precisão proprietário/ratings privados.
Referências: https://www.chess.com/news/view/published-data-api ; https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it

## Lichess
Usar API oficial para perfil público e exportação de jogos do usuário (p.ex. /api/games/user/{username}, conforme contrato vigente), PGN ou NDJSON conforme fluxo. Tratar streaming incremental, recortes de datas e checkpoint, response malformed, paginação quando suportada; verificar campos opcionais de rating e relógio. Excluir jogos ativos e variantes não suportadas. Apenas uma requisição ativa por vez ao serviço; após 429, aguardar ao menos um minuto antes de retomar, ou mais conforme header/política. OAuth somente se houver necessidade legítima de escopo privado e após validação de documentação/consentimento; não é requisito para MVP público.
Referências: https://lichess.org/api ; https://lichess.org/page/api-tips

## PGN
Upload/colar PGN (um ou vários conforme limite); validar tamanho, parsing, headers/result, SAN e regras, suportar partida com FEN inicial; isolar estudos de jogos ativos/desconhecidos. Não executar conteúdos dos comentários. Preservar raw e gerar exportação anotada sem destruir original. 
## Stockfish
Motor open-source com UCI. Escolher build WASM compatível com navegador; testar single-thread como base e multithread apenas quando SharedArrayBuffer/isolamento cross-origin e assets permitirem. Não bloquear renderização. Considerar execução local nativa em futuro, protocolo separado. Fixar release/build e NNUE compatíveis, hashes e licença. Ao distribuir binário/WASM, incluir GPLv3, avisos e meio de obter fonte correspondente exata, incluindo alterações se feitas; revisar licenças da distribuição e do adaptador. Não supor engine derivada tem a mesma licença ou compatibilidade. 
Documentação: https://official-stockfish.github.io/docs/stockfish-wiki/Developers.html ; https://official-stockfish.github.io/docs/stockfish-wiki/UCI-&-Commands.html ; https://github.com/official-stockfish/Stockfish

## Fontes de aprendizado
Repertórios, catálogos ECO, táticas, partidas históricas e tablebase somente após checar termos e licença da fonte/edição/dataset. Não copiar comentários ou materiais proprietários. Priorizar conteúdo original e exercícios derivados dos próprios jogos. Registrar atribuição, licença, versão e origem. Não construir dependência de uma API de puzzles sem confirmar uso, limites e redistribuição.

## IA opcional
Adapter agnóstico para provedor escolhido pelo usuário, API key no servidor; verificar preços, quotas, política de dados e modelo quando implementar. Não presumir API gratuita permanente nem utilizar assinatura de ChatGPT como crédito de API. Cachear explicações por evidência/modelo/prompt versão; limitar tokens/requisições; verificar legalidade de variantes e fallback determinístico. Consentimento claro antes de enviar PGN/contexto a terceiros.

## Custo e implantação
Objetivo gratuito para uso pessoal, sujeito a planos vigentes. Preferir hospedagem web com tier gratuito compatível, Postgres/Auth gratuito se quotas adequadas, browser para compute pesado, sync manual/ao abrir e importação incremental. Evitar jobs pagos e polling constante. Background automático verdadeiro requer scheduler/worker e política de uso vigente; se indisponível, sincronizar ao abrir e mostrar horário. Não ativar serviços com cobrança nem inserir cartão automaticamente. Configurar alertas e limites; documentar memória/CPU/armazenamento, tempo por preset e pontos que podem gerar custo. Revisar quotas antes de deploy público.
 
## Privacidade e fair play
Dados pessoais mínimos, identificação publicamente disponível por handle não prova propriedade. Separar usuários com RLS/auth; não aceitar arbitrariedade em user_id recebido; testar autorização de recursos e storage. Sem segredos em logs ou repositório. Configurar backups/exportação e exclusão de conta e dados derivados. Seguir princípios LGPD desde o projeto, sem alegar conformidade antes de revisão; política clara quando abrir ao público. Não consumir endpoints não oficiais, não contornar limites/captcha, não substituir provedores sem decisão. Evitar qualquer engine analysis para partida competitiva ativa, integração de automação, leitura de tela ou overlay. Nunca oferecer modo que auxilie trapaça.

## Verificação ao implementar
Links oficiais são referências, confirmar contrato, licença e limites atuais em cada fase. Uma falha de integração deve ser informada com retry/backoff, não trocada por dado falso. Não baixar recursos protegidos das plataformas, não replicar estética ou API privada.
