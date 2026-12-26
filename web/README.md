# Restaurant Pro Móvil — vista previa web (Capacitor)

Aplicación web (Vite + React + TypeScript) que replica la estructura de la app Android
(Principal / Mesero / Cocina) para poder revisarla en el navegador. Es una vista previa:
la lógica completa de POS, inventario, FEFO, etc. se implementará por etapas.

## Ejecutar
```sh
cd web
npm install
npm run dev   # http://127.0.0.1:5173
npm run build # producción en dist/
```

## Credenciales por defecto
Las credenciales iniciales y la clave maestra se definen en `src/lib/auth.ts` y no se muestran en la interfaz de la app. Cámbialas antes de entregar al cliente.

## Respaldo
Ajustes → Exportar respaldo (JSON con usuarios y contraseñas) / Restaurar.

## Impresoras térmicas
Ajustes → Probar Bluetooth / Probar USB (ESC/POS). Red (TCP) solo en la app Android nativa.

## Capacitor
`capacitor.config.ts` ya está configurado (appId com.restaurantpro.android). Para empaquetar
nativo: `npx cap add android` (creará carpeta android dentro de web; la app Android
nativa principal sigue en /android).