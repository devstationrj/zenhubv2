import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { construir, construirPacotes } from "../frontend/fonte/construir.mjs";

// O esbuild consulta os diretórios acima da entrada para resolver pacotes. As
// entradas ficam no projeto, onde essa leitura também funciona no sandbox.
const PASTA_TESTES = path.dirname(fileURLToPath(import.meta.url));
const PREFIXO = ".react-build-";

async function limpar(pasta) {
  const absoluto = path.resolve(pasta);
  if (path.dirname(absoluto) !== PASTA_TESTES || !path.basename(absoluto).startsWith(PREFIXO)) {
    throw new Error("A limpeza do build deve ficar na pasta temporária deste teste.");
  }
  await rm(absoluto, { recursive: true, force: true });
}

test("falha de compilação preserva todos os pacotes publicados", async () => {
  const pasta = await mkdtemp(path.join(PASTA_TESTES, PREFIXO));
  try {
    const pacotes = ["valido", "invalido"].map((nome) => ({
      fonte: path.join(pasta, `${nome}.jsx`),
      saida: path.join(pasta, `${nome}.js`),
    }));
    await writeFile(pacotes[0].fonte, 'console.log("novo");');
    await writeFile(pacotes[1].fonte, "const quebrado = ;");
    for (const pacote of pacotes) await writeFile(pacote.saida, "pacote anterior");

    await assert.rejects(construirPacotes(pacotes), (erro) => {
      assert.equal(erro.errors?.length, 1, "uma falha de sintaxe, sem falhas de acesso ao diretório");
      const diagnostico = erro.errors[0];
      assert.equal(path.resolve(diagnostico.location.file), pacotes[1].fonte);
      assert.equal(diagnostico.location.lineText, "const quebrado = ;");
      assert.match(diagnostico.text, /Unexpected ";"/);
      return true;
    });
    for (const pacote of pacotes) assert.equal(await readFile(pacote.saida, "utf8"), "pacote anterior");
    assert.equal((await readdir(pasta)).filter((nome) => nome.endsWith(".tmp")).length, 0);
  } finally {
    await limpar(pasta);
  }
});

test("comparar não grava e publicar substitui o pacote completo", async () => {
  const pasta = await mkdtemp(path.join(PASTA_TESTES, PREFIXO));
  try {
    const pacote = { fonte: path.join(pasta, "fonte.jsx"), saida: path.join(pasta, "pacote.js") };
    await writeFile(pacote.fonte, 'console.log("ação em português");');
    await writeFile(pacote.saida, "pacote anterior");

    const resultado = await construir(pacote, { gravar: false });
    assert.equal(await readFile(pacote.saida, "utf8"), "pacote anterior");
    await construirPacotes([pacote]);
    assert.equal(await readFile(pacote.saida, "utf8"), resultado.outputFiles[0].text);
    assert.match(resultado.outputFiles[0].text, /ação em português/);
    assert.equal((await readdir(pasta)).filter((nome) => nome.endsWith(".tmp")).length, 0);
  } finally {
    await limpar(pasta);
  }
});
