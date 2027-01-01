# Project Chess — instruções para agentes
Leia esta página e os documentos de docs/ antes de implementar. O objetivo é um treinador pessoal independente de xadrez, não uma plataforma para jogar partidas competitivas nem uma cópia de Chess.com/Lichess.

## Documentação de referência
- [Visão e funcionalidades](docs/01_PRODUTO.md)
- [Arquitetura e dados](docs/02_ARQUITETURA.md)
- [Motor de análise](docs/03_ANALISE.md)
- [Aprendizado e treinador](docs/04_APRENDIZADO.md)
- [Design e experiência](docs/05_DESIGN.md)
- [Plano de implementação](docs/06_ROADMAP.md)
- [Integrações, segurança e custos](docs/07_INTEGRACOES.md)

## Ciclo de trabalho
- Antes de editar, examine o estado real do repositório, dependências, branches e alterações locais. Não sobrescreva trabalho alheio.
- Comece pela primeira fase incompleta do roadmap. Não implemente fases futuras apenas por conveniência, mas mantenha contratos extensíveis.
- Se a tarefa for implementar o projeto todo, avance sequencialmente, registre o estado a cada marco e retome de onde parou. Não prepare um projeto paralelo.
- Marque no roadmap somente entregas efetivamente funcionais; registre decisões, limitações, migrations e forma de executar.
- Faça validação proporcional: lint, typecheck, build, testes críticos da lógica alterada e smoke test do fluxo. Evite rodadas repetitivas ou benchmarks acadêmicos sem necessidade. Não invente resultados. Corrija regressões.
- Não use mocks como implementação final, não esconda falhas nem invente ratings, partidas, insights, explicações ou integrações funcionais.
- Não faça operações destrutivas, migrações irreversíveis, pagamentos, provisionamento pago, publicação aberta, merges ou pushes sem instrução adequada.
- Nunca inclua credenciais no Git. .env.example contém nomes de variáveis, sem valores reais.
- Não copie UI, marca, peças, sons, glifos proprietários, textos ou fórmulas de concorrentes. Desenvolva identidade visual e métricas próprias.
- Não ofereça assistência durante partidas competitivas em andamento. Importação e análise somente de partidas encerradas; treino offline e posições de estudo.
- Preserve português brasileiro como idioma inicial; mantenha textos preparados para i18n.
- Deixe o design system e a solução visual a cargo do agente com melhor capacidade de design, respeitando docs/05_DESIGN.md. Não use aqueles documentos como layout pixel-perfect.
- Documentação em português; nomes de código e contratos em inglês. Migrações, dados sintéticos de desenvolvimento e testes de fixtures identificados.

## Definition of done
Uma funcionalidade está pronta quando o fluxo real funciona, dados persistem corretamente quando aplicável, estados de carregamento/vazio/erro são úteis, requisitos do estágio foram atendidos, os testes essenciais passam e o README explica execução. Limitações devem ser explícitas.
