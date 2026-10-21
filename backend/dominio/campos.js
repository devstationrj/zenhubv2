// Limpar e validar o valor de um campo.
//
// Recebe o que veio do formulario (sempre texto, ou nada) e devolve
// { valor } pronto para gravar, ou { erro } com a mensagem que vai para a tela.
// As mensagens seguem o mesmo tom das do Django, que a equipe ja conhecia.

import { dataValida } from "./tempo.js";

const OBRIGATORIO = "Este campo é obrigatório.";

const vazio = (bruto) => bruto === undefined || bruto === null || String(bruto).trim() === "";

function textoSimples(campo, bruto) {
  const valor = String(bruto ?? "").trim();
  if (valor === "") return campo.branco ? { valor: "" } : { erro: OBRIGATORIO };
  if (campo.max && [...valor].length > campo.max) {
    return {
      erro: `Certifique-se de que o valor tenha no máximo ${campo.max} caracteres (ele possui ${[...valor].length}).`,
    };
  }
  return { valor };
}

function url(valor) {
  try {
    const u = new URL(valor);
    return (u.protocol === "http:" || u.protocol === "https:") && Boolean(u.hostname);
  } catch {
    return false;
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function numeroDe(bruto) {
  let t = String(bruto).trim();
  // "1.234,56" (jeito brasileiro) e "1234.56" convivem: com virgula, o ponto e milhar.
  // Sem virgula, "10.000" e "1.500" tambem sao milhar (dez mil, mil e quinhentos):
  // lidos como decimal, gravariam 10 e 1,5 sem ninguem perceber.
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  return /^-?\d+(\.\d+)?$/.test(t) ? t : null;
}

/**
 * @param {object} campo   descritor (ver modelos.js)
 * @param {*}      bruto   o que veio do formulario
 * @param {object} [ctx]   { opcoesDaRelacao: Set<number> } para campos de relacao
 */
export function limparCampo(campo, bruto, ctx = {}) {
  switch (campo.tipo) {
    case "texto":
    case "longo": {
      const r = textoSimples(campo, bruto);
      if (r.erro || r.valor === "") return r;
      if (campo.url && !url(r.valor)) return { erro: "Informe uma URL válida." };
      if (campo.email && !EMAIL.test(r.valor)) return { erro: "Informe um endereço de email válido." };
      return r;
    }

    case "escolha": {
      const valor = String(bruto ?? "").trim();
      if (valor === "") return campo.branco ? { valor: "" } : { erro: OBRIGATORIO };
      if (!campo.opcoes.some(([v]) => v === valor)) {
        return { erro: `Faça uma escolha válida. ${valor} não é uma das escolhas disponíveis.` };
      }
      return { valor };
    }

    case "inteiro": {
      // Vazio nao vira zero em silencio: quem apaga o numero precisa dizer que quer.
      if (vazio(bruto)) return campo.nulo ? { valor: null } : { erro: OBRIGATORIO };
      const t = String(bruto).trim();
      if (!/^-?\d+$/.test(t)) return { erro: "Informe um número inteiro." };
      const n = Number(t);
      if (n < campo.min) return { erro: `Certifique-se de que este valor seja maior ou igual a ${campo.min}.` };
      if (n > campo.max) return { erro: `Certifique-se de que este valor seja menor ou igual a ${campo.max}.` };
      return { valor: n };
    }

    case "decimal": {
      if (vazio(bruto)) return campo.nulo ? { valor: null } : { erro: OBRIGATORIO };
      const t = numeroDe(bruto);
      if (t === null) return { erro: "Informe um número." };
      const [inteira, fracao = ""] = t.replace("-", "").split(".");
      if (t.startsWith("-")) return { erro: "Certifique-se de que este valor seja maior ou igual a 0." };
      if (fracao.replace(/0+$/, "").length > campo.casas) {
        return { erro: `Certifique-se de que não haja mais de ${campo.casas} casas decimais.` };
      }
      if (inteira.replace(/^0+(?=\d)/, "").length > campo.digitos - campo.casas) {
        return { erro: `Certifique-se de que não haja mais de ${campo.digitos - campo.casas} dígitos antes do ponto decimal.` };
      }
      return { valor: Number(Number(t).toFixed(campo.casas)) };
    }

    case "data": {
      if (vazio(bruto)) return campo.nulo ? { valor: null } : { erro: OBRIGATORIO };
      const t = String(bruto).trim();
      if (!dataValida(t)) return { erro: "Informe uma data válida." };
      return { valor: campo.diaUm ? `${t.slice(0, 7)}-01` : t };
    }

    case "hora": {
      if (vazio(bruto)) return campo.nulo ? { valor: null } : { erro: OBRIGATORIO };
      const m = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(String(bruto).trim());
      if (!m || Number(m[1]) > 23 || Number(m[2]) > 59 || Number(m[3] ?? 0) > 59) {
        return { erro: "Informe uma hora válida." };
      }
      return { valor: `${m[1]}:${m[2]}:${m[3] ?? "00"}` };
    }

    case "booleano": {
      const t = String(bruto ?? "").toLowerCase();
      return { valor: ["on", "true", "1", "sim"].includes(t) };
    }

    case "senha": {
      // Sem trim: espaco no comeco ou no fim faz parte da senha.
      const valor = String(bruto ?? "");
      if (valor === "") return campo.branco ? { valor: "" } : { erro: OBRIGATORIO };
      if (valor.length > 128) return { erro: "A senha pode ter no máximo 128 caracteres." };
      return { valor };
    }

    case "relacao": {
      if (vazio(bruto)) return campo.nulo ? { valor: null } : { erro: OBRIGATORIO };
      const t = String(bruto).trim();
      const id = /^\d{1,15}$/.test(t) ? Number(t) : null;
      if (id === null || (ctx.opcoesDaRelacao && !ctx.opcoesDaRelacao.has(id))) {
        return { erro: "Faça uma escolha válida. Sua escolha não é uma das disponíveis." };
      }
      return { valor: id };
    }

    case "multipla": {
      // Varias caixas marcadas: cada valor precisa ser uma das opcoes (ids, como texto).
      const lista = [].concat(bruto ?? []).map((v) => String(v).trim()).filter(Boolean);
      const validos = new Set((campo.opcoes ?? []).map(([v]) => String(v)));
      if (lista.some((v) => !validos.has(v))) return { erro: "Faça uma escolha válida. Um dos itens marcados não existe." };
      if (!lista.length && !campo.branco) return { erro: "Marque ao menos um item." };
      return { valor: [...new Set(lista)].map((v) => (campo.numerico ? Number(v) : v)) };
    }

    default:
      throw new Error(`tipo de campo desconhecido: ${campo.tipo}`);
  }
}

/** Como o valor gravado volta a ser texto num <input>. */
export function valorParaTela(campo, valor) {
  if (valor === null || valor === undefined) return "";
  if (campo.tipo === "hora") return String(valor).slice(0, 5);
  if (campo.tipo === "decimal") return String(valor);
  return valor;
}
