# Chamados — demonstração na versão atual do Zen Plus

Esta branch pessoal, `demo-chamados-atual`, parte do commit corporativo `d6973ccb948c1379fd3d9318116103f63d027ec3` da branch `separa-backend-frontend` de 27/11/2026.
Não é um redesign. Usa o base.html, a navegação recolhível, as folhas de estilo, as cores, a tipografia, o tema e os componentes nativos dessa versão. As abas do Service Desk reutilizam `.projeto-abas`.

## Permissões
- O módulo Chamados é uma seção comum do Zen Plus para contas autorizadas a acessar o painel. Preserva a restrição existente de contas sem equipe.
- O ícone de fone no cabeçalho, ao lado do Chat e das Notificações, abre a aba Novo chamado para qualquer conta com acesso ao módulo. Meus chamados e Histórico ficam nas abas do portal.
- A entrada Chamados do menu lateral abre a fila Pendentes e só é renderizada para prestadores autorizados. Administradores sem autorização de suporte usam o ícone do cabeçalho e a aba Permissões para gerenciar prestadores.
- A fila operacional só é visível a quem recebeu autorização em Chamados > Permissões. Setores autorizados: suporte técnico, desenvolvimento, infraestrutura, segurança e gestão de TI. Administração geral não libera automaticamente a fila.
- Colaboradores veem chamados próprios, não problemas internos. As rotas exigem sessão, CSRF e autorização setorial.
- As tabelas `core_ti_*` são criadas pela migração aditiva `0042_chamados_ti` (as 41 migrações da Central atual permanecem). A migração da primeira demo não deve ser confundida com esta.
- Histórico: resolvidos, fechados e cancelados; os vínculos entre incidentes e problemas preservam protocolos.

## Rodar localmente (Windows)
```powershell
git fetch origin
git switch demo-chamados-atual
npm.cmd ci
$env:DEBUG = "True"
$env:DATABASE_URL = "sqlite:///demo-atual.sqlite3"
$env:HOST = "127.0.0.1"
$env:PORT = "8000"
npm.cmd run migrar
npm.cmd run superusuario
npm.cmd run dev
```

Não usar o arquivo da versão antiga nem credenciais ou dados da empresa. Criar conta e equipes de teste conforme o CLI. Para testes específicos, executar `node --test test/chamados.test.js`; para validar a aplicação inteira, `npm.cmd test` e `npm.cmd run test:pg`. Não misturar banco de produção com o ambiente demo. O banco Render pessoal existente é `central-zen-demo-db`; nenhum deploy desta branch está configurado. Não executar o Blueprint corporativo da raiz para a demo.
