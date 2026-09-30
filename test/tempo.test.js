import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  agoraParaBanco, bancoParaDate, corteEmMinutos, dataValida, diaDaSemana, diferencaDias,
  hojeNoFuso, inicioDaSemana, instanteParaBanco, minutosDesde, primeiroDoMes, somarDias,
} from "../backend/dominio/tempo.js";

describe("dias", () => {
  test("hoje no fuso da empresa nao e o dia do servidor", () => {
    // 01:30 UTC de 26/09 ainda e noite de 25/09 em Sao Paulo (UTC-3)
    assert.equal(hojeNoFuso("America/Sao_Paulo", new Date("2026-09-26T01:30:00Z")), "2026-09-25");
    assert.equal(hojeNoFuso("America/Sao_Paulo", new Date("2026-09-26T03:00:00Z")), "2026-09-26");
  });

  test("valida so datas que existem", () => {
    assert.ok(dataValida("2026-02-28"));
    assert.ok(!dataValida("2026-02-30"));
    assert.ok(!dataValida("25/09/2026"));
    assert.ok(!dataValida(null));
  });

  test("soma dias atravessando mes e ano, e recusa o que sai do calendario", () => {
    assert.equal(somarDias("2026-09-25", 10), "2026-10-05");
    assert.equal(somarDias("2026-01-01", -1), "2025-12-31");
    assert.equal(somarDias("2026-09-25", 1e12), null);
  });

  test("a semana comeca no domingo", () => {
    assert.equal(diaDaSemana("2026-09-27"), 0); // domingo
    assert.equal(inicioDaSemana("2026-09-27"), "2026-09-27");
    assert.equal(inicioDaSemana("2026-09-25"), "2026-09-20"); // sexta -> domingo anterior
    assert.equal(inicioDaSemana("2026-09-21"), "2026-09-20"); // segunda
  });

  test("diferenca de dias e primeiro do mes", () => {
    assert.equal(diferencaDias("2026-09-25", "2026-09-28"), 3);
    assert.equal(diferencaDias("2026-09-25", "2026-09-20"), -5);
    assert.equal(primeiroDoMes("2026-09-25"), "2026-09-01");
  });
});

describe("data e hora no banco", () => {
  test("formato AAAA-MM-DD HH:MM:SS.ffffff em UTC", () => {
    assert.match(agoraParaBanco(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{6}$/);
    assert.equal(instanteParaBanco(new Date("2026-09-25T14:03:20.684Z")), "2026-09-25 14:03:20.684000");
  });

  test("agoraParaBanco e estritamente crescente, mesmo no mesmo milissegundo", () => {
    const lista = Array.from({ length: 200 }, () => agoraParaBanco());
    for (let i = 1; i < lista.length; i++) {
      assert.ok(lista[i - 1] < lista[i], `${lista[i - 1]} < ${lista[i]}`);
    }
  });

  test("uma data futura em instanteParaBanco nao empurra os proximos 'agoras'", () => {
    instanteParaBanco(new Date(Date.now() + 14 * 86_400_000));
    const agora = agoraParaBanco();
    const limite = instanteParaBanco(new Date(Date.now() + 60_000));
    assert.ok(agora < limite, `${agora} deveria ser de agora, nao de daqui a 14 dias`);
  });

  test("le de volta como Date e conta minutos", () => {
    assert.equal(bancoParaDate("2026-09-25 14:03:20.684000").toISOString(), "2026-09-25T14:03:20.684Z");
    assert.equal(bancoParaDate("2026-09-25T14:03:20+00:00").toISOString(), "2026-09-25T14:03:20.000Z");
    assert.equal(bancoParaDate("lixo"), null);
    assert.equal(minutosDesde("2026-09-25 14:00:00.000000", new Date("2026-09-25T14:07:30Z")), 7);
    assert.equal(minutosDesde(null), Infinity);
  });

  test("o corte compara direito com o que esta gravado", () => {
    const agora = new Date("2026-09-25T14:10:00Z");
    const corte = corteEmMinutos(5, agora);
    assert.equal(corte, "2026-09-25 14:05:00.000000");
    assert.ok("2026-09-25 14:07:00.000000" >= corte);
    assert.ok("2026-09-25 14:04:59.999999" < corte);
  });
});
