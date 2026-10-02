# Handoff — cartões da tela Equipe

Estado em 02/10/2026, branch `separa-backend-frontend`. **Nada disto foi commitado**: tudo
está na árvore de trabalho, junto com uma mudança separada do RD Station CRM (ver o fim).

## O que foi pedido

O Guilherme quer a aba Equipe reformulada:

1. um cartão para cada membro: Guilherme, Erichris, Matsui e Thais;
2. a foto de cada um no cartão, centralizada;
3. um espaço no topo, no meio, para o líder — que ainda vai ser definido.

## Onde está

A tela funciona de ponta a ponta no painel local (`npm run dev`, http://127.0.0.1:8000/equipe/).
A suíte passa: 283 testes em SQLite (`npm test`). `npm run test:pg` (PostgreSQL de verdade)
ainda **não** foi rodado depois destas mudanças.

Feito:

- **Banco**: migração `0005_foto_e_lider_da_equipe` acrescenta `foto` (caminho em `media/`) e
  `lider` (0/1) em `core_responsavel`. Já aplicada no `db.sqlite3` local.
- **Pessoas**: cinco no banco local, ativas, com foto e sem área: Matheus Passos (líder),
  Erichris, Guilherme, Matsui e Thais. Só o Guilherme tem conta de acesso; os outros são só
  pessoa da equipe.
- **Foto**: uma por pessoa, guardada na própria linha. Entra, troca e sai pelo formulário
  "Editar pessoa" (campo `foto`, caixa "Remover a imagem atual"). Mesmas regras das artes:
  PNG/JPEG/GIF/WebP conferido pelos bytes, até 8 MB. Trocar, remover ou excluir a pessoa
  apaga o arquivo antigo do disco. Vai para `media/equipe/AAAA/MM/`.
- **Líder**: caixa "líder da equipe" no formulário de pessoa e também no de pessoa+conta da
  Administração. Quem está marcado (e ativo) sai da fileira e vai para o topo.
- **Visual atual do cartão** (pedido do Guilherme: maiores, retangulares, de canto vivo,
  minimalistas): retrato inteiro em 3:4 encostado nas bordas, sem canto arredondado, sombra,
  borda ou selo de "Ativo". Embaixo, só o nome e a área (a área só aparece se preenchida;
  inativo ganha a palavra "Inativo") e um "Editar" pequeno e apagado — o cartão inteiro é o
  atalho. Cartões da fileira com 280px e 36px entre eles (quatro cabem em 1366px); o do
  líder tem 360px, a palavra "Líder" sobre o nome e os números (demandas, itens na agenda).
  Sem líder marcado, o topo mostra um contorno tracejado "Líder da equipe". No celular, os
  da fileira vão a dois por linha.

## Depois: online, biografia e contas (02/10/2026)

- **Online por pessoa**: o cartão mostra "Online" (ponto verde), "Offline" ou "Sem acesso ao
  painel"; quem não está online fica meio transparente. Vem de `hub.estaOnline` (carência de
  8s ao fechar a aba; logout na hora), a tela acompanha o assunto `online` e toda tela logada
  passou a abrir a conexão de tempo real. Testes em `test/online.test.js`.
- **Biografia**: migração `0006_biografia_da_equipe`, campo `bio` (até 400 caracteres) no
  formulário de pessoa, mostrado no cartão. Em branco para todos: o Guilherme preenche à mão.
- **Contas**: `matheus`, `erichris`, `matsui` e `thais` criadas no banco local, nível
  Marketing, ligadas às pessoas. Detalhes e limites do "online" em
  `claude/README-usuarios.md`; senhas iniciais em `claude/senhas-iniciais.local.md` (fora do
  git).
- **Cartão do líder**: 320px (era 360).

## O que falta

1. **As fotos — feito no banco local.** Os cinco retratos (900×1200, 3:4) de
   `Documents/Claude outputs/fotos-equipe/` foram ligados às pessoas e estão em
   `media/equipe/2026/10/`: Guilherme, Erichris (`erick.jpg`), Matsui, Thais e Matheus Passos.
   Outra proporção de foto é recortada pelo centro, a partir do topo.
2. **O líder — feito no banco local.** É o Matheus Passos (dito pelo Guilherme).
3. **Como se cria pessoa agora.** O botão "+ Pessoa" saiu da tela Equipe. A rota
   `/cadastro/responsavel/novo/` continua existindo, mas sem link nessa tela; o caminho que
   sobra é a Administração. Confirmar se é isso mesmo que se quer.
4. **Contas de acesso — feito no banco local** (ver a seção acima). Falta confirmar o nível
   do Matheus: é líder na tela, mas entrou como Editor, não Administrador.
5. **Produção.** A migração roda sozinha quando o servidor sobe, mas as pessoas e as fotos
   só existem no banco local: precisam ser cadastradas lá. `media/` não vai para o git e
   precisa entrar no backup.
6. **Semente.** `backend/banco/semente.js` lista quatro nomes e não inclui o Matheus Passos;
   decidir se ele entra no `popular-inicial`.
7. **Testes do visual novo.** `test/equipe.test.js` cobre foto (criar, manter, trocar,
   recusar, remover, excluir, permissão) e o lugar do líder. Não cobre a caixa "líder" do
   formulário da Administração.
8. Rodar `npm run test:pg` e commitar.

## Arquivos

| Assunto | Arquivo |
|---|---|
| Colunas novas | `backend/banco/esquema.js` (`ddlFotoDaEquipe`), `backend/banco/migracoes.js` |
| Campos do modelo | `backend/dominio/modelos.js` (`foto`, `lider` em `responsavel`) |
| Formulário de pessoa | `backend/web/definicoes.js` (`responsavel` e `definicaoDePessoa`) |
| Uma imagem por cadastro | `backend/web/cadastros.js` (`imagemPropria`), `backend/web/visoes/crud.js`, `backend/web/visoes/paginas.js` |
| Upload aceita o campo `foto` | `backend/web/uploads.js` |
| Líder pela Administração | `backend/dominio/pessoas.js`, `backend/web/visoes/administracao.js` |
| Quem vai no topo e na fileira | `backend/dominio/consultas.js` (`equipe`: `lideres`, `ativas`, `inativas`) |
| Tela | `frontend/templates/parciais/_equipe.html`, `_pessoa_cartao.html`, `_campo.html` |
| Visual | `frontend/static/css/area-trabalho.css`, bloco "EQUIPE" |
| Testes | `test/equipe.test.js`, `test/banco.test.js` (lista de migrações) |
| Semente | `backend/banco/semente.js` (os quatro nomes; saíram "Erick" e "Matheus Passos") |

## Cuidados

- A foto **não** passa pelo formulário de pessoa+conta da Administração, de propósito: o
  arquivo só vai para o disco pelo caminho do `crud.js`. Foto se põe em "Editar pessoa".
- Editar sem escolher arquivo nem marcar "remover" não mexe na foto: o campo nem entra no
  `UPDATE`.
- `/media/` só é servido a quem está logado; a Diretoria vê as fotos, mas não envia.
- A migração `0005` já rodou no banco local. Não editar: mudança de coluna vai numa `0006`.
- Há uma cópia do `db.sqlite3` de antes do cadastro das três pessoas na pasta temporária da
  sessão que fez o trabalho; ela some com a sessão e não é backup.

## Mudança separada na mesma árvore: atendentes do RD Station CRM

Não tem relação com a Equipe, mas está nos mesmos arquivos modificados e vai no mesmo commit
se ninguém separar. A tabela de atendentes das Métricas passou a obedecer duas listas
opcionais no `.env` (`RD_CRM_ATENDENTES_FORA` e `RD_CRM_ATENDENTES_SEMPRE`): hoje saem
"erichris barreto" e "Matheus Passos" e o "Tiago Martins" aparece mesmo zerado. Os totais do
funil não mudam. Arquivos: `backend/integracoes/rd_crm.js`, `test/integracoes/rd_crm.test.js`,
`.env.example`. O `.env` de produção precisa das duas linhas.
