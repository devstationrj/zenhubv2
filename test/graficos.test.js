// Os graficos desenhados no servidor (backend/web/graficos.js): a montanha leva
// a moldura para a ilha React, e a pizza (rosca) divide um todo com as regras
// de sempre — maior primeiro, no maximo cinco cores, o resto em "Outros".

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { caminhoDaFatia, montanha, pizza } from "../backend/web/graficos.js";

describe("pizza", () => {
  test("ordena da maior para a menor, soma 100% e da a cada fatia uma cor da serie", () => {
    const g = pizza([{ nome: "Meta", valor: 30 }, { nome: "Google", valor: 70 }], { unidade: "leads" });
    assert.deepEqual(g.fatias.map((f) => f.nome), ["Google", "Meta"]);
    assert.deepEqual(g.fatias.map((f) => f.cor), ["serie-1", "serie-2"]);
    assert.deepEqual(g.fatias.map((f) => f.pct_texto), ["70%", "30%"]);
    assert.equal(g.fatias[0].de, 0);
    assert.equal(g.fatias.at(-1).ate, 360);
    assert.equal(g.total, 100);
  });

  test("mais de seis partes: as menores viram Outros, em cinza e por ultimo, com os nomes guardados", () => {
    const itens = ["A", "B", "C", "D", "E", "F", "G"].map((nome, i) => ({ nome, valor: 70 - i * 10 }));
    const g = pizza(itens);
    assert.equal(g.fatias.length, 6);
    assert.equal(g.fatias.at(-1).nome, "Outros");
    assert.equal(g.fatias.at(-1).cor, "serie-outros");
    assert.equal(g.fatias.at(-1).valor, 20 + 10);
    assert.deepEqual(g.fatias.at(-1).dentro, ["F", "G"]);
  });

  test("seis partes cabem sem Outros", () => {
    const g = pizza(["A", "B", "C", "D", "E", "F"].map((nome, i) => ({ nome, valor: 10 - i })));
    assert.equal(g.fatias.length, 6);
    assert.ok(!g.fatias.some((f) => f.nome === "Outros"));
  });

  test("zero, negativo e numero invalido ficam de fora; sem nada, a pizza diz que esta vazia", () => {
    const g = pizza([{ nome: "x", valor: 0 }, { nome: "y", valor: -3 }, { nome: "z", valor: Number.NaN }]);
    assert.equal(g.vazio, true);
    assert.equal(g.fatias.length, 0);
  });

  test("uma parte so vira o anel inteiro (um arco de 360 graus nao se desenharia)", () => {
    const g = pizza([{ nome: "Unica", valor: 5 }]);
    assert.equal(g.fatias[0].pct_texto, "100%");
    assert.match(g.fatias[0].caminho, /^M100,8 A92,92 0 1 1 100,192/);
  });

  test("os dados para o navegador levam valor, texto, cor e formato, sem caminhos", () => {
    const g = pizza([{ nome: "Ana", valor: 1500 }], { formatar: (n) => `R$ ${n}`, unidade: "vendidos", formato: "reais" });
    const dados = JSON.parse(g.dados);
    assert.equal(dados.formato, "reais");
    assert.equal(dados.total, "R$ 1500");
    assert.deepEqual(dados.fatias[0], { nome: "Ana", valor: 1500, texto: "R$ 1500", pct: 100, cor: "serie-1", dentro: null });
  });

  test("a fatia de mais de meia volta usa o arco grande", () => {
    assert.match(caminhoDaFatia(0, 270), / 0 1 1 /);
    assert.match(caminhoDaFatia(0, 90), / 0 0 1 /);
  });
});

describe("montanha", () => {
  test("leva a moldura (grade, eixo, margens) para a ilha React redesenhar", () => {
    const g = montanha([{ rotulo: "1/11", curto: "1/11", valor: 3 }, { rotulo: "2/11", curto: "2/11", valor: 5 }]);
    const m = JSON.parse(g.moldura);
    assert.equal(m.largura, 640);
    assert.equal(m.base, g.base);
    assert.equal(m.grade.length, 5);
    assert.equal(m.vazio, false);
    assert.deepEqual(JSON.parse(g.dados).map((p) => p[3]), ["3", "5"]);
  });
});
