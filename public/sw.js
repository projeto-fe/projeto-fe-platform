// A notificação chega sem conteúdo: nada sobre pessoa nenhuma passa pelo
// serviço de push. Quem quiser saber o que é abre o portal, já com login.
self.addEventListener("push", (evento) => {
  evento.waitUntil(
    self.registration.showNotification("Projeto Fé", {
      body: "Tem novidade no portal. Toque para ver.",
      icon: "/apple-icon.png",
      tag: "portal",
      renotify: true,
    }),
  );
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  evento.waitUntil(self.clients.openWindow("/"));
});
