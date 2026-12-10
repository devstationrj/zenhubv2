// A Visao geral junta tudo: as demandas dos quadros de quem olha, vendas (CRM),
// anuncios, agenda e projetos.
// O seletor do topo (?ver=) so decide quais secoes aparecem.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { demandasNaVisao } from "../backend/dominio/quadros.js";
import { subir } from "./apoio-web.js";

let app;
let leitor;
let contaDoLeitor;
let contaDeOutro;

before(async () => {
  app = await subir();
  contaDoLeitor = await app.criarConta("leitor", "Diretoria");
  contaDeOutro = await app.criarConta("outro", "Marketing");
  leitor = app.navegador();
  await leitor.entrar("leitor");
});
after(() => app.encerrar());

const ativa = (texto) => /data-fonte-ativa="([^"]*)"/.exec(texto)?.[1];
/** Um quadro de uma lista so, da conta `dono`; devolve a funcao que poe cartao nele. */
async function quadroDe(dono, nome) {
  const agora = "2026-01-01 00:00:00.000000";
  const quadro = await app.banco.inserir("core_quadro", { nome, dono_id: dono, criado_em: agora, atualizado_em: agora });
  const lista = await app.banco.inserir("core_lista", { quadro_id: quadro, nome: "A fazer", posicao: 0, atualizado_em: agora });
  return (titulo, criado_em) => app.banco.inserir("core_cartao", {
    lista_id: lista, tipo: "demanda", titulo, texto: "", prazo: null, prioridade: "media", concluida: 0, cor: "amarelo",
    posicao: 0, imagem: "", criado_por_id: dono, criado_em, atualizado_em: criado_em,
  });
}

describe("visao geral", () => {
  test("o seletor lista as frentes; sem escolha abre em Tudo, e valor estranho tambem", async () => {
    const t = (await leitor.get("/?legado=1")).texto;
    const itens = [...t.matchAll(/class="seletor-fonte[^"]*" href="\?ver=([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(itens, ["tudo", "esteira", "demandas", "vendas", "anuncios", "agenda", "mural"]);
    assert.equal(ativa(t), "tudo");
    assert.equal(ativa((await leitor.get("/?ver=vendas")).texto), "vendas");
    assert.equal(ativa((await leitor.get("/?ver=%3Cscript%3E")).texto), "tudo");
  });

  test("sem CRM e sem anuncios, essas secoes ficam fora do Tudo e explicam onde ligar", async () => {
    const t = (await leitor.get("/?legado=1")).texto.replace(/\s+/g, " ");
    assert.match(t, /<section class="metricas-secao" data-fonte="vendas" data-ordem="\d">.*?RD Station CRM ainda não está ligado/);
    assert.match(t, /<section class="metricas-secao" data-fonte="anuncios" data-ordem="\d">.*?Nenhuma plataforma de anúncios/);
    assert.match(t, /class="seletor-fonte desligada" href="\?ver=vendas"/);
  });

  test("com numeros de anuncio gravados, os graficos entram no Tudo", async () => {
    const mes = `${new Date().toISOString().slice(0, 7)}-01`;
    await app.banco.inserir("core_metrica", {
      canal: "trafego", periodo: mes, investimento: 900, alcance: 5000, leads: 9, conversas: 0, observacoes: "",
      origem: "meta_ads", atualizado_em: "2026-01-01 00:00:00.000000",
    });
    const t = (await leitor.get("/?parcial=principal")).texto;
    assert.match(t, /data-fonte="tudo anuncios"/);
    assert.match(t, /Leads: último valor 9 em/);
    assert.ok(!t.includes("<html"), "o bloco vem sem a pagina em volta");
  });

  test("demandas: so as dos quadros de quem olha, criadas por semana e as ultimas mexidas", async () => {
    // A Diretoria so le o resto do painel, mas os quadros dela sao dela.
    const demanda = await quadroDe(contaDoLeitor, "Meu quadro");
    await demanda("Carrossel de teste", "2026-09-29 15:00:00.000000");
    await demanda("Video antigo", "2026-09-10 15:00:00.000000");
    await demanda("Fora da janela", "2026-01-05 15:00:00.000000");
    // 02:30 UTC de segunda ainda e domingo a noite em Sao Paulo: conta na semana do domingo 20/09
    await demanda("Virada de fuso", "2026-09-21 02:30:00.000000");
    // O quadro de outra pessoa nao entra na conta de ninguem mais.
    await (await quadroDe(contaDeOutro, "Quadro alheio"))("Segredo do outro", "2026-09-29 15:00:00.000000");

    const { por_semana: semanas, abertas } = await demandasNaVisao(app.banco, { id: contaDoLeitor }, "2026-10-01", "America/Sao_Paulo");
    assert.equal(semanas.length, 8);
    assert.deepEqual(semanas.slice(-4), [
      { inicio: "2026-09-06", n: 1 }, { inicio: "2026-09-13", n: 0 }, { inicio: "2026-09-20", n: 1 }, { inicio: "2026-09-27", n: 1 },
    ]);
    assert.equal(semanas.reduce((s, x) => s + x.n, 0), 3, "a de janeiro fica de fora");
    assert.equal(abertas, 4);

    const t = (await leitor.get("/?legado=1")).texto;
    assert.match(t, /Últimas mexidas/);
    assert.match(t, /Carrossel de teste/);
    assert.ok(!t.includes("Segredo do outro"), "o quadro dos outros nao aparece");
  });
});
