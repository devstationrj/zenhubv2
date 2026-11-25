// ligar-conta (22/10/2026): a conta "guilherme" estava ligada a uma pessoa duplicada
// ("Guilherme (guilherme)", criada sozinha por pessoaDoUsuario) e a pessoa de verdade
// ("Guilherme", com foto) estava sem conta. Unificar leva tudo para a pessoa de verdade,
// apaga a duplicata e nunca desliga a conta.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as equipes from "../backend/dominio/equipes.js";
import * as grupos from "../backend/dominio/grupos.js";
import * as contas from "../backend/dominio/contas.js";
import { ligarContaAPessoa } from "../backend/dominio/pessoas.js";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

let app;
let conta;
let verdadeira;
let duplicata;
let design;
let video;
let ids;
let grupoPrivado;

before(async () => {
  app = await subir();
  conta = await app.criarConta("guilherme", null, { superusuario: true });
  verdadeira = await repo.inserir(app.banco, "responsavel", { nome: "Guilherme", area: "Marketing", ativo: true, foto: "equipe/2026/10/foto.jpg", lider: true });
  duplicata = await repo.inserir(app.banco, "responsavel", { nome: "Guilherme (guilherme)", area: "", ativo: true, usuario: conta });
  grupoPrivado = (await grupos.criarGrupo(app.banco, await contas.carregarUsuario(app.banco, conta), { nome: "Grupo da identidade" })).id;
  const thais = await repo.inserir(app.banco, "responsavel", { nome: "Thais", area: "Design", ativo: true });
  // A duplicata lidera o Design e e membro do Video; a verdadeira ja e membro do Design.
  // (salvarEquipe nunca poria uma pessoa de conta superusuario numa equipe — e por isso
  // que a duplicata virou um problema so em producao: aqui os vinculos vao direto no banco.)
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: thais, membros: [verdadeira] });
  video = await equipes.salvarEquipe(app.banco, { nome: "Vídeo", cor: "verde", descricao: "", lider: thais, membros: [] });
  await app.banco.executar("UPDATE core_equipe SET lider_id = ? WHERE id = ?", [duplicata, design.id]);
  await app.banco.inserir("core_equipemembro", { equipe_id: design.id, pessoa_id: duplicata }, { retorno: null });
  await app.banco.inserir("core_equipemembro", { equipe_id: video.id, pessoa_id: duplicata }, { retorno: null });
  ids = {
    agenda: await repo.inserir(app.banco, "itemagenda", { titulo: "Reunião", data: "2026-10-22", tipo: "reuniao", responsavel: duplicata }),
    projeto: await repo.inserir(app.banco, "projeto", { nome: "Central", status: "andamento", responsavel: duplicata }),
    trabalho: await repo.inserir(app.banco, "trabalho", { titulo: "Post", tipo: "post", etapa: (await app.banco.um("SELECT id FROM core_etapa ORDER BY posicao")).id, responsavel: duplicata }),
  };
});
after(() => app.encerrar());

describe("ligar-conta", () => {
  test("liga a conta a pessoa de verdade, passa tudo da duplicata e a apaga; a conta continua ativa e superusuario", async () => {
    const { relato, duplicataId } = await ligarContaAPessoa(app.banco, { username: "guilherme", nomeDaPessoa: "Guilherme" });
    assert.equal(duplicataId, duplicata);
    assert.equal(await app.banco.um("SELECT id FROM core_responsavel WHERE id = ?", [duplicata]), undefined, "a duplicata sumiu");
    const pessoa = await app.banco.um("SELECT * FROM core_responsavel WHERE id = ?", [verdadeira]);
    assert.equal(pessoa.usuario_id, conta);
    assert.ok(await grupos.ehMembro(app.banco, grupoPrivado, verdadeira, conta), "unificar a pessoa no CLI conserva o convite ligado à conta");
    assert.equal(pessoa.foto, "equipe/2026/10/foto.jpg", "a foto ficou");
    const u = await app.banco.um("SELECT is_active, is_superuser FROM auth_user WHERE id = ?", [conta]);
    assert.equal(Boolean(u.is_active), true);
    assert.equal(Boolean(u.is_superuser), true);

    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_itemagenda WHERE id = ?", [ids.agenda])).responsavel_id, verdadeira);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_projeto WHERE id = ?", [ids.projeto])).responsavel_id, verdadeira);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_trabalho WHERE id = ?", [ids.trabalho])).responsavel_id, verdadeira);
    assert.equal((await app.banco.um("SELECT lider_id FROM core_equipe WHERE id = ?", [design.id])).lider_id, verdadeira, "virou lider do Design");
    const noDesign = await app.banco.consultar("SELECT pessoa_id FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [design.id, verdadeira]);
    assert.equal(noDesign.length, 1, "no Design, uma linha so (a repetida saiu)");
    const noVideo = await app.banco.consultar("SELECT pessoa_id FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [video.id, verdadeira]);
    assert.equal(noVideo.length, 1, "entrou no Video no lugar da duplicata");

    const texto = relato.join("\n");
    assert.match(texto, /1 itens da agenda/);
    assert.match(texto, /1 projetos/);
    assert.match(texto, /1 trabalhos da esteira/);
    assert.match(texto, /1 equipes lideradas/);
    assert.match(texto, /1 vínculo\(s\) de equipe repetido\(s\) removido\(s\)/);
    assert.match(texto, /pessoa duplicada "Guilherme \(guilherme\)" \(id \d+\) apagada/);
    assert.match(texto, /conta "guilherme" ligada à pessoa "Guilherme"/);
  });

  test("rodar de novo nao faz mal; conta ou pessoa que nao existe, e pessoa de outra conta, param com erro claro", async () => {
    const { relato } = await ligarContaAPessoa(app.banco, { username: "guilherme", nomeDaPessoa: "Guilherme" });
    assert.match(relato.join("\n"), /já estava ligada/);
    await assert.rejects(ligarContaAPessoa(app.banco, { username: "ninguem", nomeDaPessoa: "Guilherme" }), /Não existe conta/);
    await assert.rejects(ligarContaAPessoa(app.banco, { username: "guilherme", nomeDaPessoa: "Fulano" }), /Não existe pessoa/);
    await app.criarConta("thais", "Marketing");
    await assert.rejects(ligarContaAPessoa(app.banco, { username: "thais", nomeDaPessoa: "Guilherme" }), /já está ligada a outra conta/);
  });
});
