# WasiLimpia — Entrega para el equipo (30 dic 2026)

## Qué ya está hecho

- **Figma cerrado** («WasiLimpia — Diseño y prototipos»): marca en todo el archivo, sección «WasiLimpia · Pantallas faltantes» con portada, vecino mapa en vivo + llegada IA, aviso de cercanía, conductor compartiendo ubicación, auditoría de recorrido y panel IA; flujos clicables conectados y prototipo verificado.
- **IA real con MindSpore**: servicio ETA entrenado con 4.000 datos simulados marcados como simulados, error promedio 2,00 min en prueba simulada, demo Zona Mercado 7,6 min, API funcionando, 9/9 pruebas en verde.
- **Base de código** espejando el monorepo: `apps/mobile` (Android Kotlin + Compose, vecino y conductor), `services/eta`, `contracts/openapi/eta.yaml`, README con mapa de carpetas.
- **Planes** web y móvil detallados y repartidos; **brief** para Zair y su IA; **logo** vectorial y lámina de marca.

## Decisiones cerradas

- Stack de Zair: React + TypeScript + Vite, Kotlin + Compose, NestJS + Fastify, PostgreSQL/PostGIS en Neon, ETA MindSpore, OpenAPI.
- GPS híbrido: teléfono del conductor como base (solo durante el turno) y rastreadores vehiculares considerados como fuente adicional.
- La IA es para el ciudadano: llegada estimada y aviso de cercanía; el admin ve el panel del modelo.

## Qué toca a cada uno

- **Angel**: app Android, ubicación en vivo, servicio ETA, auditoría/panel IA, demo. Exporta/compila el APK en su PC o vía el repo.
- **Zair**: Figma, web React, dueño del repo. Invitar a Angel y Jhoncito al proyecto Neon.
- **Jhoncito**: backend NestJS, base PostgreSQL/PostGIS en Neon, API/tiempo real, despliegue.

## Pendientes del equipo

- Fecha y formato de la incubadora UNCP; cuenta/créditos Huawei y tecnologías obligatorias.
- Subir la base de código al repo en una rama revisable; nada a main sin revisión.
- Mapa real, ubicación en vivo de punta a punta, datos reales para reentrenar la IA.
- Limpiar duplicados claro/oscuro del Figma con visto bueno de Zair.
