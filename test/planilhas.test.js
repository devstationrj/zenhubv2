import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { dataDaPlanilha, explorarPlanilha, lerPlanilha, LIMITE_CSV, numeroDaPlanilha } from "../backend/dominio/planilhas.js";

const ler = (texto, nome = "equipe.csv") => lerPlanilha(Buffer.from(texto, "utf8"), nome);

describe("CSV das equipes", () => {
  test("Excel brasileiro: BOM, sep=, CRLF, decimais, datas e formulas preservadas como texto", () => {
    const base = ler('\uFEFFsep=;\r\nData;Equipe;Valor;Observação\r\n10/11/2026;Marketing;"R$ 1.234,56";"=SOMA(A1:A2)"\r\n2026-11-11;Comercial;-20,50;"Ação, revisão"\r\n', "EQUIPE.CSV");
    assert.deepEqual(base.colunas, [
      { titulo: "Data", tipo: "data" }, { titulo: "Equipe", tipo: "texto" },
      { titulo: "Valor", tipo: "numero" }, { titulo: "Observação", tipo: "texto" },
    ]);
    assert.deepEqual(base.linhas, [
      ["10/11/2026", "Marketing", "R$ 1.234,56", "=SOMA(A1:A2)"],
      ["2026-11-11", "Comercial", "-20,50", "Ação, revisão"],
    ]);
    assert.match(base.hash, /^[a-f0-9]{64}$/);
  });

  test("detecta virgula ou tabulacao e ignora separadores dentro das aspas", () => {
    const virgula = ler('"Equipe; setor; grupo",Valor\n"Marketing; conteúdo",12.50\nComercial,0');
    assert.deepEqual(virgula.colunas, [{ titulo: "Equipe; setor; grupo", tipo: "texto" }, { titulo: "Valor", tipo: "numero" }]);
    assert.deepEqual(virgula.linhas, [["Marketing; conteúdo", "12.50"], ["Comercial", "0"]]);
    assert.deepEqual(ler('Nome\tMeta\rAna\t10\rBia\t20').linhas, [["Ana", "10"], ["Bia", "20"]]);
  });

  test("aspas duplicadas, linhas internas e ultima celula vazia sobrevivem a importacao", () => {
    const base = ler('Nome,Descrição,Extra\r\nAna,"Revisar ""Arte""\r\nSegunda linha",\r\nBia,"Concluído"  ,fim');
    assert.deepEqual(base.linhas, [["Ana", 'Revisar "Arte"\r\nSegunda linha', ""], ["Bia", "Concluído", "fim"]]);
  });

  test("linhas vazias iniciais e finais nao confundem o cabecalho nem criam registros", () => {
    const base = ler('\uFEFF\r\n  \r\nNome,Valor\r\nAna,10\r\n,\r\n\r\n');
    assert.deepEqual(base.colunas.map((c) => c.titulo), ["Nome", "Valor"]);
    assert.deepEqual(base.linhas, [["Ana", "10"]]);
    assert.deepEqual(ler('\nsep=;\rNome;Valor\rAna;10').linhas, [["Ana", "10"]]);
  });

  test("exportacao antiga do Excel em Windows-1252 preserva os acentos", () => {
    const base = lerPlanilha(Buffer.from("A\xe7\xe3o;Valor\r\nRevis\xe3o;10", "latin1"), "antigo.csv");
    assert.deepEqual(base.colunas.map((c) => c.titulo), ["Ação", "Valor"]);
    assert.equal(base.linhas[0][0], "Revisão");
  });

  test("o hash depende do conteudo, preserva ordem e independe de delimitador ou nome", () => {
    const original = ler("Nome;Valor\nAna;10\nBia;20", "primeira.csv");
    const outro = ler("Nome,Valor\r\nAna,10\r\nBia,20\r\n", "outra.csv");
    assert.equal(original.hash, outro.hash);
    assert.notEqual(original.hash, ler("Nome;Valor\nBia;20\nAna;10").hash);
  });

  test("coluna parcialmente vazia mantem tipo; coluna vazia ou misturada fica textual", () => {
    const base = ler("Data;Valor;Vazia;Mista\n10/11/2026;10;;10\n;;;indefinido");
    assert.deepEqual(base.colunas.map((c) => c.tipo), ["data", "numero", "texto", "texto"]);
    assert.deepEqual(ler("Nome\nAna").linhas, [["Ana"]]);
  });

  test("recusa extensao, arquivo vazio, binario e tamanho acima de 2 MB", () => {
    assert.throws(() => ler("a\nb", "equipe.xlsx"), /CSV exportado/);
    assert.throws(() => ler(""), /vazio/);
    assert.throws(() => ler("a\nb\u0000"), /CSV de texto/);
    assert.throws(() => lerPlanilha(Buffer.alloc(LIMITE_CSV + 1, 65), "grande.csv"), /2 MB/);
  });

  test("recusa aspas abertas, aspas em campo livre e texto depois do fechamento", () => {
    for (const texto of ['Nome;Valor\nAna;"aberto', 'Nome;Valor\nA"na;10', 'Nome;Valor\n"Ana"x;10']) {
      assert.throws(() => ler(texto), /aspas/);
    }
  });

  test("recusa cabecalhos ausentes, repetidos, vazios ou longos e linhas irregulares", () => {
    assert.throws(() => ler("Nome;Valor"), /pelo menos uma linha/);
    assert.throws(() => ler("Nome;nome\nAna;Bia"), /diferentes/);
    assert.throws(() => ler("Nome;\nAna;10"), /título/);
    assert.throws(() => ler(`${"x".repeat(101)}\nAna`), /100 caracteres/);
    assert.throws(() => ler("Nome;Valor\nAna;10;extra"), /quantidade diferente/);
    assert.throws(() => ler("Nome;Valor\nAna"), /quantidade diferente/);
  });

  test("limites de colunas, caracteres e registros sao aplicados antes de guardar a base", () => {
    const tabela = (n) => `${Array.from({ length: n }, (_, i) => `C${i}`).join(";")}\n${Array(n).fill("0").join(";")}`;
    assert.equal(ler(tabela(50)).colunas.length, 50);
    assert.throws(() => ler(tabela(51)), /50 colunas/);
    assert.equal(ler(`Nome\n${"x".repeat(2000)}`).linhas[0][0].length, 2000);
    assert.throws(() => ler(`Nome\n${"x".repeat(2001)}`), /2000 caracteres/);
    assert.equal(ler(`Nome\n${Array(10000).fill("Ana").join("\n")}`).linhas.length, 10000);
    assert.throws(() => ler(`Nome\n${Array(10001).fill("Ana").join("\n")}`), /10\.000 linhas/);
  });
});

describe("valores das planilhas", () => {
  test("numeros brasileiros, moeda, percentuais e negativos mantem o valor", () => {
    for (const [texto, esperado] of [["1.234,56", 1234.56], ["R$ -2.000,50", -2000.5], ["15,5%", 15.5], ["1.234", 1234], ["12.50", 12.5], ["-0,25", -0.25], [" R$\u00a010,00 ", 10], ["0", 0]]) {
      assert.equal(numeroDaPlanilha(texto), esperado, texto);
    }
    for (const texto of ["", "  ", "R$", "1.23,45", "1,2,3", "1e3", "Infinity", "1000000000000001", "=1+1", "10 unidades"]) assert.equal(numeroDaPlanilha(texto), null, texto);
  });

  test("datas brasileiras e ISO sao normalizadas, com dias impossiveis recusados", () => {
    assert.equal(dataDaPlanilha(" 10/11/2026 "), "2026-11-10");
    assert.equal(dataDaPlanilha("2026-11-10"), "2026-11-10");
    assert.equal(dataDaPlanilha("29/02/2024"), "2024-02-29");
    for (const texto of ["29/02/2026", "31/11/2026", "2026-13-01", "1/2/2026", "10/11/26", "2026-11-10T00:00:00Z", ""]) assert.equal(dataDaPlanilha(texto), null, texto);
  });
});

describe("exploracao interativa", () => {
  const csv = "Data;Equipe;Valor;Pessoa\n11/11/2026;Marketing;10;Ana\n10/11/2026;Comercial;-5;Bia\n11/11/2026;Marketing;30;Caio\n12/11/2026;Comercial;;Bia\n;Marketing;0;ANA";

  test("soma por data ordena cronologicamente e conserva vazio, zero e negativo", () => {
    const base = ler(csv), copia = JSON.stringify(base);
    const r = explorarPlanilha(base);
    assert.equal(r.temporal, true);
    assert.equal(r.dimensao, 0);
    assert.equal(r.medida, "2");
    assert.equal(r.total, 35);
    assert.equal(r.quantidade, 5);
    assert.deepEqual(r.agregados, [
      { nome: "2026-11-10", valor: -5 }, { nome: "2026-11-11", valor: 40 },
      { nome: "2026-11-12", valor: 0 }, { nome: "Sem data", valor: 0 },
    ]);
    assert.equal(JSON.stringify(base), copia, "explorar nao altera a base importada");
  });

  test("media ignora celulas vazias e usa a quantidade real de valores de cada grupo", () => {
    const r = explorarPlanilha(ler(csv), { dimensao: "1", operacao: "media" });
    assert.equal(r.total, 8.75);
    assert.equal(r.operacao, "media");
    assert.deepEqual(r.agregados, [{ nome: "Marketing", valor: 40 / 3 }, { nome: "Comercial", valor: -5 }]);
  });

  test("contagem conta registros inclusive sem medida e ordena por quantidade", () => {
    const r = explorarPlanilha(ler(csv), { dimensao: "1", medida: "contagem", operacao: "media" });
    assert.equal(r.total, 5);
    assert.equal(r.rotulo, "Registros");
    assert.equal(r.medida, "contagem");
    assert.equal(r.operacao, "soma");
    assert.deepEqual(r.agregados, [{ nome: "Marketing", valor: 3 }, { nome: "Comercial", valor: 2 }]);
  });

  test("busca sem distinguir caixa combina com filtro exato de coluna", () => {
    const base = ler(csv);
    const busca = explorarPlanilha(base, { busca: " ana ", coluna: "1", valor: "Marketing" });
    assert.equal(busca.quantidade, 2);
    assert.equal(busca.total, 10);
    assert.equal(busca.busca, "ana");
    assert.deepEqual(busca.opcoesFiltro, ["Comercial", "Marketing"]);
    assert.equal(explorarPlanilha(base, { coluna: "1", valor: "marketing" }).quantidade, 0, "o filtro e exato");
    assert.equal(explorarPlanilha(base, { coluna: "999", valor: "inexistente" }).quantidade, 5);
    assert.equal(explorarPlanilha(base, { coluna: "1", valor: "" }).quantidade, 5);
  });

  test("resultado vazio tem total zero e paginacao valida; seletores invalidos recebem padrao", () => {
    const vazio = explorarPlanilha(ler(csv), { busca: "nao existe", operacao: "media", pagina: "999" });
    assert.equal(vazio.total, 0);
    assert.equal(vazio.quantidade, 0);
    assert.equal(vazio.pagina, 1);
    assert.equal(vazio.paginas, 1);
    assert.deepEqual(vazio.agregados, []);
    assert.deepEqual(vazio.linhas, []);
    const invalido = explorarPlanilha(ler(csv), { dimensao: "-1", medida: "99", operacao: "desconhecida" });
    assert.equal(invalido.dimensao, 0);
    assert.equal(invalido.medida, "2");
    assert.equal(invalido.operacao, "soma");
    assert.equal(explorarPlanilha(ler(csv), { medida: "1" }).medida, "contagem", "coluna textual nao vira numero");
  });

  test("paginas de 50 registros conservam ordem e limites mesmo apos filtrar", () => {
    const base = ler(`Nome;Grupo;Valor\n${Array.from({ length: 123 }, (_, i) => `Pessoa ${i};${i < 75 ? "A" : "B"};${i}`).join("\n")}`);
    const segunda = explorarPlanilha(base, { pagina: "2" });
    assert.equal(segunda.paginas, 3);
    assert.equal(segunda.linhas.length, 50);
    assert.equal(segunda.linhas[0][0], "Pessoa 50");
    const ultima = explorarPlanilha(base, { pagina: "999" });
    assert.equal(ultima.pagina, 3);
    assert.equal(ultima.linhas.length, 23);
    assert.equal(explorarPlanilha(base, { pagina: "-3" }).pagina, 1);
    assert.equal(explorarPlanilha(base, { pagina: "lixo" }).pagina, 1);
    const filtrada = explorarPlanilha(base, { coluna: "1", valor: "A", pagina: "2" });
    assert.equal(filtrada.paginas, 2);
    assert.equal(filtrada.linhas.length, 25);
    assert.equal(filtrada.quantidade, 75);
  });

  test("base sem colunas numericas usa contagem e grupo vazio vira Sem valor", () => {
    const r = explorarPlanilha(ler("Equipe;Pessoa\n;Ana\nMarketing;Bia\nMarketing;Caio"));
    assert.equal(r.medida, "contagem");
    assert.equal(r.total, 3);
    assert.deepEqual(r.agregados, [{ nome: "Marketing", valor: 2 }, { nome: "Sem valor", valor: 1 }]);
  });
});
