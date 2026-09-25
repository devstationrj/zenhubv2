#!/usr/bin/env node
// Comandos de manutencao. Rodam no servidor ou na sua maquina, sem o painel no ar.
//
//   node cli.js migrar
//   node cli.js popular-inicial [--semanas 8]
//   node cli.js criar-superusuario [--usuario guilherme]
//   node cli.js trocar-senha <usuario>
//   node cli.js coletar [--apenas meta_ads,youtube] [--forcar]
//   node cli.js trello
//
// A senha nunca vai na linha de comando (ficaria no historico do terminal):
// e sempre perguntada, sem aparecer na tela.

import readline from "node:readline";
import { parseArgs } from "node:util";

import { abrirBanco } from "./src/banco/index.js";
import { migrar } from "./src/banco/migracoes.js";
import { popularInicial } from "./src/banco/semente.js";
import { carregarEnv, montarConfig } from "./src/config.js";
import * as contas from "./src/dominio/contas.js";
import { validarSenha } from "./src/dominio/senhas.js";
import { criarServicoDeColeta } from "./src/integracoes/servico.js";
import { listarCards } from "./src/integracoes/trello.js";

carregarEnv();

// Entrada por pipe (echo "..." | node cli.js ...): le tudo de uma vez e vai
// entregando uma linha por pergunta. Uma interface nova por pergunta perderia
// as linhas seguintes, que o Node ja teria lido.
let linhasDoPipe = null;

async function lerLinhasDoPipe() {
  linhasDoPipe = [];
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const linha of rl) linhasDoPipe.push(linha);
  // O PowerShell 5 poe um BOM invisivel na frente do que vai por pipe.
  if (linhasDoPipe.length) linhasDoPipe[0] = linhasDoPipe[0].replace(/^﻿/, "");
}

/** Pergunta no terminal. `oculto` esconde o que a pessoa digita (senha). */
async function perguntar(texto, { oculto = false } = {}) {
  const saida = process.stdout;

  if (!process.stdin.isTTY) {
    if (linhasDoPipe === null) await lerLinhasDoPipe();
    saida.write(texto);
    saida.write("\n");
    return linhasDoPipe.shift() ?? "";
  }

  return new Promise((resolver) => {
    const rl = readline.createInterface({ input: process.stdin, output: saida, terminal: true });
    if (oculto) {
      // Deixa passar so a pergunta; o que a pessoa digita nao volta para a tela.
      rl._writeToOutput = (s) => {
        if (s.includes(texto)) saida.write(s);
      };
    }
    rl.question(texto, (resposta) => {
      rl.close();
      if (oculto) saida.write("\n");
      resolver(resposta);
    });
  });
}

async function pedirSenha(pessoa) {
  for (let tentativa = 0; ; tentativa++) {
    // Sem terminal (pipe) nao ha como o usuario corrigir: melhor parar do que ficar em laco.
    if (!process.stdin.isTTY && tentativa >= 3) throw new Error("Senha recusada; ajuste a entrada e tente de novo.");
    const senha = await perguntar("Senha: ", { oculto: true });
    const motivos = validarSenha(senha, pessoa);
    if (motivos.length) {
      console.error(motivos.map((m) => `  - ${m}`).join("\n"));
      continue;
    }
    if (senha !== (await perguntar("Repita a senha: ", { oculto: true }))) {
      console.error("  - As duas nao conferem.");
      continue;
    }
    return senha;
  }
}

const COMANDOS = {
  async migrar({ banco }) {
    const feitas = await migrar(banco);
    console.log(feitas.length ? `Migracoes aplicadas: ${feitas.join(", ")}` : "Nada a fazer: o banco ja esta em dia.");
  },

  async "popular-inicial"({ banco, config, opcoes }) {
    await migrar(banco);
    const semanas = Number(opcoes.semanas ?? 4);
    if (!Number.isInteger(semanas) || semanas < 0 || semanas > 52) throw new Error("--semanas precisa ser um numero de 0 a 52");
    await popularInicial(banco, { semanas, fuso: config.fuso, escrever: (t) => console.log(t) });
  },

  async "criar-superusuario"({ banco, opcoes }) {
    await migrar(banco);
    const usuario = (opcoes.usuario ?? (await perguntar("Usuario: "))).trim();
    if (!usuario) throw new Error("O usuario nao pode ficar vazio.");
    if (await contas.loginEmUso(banco, usuario)) throw new Error(`Ja existe uma conta chamada "${usuario}".`);
    const email = (await perguntar("E-mail (pode deixar vazio): ")).trim();
    const senha = await pedirSenha({ usuario, email });
    await contas.criarUsuario(banco, { username: usuario, email, senha, superusuario: true });
    console.log(`Superusuario "${usuario}" criado.`);
  },

  async "trocar-senha"({ banco, argumentos }) {
    await migrar(banco);
    const usuario = argumentos[0] ?? (await perguntar("Usuario: ")).trim();
    const conta = await contas.buscarPorUsername(banco, usuario);
    if (!conta) throw new Error(`Nao existe conta chamada "${usuario}".`);
    const senha = await pedirSenha({ usuario, email: conta.email });
    await contas.definirSenha(banco, conta.id, senha);
    await contas.destruirSessoesDoUsuario(banco, conta.id);
    console.log(`Senha de "${usuario}" trocada; as sessoes abertas foram encerradas.`);
  },

  async coletar({ banco, config, opcoes }) {
    await migrar(banco);
    const servico = criarServicoDeColeta({ banco, fuso: config.fuso });
    const chaves = opcoes.apenas ? opcoes.apenas.split(",").map((c) => c.trim()).filter(Boolean) : undefined;
    // A rotina manual/cron busca de novo; so o piso de 30 s de protecao vale.
    const resultados = await servico.coletar({ chaves, forcar: true });
    for (const r of resultados) {
      const frases = {
        gravado: `${r.nome}: gravado.`,
        sem_chave: `${r.nome}: sem credencial no .env, pulando.`,
        vazia: `${r.nome}: configurada, mas a API nao devolveu dado no periodo.`,
        fresca: `${r.nome}: buscada ha instantes, mantida.`,
        manual: `${r.nome}: ha lancamento feito a mao neste mes; a coleta nao o sobrescreve.`,
        falhou: `${r.nome}: falhou — ${r.erro}`,
      };
      (r.situacao === "falhou" ? console.error : console.log)(frases[r.situacao] ?? `${r.nome}: ${r.situacao}`);
    }
    if (resultados.some((r) => r.situacao === "falhou")) process.exitCode = 1;
  },

  async trello() {
    console.log(JSON.stringify({ cards: await listarCards() }, null, 2));
  },
};

async function principal() {
  const { values: opcoes, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      semanas: { type: "string" }, usuario: { type: "string" }, apenas: { type: "string" }, forcar: { type: "boolean" },
    },
  });
  const [nome, ...argumentos] = positionals;
  const comando = COMANDOS[nome];
  if (!comando) {
    console.error(`Comando desconhecido${nome ? `: ${nome}` : ""}.\nUse: ${Object.keys(COMANDOS).join(", ")}`);
    process.exit(2);
  }

  const config = montarConfig({ ...process.env, DEBUG: process.env.DEBUG ?? "True" }); // comandos nao exigem SECRET_KEY de producao
  const banco = abrirBanco(config.bancoUrl, config.raiz);
  try {
    await comando({ banco, config, opcoes, argumentos });
  } finally {
    await banco.fechar();
  }
}

principal().catch((erro) => {
  console.error(`Erro: ${erro.message}`);
  process.exit(1);
});
