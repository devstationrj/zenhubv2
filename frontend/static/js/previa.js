/* Zen Plus — imagens dos cartões e da agenda, no jeito do Trello.

   Duas coisas moram aqui:
     - previa:  clicar num link com data-previa abre a imagem em tela cheia,
                com setas (e as teclas ← →) para passar pelas outras, Esc para
                fechar, e deslizar o dedo no celular. data-previa-atalho (a capa
                grande) abre na mesma imagem da lista, sem contar duas vezes.
     - anexar:  o formulario data-soltar-imagens aceita arrastar arquivos para
                qualquer ponto da pagina e colar um print (Ctrl+V). Escolher no
                computador ja envia, sem precisar do botao.

   Tudo por delegacao no documento: vale tambem para o bloco que o
   tempo-real.js troca sozinho. Sem este arquivo, os links abrem a imagem
   original numa aba nova e o formulario envia pelo botao.
*/
(function () {
  "use strict";

  /* ---------------------------------------------------------------- previa */

  var dialogo = null;
  var lista = [];
  var atual = 0;
  var toqueX = null;

  function criarDialogo() {
    var d = document.createElement("dialog");
    d.className = "previa";
    d.setAttribute("aria-label", "Pré-visualização da imagem");
    d.innerHTML =
      '<div class="previa-topo">' +
      '  <span class="previa-nome"></span>' +
      '  <span class="previa-conta"></span>' +
      '  <span class="spacer"></span>' +
      '  <a class="btn tiny previa-original" target="_blank" rel="noopener">Abrir original</a>' +
      '  <a class="btn tiny previa-baixar" download>Baixar</a>' +
      '  <button class="btn tiny previa-fechar" type="button" aria-label="Fechar">&times;</button>' +
      "</div>" +
      '<div class="previa-palco">' +
      '  <button class="previa-seta previa-anterior" type="button" aria-label="Imagem anterior">&#8249;</button>' +
      '  <img class="previa-imagem" alt="">' +
      '  <button class="previa-seta previa-proxima" type="button" aria-label="Próxima imagem">&#8250;</button>' +
      "</div>";
    document.body.appendChild(d);

    d.querySelector(".previa-fechar").addEventListener("click", function () { d.close(); });
    d.querySelector(".previa-anterior").addEventListener("click", function () { mostrar(atual - 1); });
    d.querySelector(".previa-proxima").addEventListener("click", function () { mostrar(atual + 1); });

    // Clicar no escuro em volta da imagem fecha, como no Trello.
    d.addEventListener("click", function (e) {
      if (e.target === d || e.target.classList.contains("previa-palco")) d.close();
    });
    d.addEventListener("keydown", function (e) {
      if (e.key === "ArrowLeft") { e.preventDefault(); mostrar(atual - 1); }
      if (e.key === "ArrowRight") { e.preventDefault(); mostrar(atual + 1); }
    });
    d.addEventListener("touchstart", function (e) {
      toqueX = e.touches.length === 1 ? e.touches[0].clientX : null;
    }, { passive: true });
    d.addEventListener("touchend", function (e) {
      if (toqueX === null) return;
      var dx = e.changedTouches[0].clientX - toqueX;
      toqueX = null;
      if (Math.abs(dx) > 50) mostrar(atual + (dx < 0 ? 1 : -1));
    });
    d.addEventListener("close", function () {
      d.querySelector(".previa-imagem").removeAttribute("src");
    });
    return d;
  }

  function nomeDe(link) {
    return link.getAttribute("data-previa-nome") || (link.querySelector("img") || {}).alt || "";
  }

  function mostrar(i) {
    if (!lista.length) return;
    atual = (i + lista.length) % lista.length;
    var item = lista[atual];
    var img = dialogo.querySelector(".previa-imagem");
    img.src = item.href;
    img.alt = item.nome;
    dialogo.querySelector(".previa-nome").textContent = item.nome;
    dialogo.querySelector(".previa-conta").textContent = lista.length > 1 ? (atual + 1) + " de " + lista.length : "";
    dialogo.querySelector(".previa-original").href = item.href;
    var baixar = dialogo.querySelector(".previa-baixar");
    baixar.href = item.href;
    baixar.setAttribute("download", item.nome);
    dialogo.classList.toggle("uma-so", lista.length < 2);

    // Deixa a vizinha pronta: passar com a seta nao pisca.
    if (lista.length > 1) new Image().src = lista[(atual + 1) % lista.length].href;
  }

  document.addEventListener("click", function (evento) {
    if (evento.defaultPrevented || evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    if (!(evento.target instanceof Element)) return;
    var link = evento.target.closest("a[data-previa]");
    if (!link) return;
    evento.preventDefault();

    lista = Array.prototype.filter.call(document.querySelectorAll("a[data-previa]"), function (a) {
      return !a.hasAttribute("data-previa-atalho");
    }).map(function (a) {
      return { href: a.href, nome: nomeDe(a) };
    });
    var indice = -1;
    lista.forEach(function (item, i) { if (indice < 0 && item.href === link.href) indice = i; });
    if (indice < 0) {
      lista.unshift({ href: link.href, nome: nomeDe(link) });
      indice = 0;
    }

    dialogo = dialogo || criarDialogo();
    mostrar(indice);
    if (!dialogo.open) dialogo.showModal();
  });

  /* ---------------------------------------------------------------- anexar */

  function formularioDeAnexar() {
    return document.querySelector("form[data-soltar-imagens]");
  }

  function enviar(form, arquivos) {
    var imagens = Array.prototype.filter.call(arquivos, function (f) {
      return /^(?:image|video)\//.test(f.type) || /\.(?:mp4|mov|webm)$/i.test(f.name);
    });
    if (!imagens.length) return false;
    var campo = form.querySelector('input[type="file"]');
    var dt = new DataTransfer();
    imagens.forEach(function (f, i) {
      // Print colado chega como "image.png": um nome com data ajuda a achar depois.
      if (f.name === "image.png" || !f.name) {
        var ext = (f.type.split("/")[1] || "png").replace("jpeg", "jpg");
        f = new File([f], "print-" + new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-") + (i ? "-" + i : "") + "." + ext, { type: f.type });
      }
      dt.items.add(f);
    });
    campo.files = dt.files;
    form.classList.add("enviando");
    form.submit();
    return true;
  }

  // Escolher no computador ja envia.
  document.addEventListener("change", function (evento) {
    var campo = evento.target;
    if (!(campo instanceof HTMLInputElement) || campo.type !== "file") return;
    var form = campo.closest("form[data-soltar-imagens]");
    if (form && campo.files.length) {
      form.classList.add("enviando");
      form.submit();
    }
  });

  // Arrastar: a pagina inteira aceita, e o formulario acende para mostrar onde vai.
  var profundidade = 0;
  function temArquivos(e) {
    return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, "Files") >= 0;
  }
  document.addEventListener("dragenter", function (e) {
    var form = formularioDeAnexar();
    if (!form || !temArquivos(e)) return;
    profundidade++;
    form.classList.add("arrastando");
  });
  document.addEventListener("dragleave", function (e) {
    var form = formularioDeAnexar();
    if (!form || !temArquivos(e)) return;
    profundidade = Math.max(0, profundidade - 1);
    if (!profundidade) form.classList.remove("arrastando");
  });
  document.addEventListener("dragover", function (e) {
    if (formularioDeAnexar() && temArquivos(e)) e.preventDefault();
  });
  document.addEventListener("drop", function (e) {
    var form = formularioDeAnexar();
    if (!form || !temArquivos(e)) return;
    e.preventDefault();
    profundidade = 0;
    form.classList.remove("arrastando");
    enviar(form, e.dataTransfer.files);
  });

  // Colar um print. Dentro de um campo de texto, colar continua sendo colar texto.
  document.addEventListener("paste", function (e) {
    var form = formularioDeAnexar();
    if (!form || !e.clipboardData || !e.clipboardData.files.length) return;
    var alvo = e.target;
    if (alvo instanceof Element && alvo.closest("textarea, input:not([type=file]), [contenteditable]")) return;
    if (enviar(form, e.clipboardData.files)) e.preventDefault();
  });
})();
