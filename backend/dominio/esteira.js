// A esteira de producao (22/10/2026, com o Runrun.it de referencia).
//
// Um objeto so, com tres visoes: as ETAPAS (Pedido -> Roteiro -> ... -> Publicado,
// cada uma com a equipe que recebe o trabalho naquele passo) e os TRABALHOS, que
// andam de etapa em etapa. A Esteira e o kanban; a Pauta e a lista; o Zen Fluxo
// sao as etapas em sequencia, para desenhar o caminho.
//
// Quem pode o que (a "permissao por equipe"): quem administra mexe em tudo; quem
// edita (Marketing) mexe nos trabalhos sem equipe e nos das equipes de que a
// pessoa dele faz parte; a Diretoria so ve. Etapas sao de quem administra.
// A regra esta em podeMexerNoTrabalho e a rota a confere (403 para quem nao pode).

import { iniciaisDe } from "./equipes.js";
import { APROVACOES, CORES_EQUIPE, PRIORIDADES, TIPOS_TRABALHO, rotuloDe } from "./modelos.js";
import { podeEditar } from "./permissoes.js";
import { alcanceDaEquipe, filtroDeEquipe } from "./alcance-equipe.js";
import { agoraParaBanco, diferencaDias } from "./tempo.js";

const ASSUNTOS = ["esteira", "pauta", "fluxo", "visao", "projetos"];

// ------------------------------------------------------------------ alcance

/** O que esta conta pode na esteira: { editar, tudo, pessoa, equipes: Set<id> }. */
export async function alcanceNaEsteira(banco, usuario) {
  return { editar: podeEditar(usuario), ...(await alcanceDaEquipe(banco, usuario)) };
}

/** Esta conta mexe neste trabalho? Sem equipe, qualquer editor; com equipe, so quem e dela (ou administra). */
export function podeMexerNoTrabalho(alcance, trabalho) {
  if (!alcance?.editar) return false;
  if (alcance.tudo) return true;
  return !trabalho.equipe_id || alcance.equipes.has(trabalho.equipe_id);
}

// ---------------------------------------------------------------- leitura

const TRABALHO_COM_NOMES = `
  SELECT t.*, e.nome AS etapa, e.cor AS etapa_cor, e.posicao AS etapa_posicao, e.entregue AS etapa_entregue, e.projeto_id AS etapa_projeto_id,
         q.nome AS equipe, q.cor AS equipe_cor, r.nome AS responsavel, p.nome AS projeto,
         u.username AS criado_por_username, cr.nome AS criado_por_nome
    FROM core_trabalho t
    JOIN core_etapa e ON e.id = t.etapa_id
    LEFT JOIN core_equipe q ON q.id = t.equipe_id
    LEFT JOIN core_responsavel r ON r.id = t.responsavel_id
    LEFT JOIN core_projeto p ON p.id = t.projeto_id
    LEFT JOIN auth_user u ON u.id = t.criado_por_id
    LEFT JOIN core_responsavel cr ON cr.usuario_id = t.criado_por_id`;

function decorarTrabalho(t, hoje, mapa, alcance = null) {
  const { total: nEtapas = 1, indice = 0 } = mapa.get(t.etapa_id) ?? {};
  const entregue = Boolean(t.etapa_entregue);
  const dias = t.prazo ? diferencaDias(hoje, t.prazo) : null;
  return {
    ...t,
    urgente: Boolean(t.urgente),
    etapa_entregue: entregue,
    tipo_rotulo: rotuloDe(TIPOS_TRABALHO, t.tipo),
    prioridade_rotulo: rotuloDe(PRIORIDADES, t.prioridade),
    aprovacao_rotulo: t.aprovacao ? rotuloDe(APROVACOES, t.aprovacao) : "",
    dias_ate_prazo: dias,
    atrasado: !entregue && dias !== null && dias < 0,
    em_risco: !entregue && dias !== null && dias >= 0 && dias <= 2,
    // A linha de progresso na borda de baixo: quanto da esteira ja andou.
    progresso: entregue ? 100 : nEtapas > 1 ? Math.round((indice / (nEtapas - 1)) * 100) : 100,
    responsavel_iniciais: iniciaisDe(t.responsavel),
    criado_por: t.criado_por_nome || t.criado_por_username || "",
    pode_mexer: alcance ? podeMexerNoTrabalho(alcance, t) : false,
  };
}

const decorarEtapa = (e) => ({
  ...e,
  entregue: Boolean(e.entregue),
  cor_rotulo: rotuloDe(CORES_EQUIPE, e.cor),
});

/** As etapas na ordem, com a equipe que recebe e quantos trabalhos (e atrasados) cada uma tem. */
export async function etapas(banco, hoje, projetoId = null) {
  const linhas = await banco.consultar(
    `SELECT e.*, q.nome AS equipe, q.cor AS equipe_cor,
            COALESCE(n.total, 0) AS total, COALESCE(n.atrasados, 0) AS atrasados
       FROM core_etapa e
       LEFT JOIN core_equipe q ON q.id = e.equipe_id
       LEFT JOIN (SELECT etapa_id, COUNT(*) AS total,
                         SUM(CASE WHEN prazo IS NOT NULL AND prazo < ? THEN 1 ELSE 0 END) AS atrasados
                    FROM core_trabalho GROUP BY etapa_id) n ON n.etapa_id = e.id
      WHERE ${projetoId ? "e.projeto_id = ?" : "e.projeto_id IS NULL"} ORDER BY e.posicao, e.id`,
    projetoId ? [hoje, projetoId] : [hoje],
  );
  return linhas.map((e, i) => ({
    ...decorarEtapa(e), total: Number(e.total), atrasados: e.entregue ? 0 : Number(e.atrasados),
    primeira: i === 0, ultima: i === linhas.length - 1,
  }));
}

/** Os filtros aceitos pela Esteira e pela Pauta (vem da URL, so numero vale). */
export function filtrosDe(query, alcance) {
  const id = (v) => (/^\d{1,10}$/.test(String(v ?? "")) ? Number(v) : null);
  return {
    equipe: id(query.equipe),
    responsavel: id(query.responsavel),
    etapa: id(query.etapa),
    projeto: id(query.projeto),
    // "minhas": o que e meu (responsavel) ou das minhas equipes.
    minhas: query.so === "minhas" && alcance ? { pessoa: alcance.pessoa, equipes: [...alcance.equipes] } : null,
    abertos: query.so === "abertos",
  };
}

function ondeDosFiltros(f) {
  const onde = [];
  const parametros = [];
  if (f.equipe) { onde.push("t.equipe_id = ?"); parametros.push(f.equipe); }
  if (f.responsavel) { onde.push("t.responsavel_id = ?"); parametros.push(f.responsavel); }
  if (f.etapa) { onde.push("t.etapa_id = ?"); parametros.push(f.etapa); }
  if (f.projeto) { onde.push("t.projeto_id = ?"); parametros.push(f.projeto); }
  if (f.abertos) onde.push("e.entregue = 0");
  if (f.minhas) {
    const eqs = f.minhas.equipes;
    const emEquipes = eqs.length ? ` OR t.equipe_id IN (${eqs.map(() => "?").join(",")})` : "";
    onde.push(`(t.responsavel_id = ?${emEquipes})`);
    parametros.push(f.minhas.pessoa, ...eqs);
  }
  return { sql: onde.length ? `WHERE ${onde.join(" AND ")}` : "", parametros };
}

/** Os trabalhos que passam nos filtros, decorados, na ordem da esteira. */
async function mapaDasEtapas(banco) {
  const lista = await banco.consultar("SELECT id, projeto_id FROM core_etapa ORDER BY posicao, id");
  const grupos = new Map();
  for (const e of lista) { const chave = e.projeto_id ?? 0; if (!grupos.has(chave)) grupos.set(chave, []); grupos.get(chave).push(e); }
  const mapa = new Map();
  for (const grupo of grupos.values()) grupo.forEach((e, indice) => mapa.set(e.id, { total: grupo.length, indice }));
  return mapa;
}

async function trabalhos(banco, hoje, filtros, alcance, ordem) {
  const mapa = await mapaDasEtapas(banco);
  const { sql, parametros } = ondeDosFiltros(filtros);
  // O trabalho segue o projeto: quem nao ve o projeto nao ve os trabalhos dele.
  const f = filtroDeEquipe(alcance, "p.equipe_id");
  const linhas = await banco.consultar(`${TRABALHO_COM_NOMES} ${sql ? `${sql} AND` : "WHERE"} ${f.sql} ORDER BY ${ordem}`, [...parametros, ...f.parametros]);
  return linhas.map((t) => decorarTrabalho(t, hoje, mapa, alcance));
}

/** A Esteira: cada etapa com os seus trabalhos (na ordem que o time deixou). */
export async function quadroDaEsteira(banco, hoje, filtros, alcance) {
  const lista = await trabalhos(banco, hoje, filtros, alcance, "e.posicao, t.posicao, t.id");
  const colunas = await etapas(banco, hoje, filtros.projeto);
  return colunas.map((e) => ({ ...e, trabalhos: lista.filter((t) => t.etapa_id === e.id) }));
}

/** A Pauta: a lista, do prazo mais proximo ao mais longe (sem prazo por ultimo), entregues no fim. */
export async function pauta(banco, hoje, filtros, alcance) {
  return trabalhos(
    banco, hoje, filtros, alcance,
    "e.entregue, (t.prazo IS NULL), t.prazo, CASE t.prioridade WHEN 'alta' THEN 0 WHEN 'media' THEN 1 ELSE 2 END, t.id",
  );
}

/** Um trabalho com os nomes, ou null. */
export async function detalheDoTrabalho(banco, id, hoje, alcance = null) {
  const mapa = await mapaDasEtapas(banco);
  const f = filtroDeEquipe(alcance, "p.equipe_id");
  const linha = await banco.um(`${TRABALHO_COM_NOMES} WHERE t.id = ? AND ${f.sql}`, [id, ...f.parametros]);
  return linha ? decorarTrabalho(linha, hoje, mapa, alcance) : null;
}

/** Uma etapa pelo id, ou null. */
export async function etapaPorId(banco, id, hoje) {
  const e = await banco.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [id]);
  return e ? (await etapas(banco, hoje, e.projeto_id)).find((e) => e.id === id) ?? null : null;
}

/** O que a Visao geral mostra da esteira para esta conta: o que e dela e das equipes dela, por prazo. */
export async function esteiraNaVisao(banco, hoje, alcance) {
  const minhas = { ...filtrosDe({ so: "minhas" }, alcance), abertos: true };
  const meus = await trabalhos(banco, hoje, minhas, alcance, "(t.prazo IS NULL), t.prazo, t.id");
  const todos = await trabalhos(banco, hoje, { abertos: true }, alcance, "(t.prazo IS NULL), t.prazo, t.id");
  return {
    meus: meus.slice(0, 6),
    n_meus: meus.length,
    n_abertos: todos.length,
    n_atrasados: todos.filter((t) => t.atrasado).length,
    atencao: todos.filter((t) => t.atrasado || t.em_risco).slice(0, 6),
  };
}

// --------------------------------------------------------------- gravacao

export function criarGravacoesDaEsteira({ banco, hub }) {
  // Os assuntos da esteira ("esteira", "pauta", "visao"...) são de todo mundo, e o trabalho é
  // da equipe do projeto: a frase ("Ana moveu “X” para Edição") ia a quem não vê o projeto.
  // O aviso só invalida a leitura; cada tela recarrega o que a própria conta vê
  // (revisão de segurança de 11/11/2026). `frase` fica no contrato para o dia em que o hub
  // souber filtrar a novidade por conta.
  function avisar(_frase = null, trabalhoId = null) {
    const assuntos = trabalhoId ? [...ASSUNTOS, `trabalho:${trabalhoId}`] : ASSUNTOS;
    return hub.publicarVarios(assuntos);
  }
  const aspas = (t) => `“${t.length > 60 ? `${t.slice(0, 59)}…` : t}”`;

  async function proximaPosicao(tx, etapaId) {
    const r = await tx.um("SELECT MAX(posicao) AS p FROM core_trabalho WHERE etapa_id = ?", [etapaId]);
    return r?.p === null || r?.p === undefined ? 0 : Number(r.p) + 1;
  }

  return {
    /** Depois de criar pelo formulario: vai para o fim da etapa, e lembra quem criou. */
    async acomodar(id, usuarioId) {
      const t = await banco.um("SELECT etapa_id FROM core_trabalho WHERE id = ?", [id]);
      if (!t) return;
      await banco.executar("UPDATE core_trabalho SET posicao = ?, criado_por_id = ? WHERE id = ?", [await proximaPosicao(banco, t.etapa_id), usuarioId ?? null, id]);
    },

    /**
     * Arrastar: outra etapa e/ou outra posicao (`antes` = o trabalho logo abaixo).
     * So anda se ainda estiver na etapa `de` que a pessoa viu; senao false (409).
     */
    async moverTrabalho(id, de, paraEtapa, antes = null) {
      const r = await banco.transacao(async (tx) => {
        const t = await tx.um("SELECT etapa_id, titulo, projeto_id FROM core_trabalho WHERE id = ?", [id]);
        if (!t || t.etapa_id !== de) return null;
        const etapa = await tx.um("SELECT id, nome, projeto_id FROM core_etapa WHERE id = ?", [paraEtapa]);
        if (!etapa || etapa.projeto_id !== t.projeto_id) return null;
        const ordem = (await tx.consultar("SELECT id FROM core_trabalho WHERE etapa_id = ? AND id <> ? ORDER BY posicao, id", [paraEtapa, id])).map((l) => l.id);
        const i = antes ? ordem.indexOf(antes) : -1;
        if (antes && i < 0) return null;
        ordem.splice(i < 0 ? ordem.length : i, 0, id);
        if (paraEtapa !== de) await tx.executar("UPDATE core_trabalho SET etapa_id = ?, atualizado_em = ? WHERE id = ?", [paraEtapa, agoraParaBanco(), id]);
        for (const [posicao, tid] of ordem.entries()) await tx.executar("UPDATE core_trabalho SET posicao = ? WHERE id = ?", [posicao, tid]);
        return { ...t, etapa };
      });
      if (!r) return false;
      await avisar(paraEtapa !== de ? `moveu ${aspas(r.titulo)} para ${r.etapa.nome}` : null, id);
      return true;
    },

    /** Aprovar, reprovar, deixar pendente ou tirar a aprovacao (""). */
    async definirAprovacao(id, valor) {
      if (valor !== "" && !APROVACOES.some(([v]) => v === valor)) return false;
      const t = await banco.um("SELECT titulo FROM core_trabalho WHERE id = ?", [id]);
      if (!t) return false;
      await banco.executar("UPDATE core_trabalho SET aprovacao = ?, atualizado_em = ? WHERE id = ?", [valor, agoraParaBanco(), id]);
      const verbo = { aprovado: "aprovou", reprovado: "reprovou", pendente: "deixou pendente", "": "tirou a aprovação de" }[valor];
      await avisar(`${verbo} ${aspas(t.titulo)}`, id);
      return true;
    },

    /** Depois de criar uma etapa pelo formulario: vai para o fim da fila. */
    async acomodarEtapa(id) {
      const e = await banco.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [id]);
      const r = await banco.um(`SELECT MAX(posicao) AS p FROM core_etapa WHERE id <> ? AND ${e.projeto_id ? "projeto_id = ?" : "projeto_id IS NULL"}`, e.projeto_id ? [id, e.projeto_id] : [id]);
      await banco.executar("UPDATE core_etapa SET posicao = ? WHERE id = ?", [r?.p === null || r?.p === undefined ? 0 : Number(r.p) + 1, id]);
    },

    /** Uma casa para a esquerda ou para a direita. */
    async moverEtapa(id, direcao) {
      await banco.transacao(async (tx) => {
        const e = await tx.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [id]);
        if (!e) return;
        const ordem = (await etapas(tx, "9999-12-31", e.projeto_id)).map((l) => l.id);
        const i = ordem.indexOf(id);
        const j = direcao === "esquerda" ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= ordem.length) return;
        [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
        for (const [posicao, eid] of ordem.entries()) await tx.executar("UPDATE core_etapa SET posicao = ? WHERE id = ?", [posicao, eid]);
      });
      await avisar();
    },

    /**
     * Apaga a etapa; os trabalhos dela vao para a etapa vizinha (a anterior, ou a
     * seguinte se era a primeira). A ultima etapa que sobrar nao pode ser apagada.
     */
    async excluirEtapa(id) {
      const r = await banco.transacao(async (tx) => {
        const e = await tx.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [id]);
        if (!e) return null;
        const ordem = await etapas(tx, "9999-12-31", e.projeto_id);
        const i = ordem.findIndex((e) => e.id === id);
        if (i < 0 || ordem.length < 2) return null;
        const destino = ordem[i > 0 ? i - 1 : i + 1];
        await tx.executar("UPDATE core_trabalho SET etapa_id = ?, atualizado_em = ? WHERE etapa_id = ?", [destino.id, agoraParaBanco(), id]);
        await tx.executar("DELETE FROM core_etapa WHERE id = ?", [id]);
        for (const [posicao, e] of ordem.filter((e) => e.id !== id).entries()) await tx.executar("UPDATE core_etapa SET posicao = ? WHERE id = ?", [posicao, e.id]);
        return { apagada: ordem[i], destino };
      });
      if (r) await avisar(`apagou a etapa ${aspas(r.apagada.nome)}`);
      return r;
    },

    avisar,
  };
}

/** Para onde iriam os trabalhos se a etapa fosse apagada (a tela de confirmar). */
export async function vizinhaDe(banco, id) {
  const e = await banco.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [id]);
  if (!e) return null;
  const ordem = await etapas(banco, "9999-12-31", e.projeto_id);
  const i = ordem.findIndex((e) => e.id === id);
  if (i < 0 || ordem.length < 2) return null;
  return ordem[i > 0 ? i - 1 : i + 1];
}


