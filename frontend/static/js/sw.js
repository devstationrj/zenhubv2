// O service worker da Central Zen (26/10/2026): so recebe os avisos (Web Push) e os
// mostra no aparelho — nao guarda pagina nenhuma em cache. Se a Central ja esta
// aberta e visivel neste aparelho, o aviso nao aparece (a tela ja mostrou).
// Clicar no aviso abre (ou traz para a frente) a tela do link.
/* global self, clients */
self.addEventListener("install", function () { self.skipWaiting(); });
self.addEventListener("activate", function (evento) { evento.waitUntil(clients.claim()); });

self.addEventListener("push", function (evento) {
  var dados = {};
  try { dados = evento.data ? evento.data.json() : {}; } catch (e) { dados = { texto: evento.data ? evento.data.text() : "" }; }
  var titulo = dados.titulo || "Central Zen";
  var texto = dados.texto || "";
  var link = dados.link || "/";
  evento.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (janelas) {
      var visivel = janelas.some(function (j) { return j.visibilityState === "visible"; });
      if (visivel) return;
      return self.registration.showNotification(titulo, {
        body: texto,
        tag: dados.tag || "central-zen",
        renotify: true,
        icon: "/static/img/zen.png",
        badge: "/static/img/zen.png",
        data: { link: link },
      });
    }),
  );
});

self.addEventListener("notificationclick", function (evento) {
  evento.notification.close();
  var link = (evento.notification.data && evento.notification.data.link) || "/";
  var destino = new URL(link, self.location.origin).href;
  evento.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (janelas) {
      for (var i = 0; i < janelas.length; i++) {
        if ("focus" in janelas[i]) {
          return janelas[i].focus().then(function (j) { return j && "navigate" in j ? j.navigate(destino) : j; });
        }
      }
      return clients.openWindow(destino);
    }),
  );
});
