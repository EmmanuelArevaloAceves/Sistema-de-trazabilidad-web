# V367 - PWA iPhone, iconos adaptables e instalación segura

Cambios principales:

- La PWA mantiene inicio en `phone-dashboard.html`.
- La tarjeta de instalación ya no aparece en login.
- La tarjeta de instalación aparece solo después de iniciar sesión.
- La tarjeta aparece solo en render móvil / páginas `phone-*`.
- iPhone recibe instrucciones para instalar desde Safari: Compartir → Agregar a pantalla de inicio.
- Se regeneraron iconos para Android/Samsung e iPhone con zona segura.
- Se agregaron iconos `maskable` para Android y tamaños Apple Touch Icon.
- Se actualizó el Service Worker a V367 para evitar caché viejo.

Después de desplegar:

1. Cierra la PWA instalada.
2. Si Android sigue mostrando icono viejo, desinstala la PWA y vuelve a instalar.
3. En iPhone abre desde Safari, inicia sesión y usa Compartir → Agregar a pantalla de inicio.
