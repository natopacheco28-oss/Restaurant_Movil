# Plugin Capacitor LAN (módulo Android)

Módulo Android independiente que expone el plugin `LanServer` usado por `src/services/lanServerBridge.ts`.

## Integración en un proyecto Capacitor

1. Copia esta carpeta como módulo en tu proyecto Capacitor Android (`android/lan-plugin`).
2. En `android/settings.gradle` agrega: `include ':lan-plugin'`
3. En `android/app/build.gradle` agrega: `implementation project(':lan-plugin')`
4. Registra el plugin en `MainActivity`:
   ```kotlin
   import com.restaurantpro.lan.LanServerPlugin
   // en onCreate o via @CapacitorPlugin auto-registration: add to plugins list
   ```
5. Ejecuta `npx cap sync android`.

## Permisos requeridos (ya en AndroidManifest del módulo)
INTERNET, ACCESS_NETWORK_STATE, ACCESS_WIFI_STATE, FOREGROUND_SERVICE, FOREGROUND_SERVICE_DATA_SYNC.

## Endpoints expuestos por el servidor (puerto por defecto 8099)
- GET /health
- POST /pair
- GET /snapshot
- POST /orders (deduplica por orderId)
- PATCH /kds/:orderId/status
- POST /tables/:tableId/checkout
- WebSocket /ws

## Nota
La app Android nativa de este repositorio (`android/app`) ya incluye un servidor LAN propio (PosServerService + 19 acciones TCP). Este plugin es para el empaquetado Capacitor de la vista web en `web/`.