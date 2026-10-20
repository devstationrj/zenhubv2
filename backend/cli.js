#!/usr/bin/env node
// Comandos de manutencao. Rodam no servidor ou na sua maquina, sem o painel no ar.
//
//   node backend/cli.js migrar
//   node backend/cli.js popular-inicial [--semanas 8]
//   node backend/cli.js criar-superusuario [--usuario guilherme]
//   node backend/cli.js trocar-senha <usuario>
//   node backend/cli.js coletar [--apenas meta_ads,youtube] [--forcar]
//   node backend/cli.js exportar-equipe      (escreve backend/banco/equipe/: pessoas, fotos, lider)
//   node backend/cli.js importar-equipe      (le essa pasta no servidor e grava no banco e em media/)
//   node backend/cli.js trello
//   node backend/cli.js google-ads-token
//   node backend/cli.js rd-marketing-token
//
// A senha nunca vai na linha de comando (ficaria no historico do terminal):
// e sempre perguntada, sem aparecer na tela.

import path from "node:path";
import readline from "node:readline";
import { parseArgs } from "node:util";

import { exportarEquipe, importarEquipe, PASTA_PADRAO as PASTA_DA_EQUIPE } from "./banco/equipe.js";
import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { popularInicial } from "./banco/semente.js";
import { carregarEnv, montarConfig } from "./config.js";
import * as contas from "./dominio/contas.js";
import { validarSenha } from "./dominio/senhas.js";
import { autorizarGoogleAds } from "./integracoes/autorizar_google.js";
import { autorizarRdMarketing } from "./integracoes/autorizar_rd.js";
import { criarServicoDeColeta } from "./integracoes/servico.js";
import { listarCards } from "./integracoes/trello.js";

carregarEnv();

// Entrada por pipe (echo "..." | node backend/cli.js ...): le tudo de uma vez e vai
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
      console.error("  - As duas não conferem.");
      continue;
    }
    return senha;
  }
}

const COMANDOS = {
  async migrar({ banco }) {
    const feitas = await migrar(banco);
    console.log(feitas.length ? `Migrações aplicadas: ${feitas.join(", ")}` : "Nada a fazer: o banco já esta em dia.");
  },

  async "popular-inicial"({ banco, config, opcoes }) {
    await migrar(banco);
    const semanas = Number(opcoes.semanas ?? 4);
    if (!Number.isInteger(semanas) || semanas < 0 || semanas > 52) throw new Error("--semanas precisa ser um número de 0 a 52");
    await popularInicial(banco, { semanas, fuso: config.fuso, escrever: (t) => console.log(t) });
  },

  async "criar-superusuario"({ banco, opcoes }) {
    await migrar(banco);
    const usuario = (opcoes.usuario ?? (await perguntar("Usuário: "))).trim();
    if (!usuario) throw new Error("O usuário não pode ficar vazio.");
    if (await contas.loginEmUso(banco, usuario)) throw new Error(`Ja existe uma conta chamada "${usuario}".`);
    const email = (await perguntar("E-mail (pode deixar vazio): ")).trim();
    const senha = await pedirSenha({ usuario, email });
    await contas.criarUsuario(banco, { username: usuario, email, senha, superusuario: true });
    console.log(`Superusuario "${usuario}" criado.`);
  },

  async "trocar-senha"({ banco, argumentos }) {
    await migrar(banco);
    const usuario = argumentos[0] ?? (await perguntar("Usuário: ")).trim();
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

  // A equipe (pessoas, fotos, lider, biografia) de uma maquina para outra: o banco e
  // as artes nao vao para o git, mas esta pasta vai. Ver backend/banco/equipe.js.
  async "exportar-equipe"({ banco, config }) {
    await migrar(banco);
    console.log(`Exportando a equipe para ${path.relative(config.raiz, PASTA_DA_EQUIPE)}/`);
    const pessoas = await exportarEquipe(banco, config, PASTA_DA_EQUIPE, (t) => console.log(t));
    console.log(`${pessoas.length} pessoa(s). Suba no git e, no servidor, rode: node backend/cli.js importar-equipe`);
  },

  async "importar-equipe"({ banco, config }) {
    await migrar(banco);
    const { criadas, atualizadas } = await importarEquipe(banco, config, PASTA_DA_EQUIPE, (t) => console.log(t));
    console.log(`Equipe importada: ${criadas} criada(s), ${atualizadas} atualizada(s).`);
  },

  async trello() {
    console.log(JSON.stringify({ cards: await listarCards() }, null, 2));
  },

  // Roda uma vez, na maquina de quem tem acesso ao Google Ads. O token que sai
  // nao expira, entao nao ha o que automatizar aqui.
  ["google-ads-token"]: Object.assign(async function () {
    const token = await autorizarGoogleAds(process.env);
    console.log("\nPronto. Copie a linha abaixo para o seu .env:\n");
    console.log(`GOOGLE_ADS_REFRESH_TOKEN=${token}\n`);
    console.log("Guarde como senha: quem tem este token entra na conta de anuncios.");
  }, { semBanco: true }),

  // A mesma coisa para o RD Station Marketing: uma vez, e o token nao expira.
  ["rd-marketing-token"]: Object.assign(async function () {
    const token = await autorizarRdMarketing(process.env);
    console.log("\nPronto. Copie a linha abaixo para o seu .env:\n");
    console.log(`RD_REFRESH_TOKEN=${token}\n`);
    console.log("Guarde como senha: quem tem este token le a conta do RD Station Marketing.");
  }, { semBanco: true }),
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

  // Quase todo comando mexe no banco, mas nem todos: pegar o refresh token do
  // Google so fala com o navegador. Abrir o banco a toa faria o comando morrer
  // em maquina onde o arquivo ainda nao existe ou nao e gravavel.
  if (comando.semBanco) {
    await comando({ config, opcoes, argumentos });
    return;
  }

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
