// A lista da Administração usa os mesmos dados e permissões do cadastro.
// Filtra antes de paginar; vínculos com várias equipes nunca duplicam uma pessoa.
import { iniciaisDe } from "./equipes.js";
import { nivelDe, podeMexerNaConta } from "./permissoes.js";

const TAMANHOS = [6, 10, 20, 50];
const SITUACOES = new Set(["todos", "ativos", "bloqueados", "inativos", "sem_acesso"]);
const texto = (valor) => typeof valor === "string" ? valor : "";
const normalizar = (valor) => String(valor ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");

function numerosDasPaginas(pagina, paginas) {
  if (paginas <= 7) return Array.from({ length: paginas }, (_, i) => i + 1);
  const numeros = [...new Set([1, paginas, ...Array.from({ length: 5 }, (_, i) => pagina + i - 2).filter((n) => n >= 1 && n <= paginas)])].sort((a, b) => a - b);
  return numeros.flatMap((n, i) => i && n - numeros[i - 1] > 1 ? [null, n] : [n]);
}

export function listaDePessoas(pessoas, equipes, usuario, consulta = {}) {
  const busca = texto(consulta.q).trim().slice(0, 120);
  const situacao = SITUACOES.has(consulta.situacao) ? consulta.situacao : "todos";
  const tamanho = texto(consulta.por_pagina);
  const porPagina = TAMANHOS.includes(Number(tamanho)) ? Number(tamanho) : 6;
  const numero = texto(consulta.pagina);
  const pedida = /^\d{1,10}$/.test(numero) && Number(numero) > 0 ? Number(numero) : 1;
  const equipesDaPessoa = new Map();
  for (const equipe of equipes) {
    for (const pessoa of [equipe.lider, ...equipe.membros].filter(Boolean)) {
      if (!equipesDaPessoa.has(pessoa.id)) equipesDaPessoa.set(pessoa.id, new Map());
      equipesDaPessoa.get(pessoa.id).set(equipe.id, { id: equipe.id, nome: equipe.nome, cor: equipe.cor });
    }
  }

  const termo = normalizar(busca);
  const linhas = pessoas.map((pessoa) => {
    const conta = pessoa.conta;
    return {
      pessoa, conta, nivel: conta ? nivelDe(conta) : "sem acesso",
      bloqueada: Boolean(conta && !conta.is_active),
      pode_mexer: !conta || podeMexerNaConta(usuario, conta), sou_eu: conta?.id === usuario.id,
      iniciais: iniciaisDe(pessoa.nome), equipes: [...(equipesDaPessoa.get(pessoa.id)?.values() ?? [])],
    };
  }).filter((l) => {
    if (situacao === "ativos" && (!l.pessoa.ativo || l.bloqueada)) return false;
    if (situacao === "bloqueados" && !l.bloqueada) return false;
    if (situacao === "inativos" && l.pessoa.ativo) return false;
    if (situacao === "sem_acesso" && l.conta) return false;
    const termos = [l.pessoa.nome, l.pessoa.area, l.conta?.username, l.conta?.email, l.nivel,
      ...(l.conta?.grupos ?? []), ...l.equipes.map((e) => e.nome)].join(" ");
    return !termo || normalizar(termos).includes(termo);
  });

  const total = linhas.length;
  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginas, pedida);
  const deslocamento = (pagina - 1) * porPagina;
  return {
    linhas: linhas.slice(deslocamento, deslocamento + porPagina),
    usuarios: {
      busca, situacao, por_pagina: porPagina, pagina, paginas, total, total_geral: pessoas.length,
      inicio: total ? deslocamento + 1 : 0, fim: Math.min(total, deslocamento + porPagina),
      paginacao: numerosDasPaginas(pagina, paginas).map((n) => ({ numero: n, atual: n === pagina })),
    },
  };
}
