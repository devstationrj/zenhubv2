(() => {
  const raiz = document.querySelector("[data-importar-midias]");
  if (!raiz) return;
  const form = raiz.querySelector("form"), iniciar = raiz.querySelector("[data-iniciar-midias]"), pausar = raiz.querySelector("[data-pausar-midias]");
  const resumo = raiz.querySelector("[data-resumo-midias]"), aviso = raiz.querySelector("[data-aviso-midias]"), progresso = raiz.querySelector("progress");
  const linhas = new Map([...raiz.querySelectorAll("[data-midia-id]")].map((l) => [Number(l.dataset.midiaId), l]));
  const nomes = { pronto: "Na Central", pendente: "Pendente", baixando: "Transferindo…", erro: "Tentar novamente", link: "Link externo", removido: "Removido na Central" };
  let rodando = false, interromper = false, anexos = [];
  function mensagem(texto = "") { aviso.textContent = texto; aviso.hidden = !texto; }
  function desenhar() {
    for (const a of anexos) {
      const l = linhas.get(a.id); if (!l) continue;
      l.dataset.estado = a.estado;
      l.querySelector("[data-estado-midia]").textContent = nomes[a.estado] || a.estado;
      l.querySelector("[data-erro-midia]").textContent = a.erro || "";
    }
    const arquivos = anexos.filter((a) => !["link", "removido"].includes(a.estado));
    const prontos = arquivos.filter((a) => a.estado === "pronto").length, erros = arquivos.filter((a) => a.estado === "erro").length;
    progresso.max = arquivos.length || 1; progresso.value = prontos;
    resumo.textContent = `${prontos} de ${arquivos.length} arquivos na Central${erros ? ` · ${erros} precisam de nova tentativa` : ""}. ${rodando ? "Mantenha esta página aberta." : "Os arquivos já transferidos ficam salvos."}`;
    iniciar.disabled = rodando || arquivos.length === prontos;
  }
  async function atualizar() {
    const r = await fetch(raiz.dataset.statusUrl, { headers: { "X-Requested-With": "fetch" } });
    if (!r.ok || r.redirected || !r.headers.get("content-type")?.includes("application/json")) throw new Error("Não foi possível atualizar a transferência. Confira sua sessão e recarregue a página.");
    anexos = (await r.json()).anexos; desenhar();
  }
  function conexao() {
    const servidor = form.elements.servidor?.checked;
    raiz.querySelector(".trello-credenciais").hidden = Boolean(servidor);
    form.elements.key.required = !servidor; form.elements.token.required = !servidor;
  }
  form.elements.servidor?.addEventListener("change", conexao); conexao();
  form.elements.key.addEventListener("input", () => {
    const key = form.elements.key.value.trim(), link = raiz.querySelector("[data-token-trello]");
    if (/^[a-zA-Z0-9_-]{16,256}$/.test(key)) link.href = `https://trello.com/1/authorize?expiration=1day&scope=read&response_type=token&name=Central%20Zen&key=${encodeURIComponent(key)}`;
    else link.href = "https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/";
  });
  pausar.addEventListener("click", () => { interromper = true; pausar.disabled = true; pausar.textContent = "Finalizando este arquivo…"; });
  window.addEventListener("beforeunload", (e) => { if (rodando) { e.preventDefault(); e.returnValue = ""; } });
  form.addEventListener("submit", async (e) => {
    e.preventDefault(); if (rodando) return;
    rodando = true; interromper = false; pausar.hidden = false; mensagem();
    const credenciais = new URLSearchParams(new FormData(form));
    for (const campo of form.querySelectorAll("input")) campo.disabled = true;
    try {
      await atualizar();
      // Snapshot evita repetir indefinidamente um arquivo que falhou.
      const fila = anexos.filter((a) => ["pendente", "erro"].includes(a.estado) || (a.estado === "baixando" && Date.now() - Date.parse(a.tentativa_em) > 60_000));
      for (const a of fila) {
        if (interromper) break;
        a.estado = "baixando"; desenhar();
        const r = await fetch(linhas.get(a.id).dataset.downloadUrl, { method: "POST", headers: { "X-Requested-With": "fetch" }, body: credenciais });
        if (!r.ok || r.redirected || !r.headers.get("content-type")?.includes("application/json")) throw new Error(r.status === 403 ? "Sua sessão expirou. Recarregue a página para continuar." : r.status === 429 ? "Há outras transferências em andamento. Tente novamente em instantes." : "Não foi possível transferir este arquivo. Recarregue para conferir e retomar.");
        const resultado = await r.json();
        await atualizar();
        if (resultado.autorizacao || resultado.limite) { mensagem(resultado.erro); break; }
      }
      if (!fila.length && anexos.some((a) => a.estado === "baixando")) mensagem("Há um arquivo em transferência. Aguarde um minuto e recarregue para conferir.");
    } catch (erro) { mensagem(erro.message || "A transferência foi interrompida. Você pode tentar novamente."); }
    finally {
      // Nenhuma credencial vai para localStorage, sessão do servidor ou registro do quadro.
      credenciais.delete("key"); credenciais.delete("token");
      rodando = false; pausar.hidden = true; pausar.disabled = false; pausar.textContent = "Pausar após este arquivo";
      for (const campo of form.querySelectorAll("input")) campo.disabled = false;
      desenhar();
    }
  });
  atualizar().catch((e) => mensagem(e.message));
})();
