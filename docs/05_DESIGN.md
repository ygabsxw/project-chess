# Direção visual e experiência
## Brief de design
Construir uma experiência premium, original e minimalista com qualidade de aplicativos nativos, focada em clareza e aprendizado. O público inicial inclui pessoas sem conhecimento técnico, de iniciantes a jogadores fortes. O usuário quer abrir o app, entender como está evoluindo e saber o próximo passo. Referências conceituais de ergonomia: aplicativos de saúde/treino e estudo modernos; não copiar o visual de Chess.com, Lichess ou Apple. O design final não é pré-determinado aqui: desenvolver uma identidade, uma tipografia e um sistema de componentes coesos. Dar prioridade a um agente forte em design na fase de concepção visual.

## Princípios
- Ação antes de informação secundária: Hoje mostra o próximo treino, última revisão e uma tendência útil.
- Divulgar complexidade progressivamente: precisão, rating e termos compreensíveis no resumo; detalhes de CP, WDL, profundidade e versões apenas no modo avançado.
- Hierarquia, espaçamento generoso, grid consistente, fontes legíveis, títulos curtos. Não usar cards infinitos, sombras excessivas, gradientes genéricos, texto decorativo, números de seção e badges redundantes.
- Tema claro/escuro coerente, acessível, com cores semânticas e suporte a daltonismo. Não usar apenas vermelho/verde; textos/ícones originais. Tabuleiro e conjunto de peças próprios ou de licença compatível, contraste e orientação visíveis, setas discretas; não reutilizar ativos proprietários.
- Design responsivo verdadeiro (mobile 360–430px, tablets, desktop), teclado e touch, foco, aria, WCAG AA nas interações essenciais, redução de movimento. Não reduzir tabuleiro a tamanho ilegível. 
- Nunca mascarar backend não pronto com dados inventados. Se fixture de demonstração existir, marcar como exemplo. Estados vazios com próxima ação, erro com retry, progresso de importação/análise visível, skeleton apenas quando útil.

## Telas críticas
### Onboarding
Conectar fonte via handle público, indicação de verificação quando disponível, status de sync, opção PGN. Perguntar nível, meta, tempo diário e cor/repertório se relevante; não exigir tudo. Orientar que rating oficial é de cada plataforma. Consentimento de serviço de IA separado.
### Hoje
Saudação discreta ou nenhum texto decorativo. Próximo treino com tempo estimado; status de revisão e CTA; 2–3 indicadores de progresso; lista curta de sessões/partidas; ajuste tempo. Não colocar dezenas de gráficos.
### Partidas
Lista legível com resultado, cor, adversário, modalidade, rating relevante, abertura e status, filtros úteis, paginação. Clique abre revisão. Importar/sincronizar sem ocultar erro.
### Revisão
Desktop: tabuleiro em tamanho central, lista de movimentos/variações próxima, avaliação e painel de explicação; gráfico selecionável. Mobile: tabuleiro e controles no topo/área dominante, detalhes em abas/painel inferior, navegação por momento crítico e flip. Painéis adaptam ao tamanho; não adicionar colunas que espremam tabuleiro.
### Aprender
Separar Hoje, Repertório, Táticas, Finais e Biblioteca com progresso simples; sessões com tabuleiro e objetivo, tentativa, feedback e revisão. Dicas opt-in, nunca obstruir tabuleiro; ações são claras.
### Evolução
Seletor plataforma e modalidade claramente visível. Rating histórico, resultados, evolução de habilidades com evidência; comparação por período e filtro de composição. Drill-down para exemplos concretos em partida/exercício. Ninguém precisa entender CP para usar a tela.
### Professor
Conversa contextual, posicionada ao lado/aba durante estudo; sugestões breves; evidência clicável seleciona ply no tabuleiro; transparência de motor vs IA. Alternativa sem IA.
### Configurações
Perfis, sync, presets engine, aparência, idioma, privacidade, exportação e excluir dados. Custos/limites configuráveis e erros explicados. 

## Componentes
Tabuleiro acessível, barra de avaliação, replay controls, SAN/variation tree, timeline/graph, filtros, feedback card, status job, mini skill chart, exercise prompt, schedule, dialogs de confirmação, toast não duplicando feedback inline. Crie tokens e componentes reutilizáveis preservando estados hover/focus/loading/disabled. 
## Entregável de design antes de refinamento geral
Produzir breve justificativa visual, design tokens, layouts de Hoje + revisão + treino em mobile e desktop, interação de tabuleiro, estados vazios e contraste. Iterar após visualizar de verdade no navegador. Não precisa inventar imagens decorativas; tabuleiro e dados são a visualização principal. Crie elementos com significado. Verificar 360px e desktop e cenários com textos longos em português.
