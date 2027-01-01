# Project Chess

Treinador individual em português para estudar partidas **encerradas**. Projeto independente, sem afiliação com Chess.com ou Lichess.

## Executar localmente

Use Node.js 24.4 ou superior e npm. Na raiz, execute `npm ci` e `npm run dev`. Abra [127.0.0.1:3000](http://127.0.0.1:3000). Para produção local, rode `npm run build` e `npm start`. Não são necessárias chaves para o modo local. Valide com `npm run lint`, `npm run typecheck` e `npm test`.

Ao abrir, um visitante recebe uma sessão individual. Em Configurações, cadastre o e-mail e uma senha própria para preservar o perfil. Sem cadastro, perder os cookies pode impedir o acesso. Para outro dispositivo, é preciso acessar a mesma instalação. A base SQLite em `.chess/` requer disco persistente e fica fora do Git. Veja [persistência e Supabase](docs/storage.md) para configurar outra instalação com Postgres e RLS. Não use senhas de plataformas de xadrez.

## Decisões

Next.js 16 App Router e TypeScript compartilham os tipos entre navegador e rotas do servidor. A navegação por fragmento mantém o estado da sessão e permite voltar a uma posição sem recarregar a aplicação. A API armazena registros individuais por usuário, coleção e chave em lotes atômicos. SQLite dá acesso imediato sem provisionamento. O modo Supabase é opcional, sem migração automática dos perfis locais. A conta local não verifica posse do e-mail.

A paleta usa pinho, marfim e ocre. A mesma hierarquia de título, ação e conteúdo acompanha o usuário do plano semanal até a posição estudada. O tabuleiro sálvia tem peças, setas e ilustrações vetoriais originais. CSS com variáveis de tema mantém os estilos locais e evita um segundo sistema de componentes. DM Sans via Fontsource (OFL), ícones Lucide (ISC), regras chess.js (BSD-2-Clause).
