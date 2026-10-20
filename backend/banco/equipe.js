// Leva a Equipe (pessoas, fotos, lider e biografia) de um servidor para outro.
//
// O banco e as artes nao vao para o git, entao a equipe cadastrada na maquina de
// desenvolvimento nao aparece sozinha no servidor. Estes dois passos resolvem:
//
//   node backend/cli.js exportar-equipe   -> escreve backend/banco/equipe/ (equipe.json + fotos/)
//   node backend/cli.js importar-equipe   -> le essa pasta e grava no banco e em media/
//
// A pasta vai junto com o codigo (e a unica excecao a "media/ fica fora do git", e
// e de proposito: sao cinco retratos, pequenos, de quem trabalha no painel).
// Importar pode rodar de novo sem medo: a pessoa e achada pelo nome; o que ja existe
// e atualizado, a foto so entra em quem ainda nao tem, e a conta de acesso e ligada
// pelo nome de usuario, so se ela existir la e ainda nao estiver ligada a ninguem.

import { mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import * as repositorio from "../dominio/repositorio.js";
import { conferirImagem, guardarImagem } from "../web/uploads.js";

export const PASTA_PADRAO = path.join(import.meta.dirname, "equipe");

const semAcento = (texto) => texto.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();

/** Escreve equipe.json e fotos/ em `pasta`, a partir do banco de quem roda. */
export async function exportarEquipe(banco, { pastaMidia }, pasta = PASTA_PADRAO, escrever = () => {}) {
  const pessoas = await banco.consultar(
    `SELECT r.nome, r.area, r.ativo, r.foto, r.lider, r.bio, u.username
       FROM core_responsavel r LEFT JOIN auth_user u ON u.id = r.usuario_id
      ORDER BY r.id`,
  );
  await rm(pasta, { recursive: true, force: true });
  await mkdir(path.join(pasta, "fotos"), { recursive: true });

  const saida = [];
  for (const p of pessoas) {
    let foto = "";
    if (p.foto) {
      const origem = path.join(pastaMidia, p.foto);
      const conteudo = await readFile(origem).catch(() => null);
      if (conteudo) {
        foto = `${semAcento(p.nome)}${path.extname(p.foto).toLowerCase()}`;
        await writeFile(path.join(pasta, "fotos", foto), conteudo);
      } else {
        escrever(`  aviso: a foto de ${p.nome} nao esta em media/ (${p.foto}); segue sem foto`);
      }
    }
    saida.push({ nome: p.nome, area: p.area, ativo: Boolean(p.ativo), lider: Boolean(p.lider), bio: p.bio ?? "", usuario: p.username ?? null, foto });
    escrever(`  ${p.nome}${p.lider ? " (lider)" : ""}${foto ? " + foto" : ""}`);
  }
  await writeFile(path.join(pasta, "equipe.json"), JSON.stringify(saida, null, 2) + "\n");
  return saida;
}

/** Le a pasta e grava no banco e em media/. Devolve { criadas, atualizadas }. */
export async function importarEquipe(banco, { pastaMidia }, pasta = PASTA_PADRAO, escrever = () => {}) {
  const lista = JSON.parse(await readFile(path.join(pasta, "equipe.json"), "utf8"));
  const fotos = new Set(await readdir(path.join(pasta, "fotos")).catch(() => []));
  const resumo = { criadas: 0, atualizadas: 0 };

  for (const p of lista) {
    const existente = await banco.um("SELECT id, foto, usuario_id FROM core_responsavel WHERE nome = ?", [p.nome]);
    const valores = { area: p.area ?? "", ativo: Boolean(p.ativo), lider: Boolean(p.lider), bio: (p.bio ?? "").slice(0, 400) };

    // A conta de acesso: so se existir neste servidor e nao estiver ligada a outra pessoa.
    if (p.usuario && !existente?.usuario_id) {
      const conta = await banco.um("SELECT id FROM auth_user WHERE username = ?", [p.usuario]);
      const ocupada = conta && (await banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [conta.id]));
      if (conta && !ocupada) valores.usuario = conta.id;
    }

    // A foto: so em quem ainda nao tem, e conferida como no upload.
    let fotoNova = "";
    if (p.foto && fotos.has(p.foto) && !existente?.foto) {
      const conteudo = await readFile(path.join(pasta, "fotos", p.foto));
      const { ext, erro } = conferirImagem(conteudo);
      if (erro) escrever(`  aviso: a foto de ${p.nome} foi recusada (${erro})`);
      else fotoNova = await guardarImagem(pastaMidia, conteudo, ext, new Date(), "equipe");
    }
    if (fotoNova) valores.foto = fotoNova;

    if (existente) {
      await repositorio.atualizar(banco, "responsavel", existente.id, valores);
      resumo.atualizadas++;
    } else {
      await repositorio.inserir(banco, "responsavel", { nome: p.nome, ...valores });
      resumo.criadas++;
    }
    escrever(`  ${p.nome}: ${existente ? "atualizada" : "criada"}${fotoNova ? " + foto" : ""}${valores.usuario ? ` (conta ${p.usuario})` : ""}`);
  }

  // So um lider: o da lista desliga qualquer outro que ja estivesse marcado aqui.
  const lider = lista.find((p) => p.lider);
  if (lider) {
    const marcados = await banco.consultar("SELECT id, nome FROM core_responsavel WHERE lider = ? AND nome <> ?", [true, lider.nome]);
    for (const outro of marcados) await repositorio.atualizar(banco, "responsavel", outro.id, { lider: false });
  }

  return resumo;
}
