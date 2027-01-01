# Contas e armazenamento

## Uso pessoal local

Com Node.js 24.4 ou superior, instale as dependências com `npm ci` e execute `npm run dev`. O banco reside em `.chess/chess.sqlite` por padrão. Defina `CHESS_DB_PATH` para escolher um arquivo em disco persistente. O SQLite fica vinculado a uma instância do servidor, idealmente em loopback.

É preciso entrar para acessar os estudos e as APIs de dados, sincronização e orientação. Quem já tem um perfil de visitante pode cadastrar e-mail e senha no mesmo navegador para manter os estudos. O e-mail local funciona como identificador, sem envio de mensagem ou recuperação de senha. Use **Configurações** para exportar os registros ou excluir a conta com confirmação e senha. O nome e a foto são armazenados no perfil privado. A foto é reduzida no navegador para 256 × 256 antes de ser salva.

A primeira inicialização cria as tabelas locais transacionalmente pela migração versionada em `src/server/db.ts`. Para backup, desligue o servidor antes de copiar a pasta do banco e preserve todos os arquivos associados ao SQLite. O banco contém material privado.

## Supabase opcional

Use o Supabase quando precisar compartilhar a instalação entre dispositivos ou usar armazenamento fora do servidor web.

1. Em um projeto Supabase dedicado, aplique [migrations/001_supabase.sql](../migrations/001_supabase.sql) no SQL Editor. A migração cria o armazenamento e as políticas RLS que vinculam os registros à identidade autenticada.
2. Configure `CHESS_STORAGE=supabase`, `SUPABASE_URL` e `SUPABASE_PUBLISHABLE_KEY` no servidor. A chave legada com papel `anon` também é aceita. Configure `SUPABASE_SECRET_KEY` para a gravação pelo servidor, a exclusão da conta e a conversão do visitante. A sessão autenticada pode consultar somente seus próprios dados via RLS. Apenas o servidor invoca a função de gravação com o ID da sessão verificada, após validar o lote. Guarde a chave privada no servidor.
3. Configure `CHESS_PUBLIC_ORIGIN` com a origem pública HTTPS, por exemplo `https://meu-xadrez.example`, e a mesma URL no Supabase Auth. Use `http://localhost:3000` para desenvolvimento. Essa origem ancora as validações de solicitações e o redirecionamento de e-mails.
4. Habilite autenticação por e-mail e entrada anônima no Supabase Auth para preparar o cadastro no mesmo perfil. Configure entrega de e-mail e mantenha a confirmação de e-mail. Depois de confirmar o endereço, volte ao mesmo navegador e conclua o cadastro na tela de entrada. O ID mantém os estudos no mesmo perfil. O SMTP padrão entrega mensagens apenas aos endereços da equipe. [Configuração de SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
5. Verifique quotas de autenticação, configure proteção contra abuso e teste cadastro, sessão, exclusão e isolamento antes de usar a configuração remota com dados privados. A interface atual não inclui um formulário CAPTCHA nem recuperação de senha. Use a configuração remota em instalações de acesso restrito enquanto essas integrações estiverem pendentes.

Trocar o backend seleciona outro banco. A exportação de dados é manual. Normas de autenticação e RLS seguem a documentação oficial. [Autenticação por senha](https://supabase.com/docs/guides/auth/passwords) · [Conversão de visitante](https://supabase.com/docs/guides/auth/auth-anonymous/convert) · [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)

## Contrato interno

- `GET /api/auth` retorna o usuário desta sessão e o modo de armazenamento. `POST /api/auth` aceita `guest`, `register`, `login`, `logout` e `delete`.
- `GET /api/data` retorna `owner`, usa paginação com `nextOffset` e admite os filtros `collection` e `id`. A persistência inclui a coleção, identificador, conteúdo JSON e data de atualização.
- `POST /api/data` aceita `{ owner, upserts, deletes }`. A identidade vem do cookie. O campo `owner` detecta quando a conta ativa mudou em outra aba. O limite de cada lote é de 100 operações e 2 MiB. Cada registro comporta até 512 KiB.
- Os registros pertencem ao usuário autenticado. O conteúdo enviado pelo navegador tem a confiança de dados pessoais fornecidos pelo usuário.
- `node --import tsx --test tests/storage.test.ts` verifica sessões, conversão local, exclusão, isolamento, escrita e paginação com SQLite real.
