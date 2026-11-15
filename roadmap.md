# Roadmap — Calsan (máster)

## Prioridades
1. [x] Proteger la conversión cotización → orden (CAL 009).
2. [ ] Precio oficial único por tamaño/ZIP y cálculo en servidor — cálculo preparado; espera decisión de Fidel (docs/CAL_010_PRICING.md).
3. [x] Permisos por rol y avisos de seguridad graves + reparar enlace del portal y calculadora rápida (CAL 010).

## CAL 010 (encargo 9-nov-2026, Fidel)
- [x] 1. Verificación CAL 009 con sesiones reales de staff (12/12).
- [x] 2. Avisos de seguridad: 146 → ~67; quedan riesgos medios que piden decisión (docs/CAL_010.md §2).
- [x] 3. "Save quote" de la calculadora rápida con save-quote protegido.
- [x] 4. Enlace de agenda seguro por cotización.
- [x] 5. Tabla de precios y cálculo central preparado (sin activar).
- [x] 6. Facturación investigada — falta que finanzas confirme el sistema oficial.
- [x] 7. Agente Calsan v1 en modo consulta (CAL 011, /admin/ai/agent).

## Otros pendientes
- [ ] Vincular las 8 órdenes sin cliente — lista con evidencia en docs/CAL_010.md §CAL 011-F; espera aprobación.
- [ ] Decidir si se activa el SMS automático de contrato (`contracts.auto_send_sms`).
- [x] Enviar enlace de agenda seguro desde el detalle de cotización en ventas (CAL 011).
- [ ] Fotos reales de drain rock y baserock; confirmar descripciones (espera material del cliente).
- [ ] Números de factura: confirmar con finanzas el sistema de facturación real.

## CAL 011 (encargo 9-nov-2026, Fidel)
- [x] Proteger fotos/archivos de clientes, cámaras y perfiles; personal desactivado sin permisos.
- [x] Revisar los 11 avisos graves (0 graves tras el cambio).
- [x] Envío del enlace de agenda desde ventas: vencimiento, revocación, reintentos sin duplicar.
- [x] Lista de órdenes sin cliente con evidencia (sin reasignar).
- [x] Agente Calsan en modo consulta.
- [ ] Publicar la vista previa — espera autorización de Fidel.
- [ ] Decidir advertencias restantes del escaneo (chat público, borradores, contraseñas filtradas).

## Propuesta de precios por zona (encargo 9-nov-2026, Fidel)
- [x] Plantillas de costeo: registro de 10–15 servicios desde Oakland, recorridos compartidos, costo del camión (sin activar tarifas).
- [x] Comparar las dos yardas de Oakland (845 92nd Ave y 1020 46th Ave) por zona con rutas por carretera; yarda principal y alternativa propuestas (v3, 15-nov-2026).
- [ ] Confirmar disponibilidad diaria (camiones, choferes, cajas) por yarda — espera a Fidel/operaciones.
- [ ] Llenar costos y servicios reales — espera costos confirmados de camión, vertedero, puentes, gastos generales y margen objetivo de Fidel.
- [ ] Proponer precio por zona y comparar márgenes — después de lo anterior; zonas siguen provisionales.
- [ ] Decidir "entrega incluida" frente al recargo por distancia — falta saber cómo se armó la lista META 2026.

## CAL 012 — Días adicionales $50 (encargo 15-nov-2026, Fidel)
- [x] Configuración única con versión y fecha de vigencia; cotizador, ventas, contratos y textos conectados (sin activar).
- [x] Pruebas 7/8/10/14 días y conservación de condiciones existentes.
- [x] Documentar conteo de días, retrasos de Calsan y decisiones (docs/CAL_012_RENTAL_DAYS.md).
- [ ] Activar — espera decisiones de Fidel (§5: conteo, retrasos, cobro automático, fecha de vigencia, material pesado).
- [ ] Cambios del backend preparados (chat público, PDF interno, agente, cobro por retraso) — se aplican al activar.

## CAL 013 — Catálogo de precios por categoría (encargo 15-nov-2026, Fidel)
- [x] Revisar tablas, permisos y acceso de clientes existentes.
- [x] Estructura del catálogo, categorías, acuerdos, promociones y registro (preparada, sin aplicar).
- [x] Cálculo único en servidor y herramienta de consulta del agente (preparados, sin desplegar).
- [x] Pruebas aisladas: 26/26 cálculo, 22/22 permisos y servidor en base local.
- [x] Vista previa en Admin → Pricing → Customer Categories y matriz de 728 tarifas pendientes.
- [ ] Aprobar importes y decisiones (docs/CAL_013_PRICE_CATALOG.md §5) — espera a Fidel.
- [ ] Activar en backend y publicar — espera autorización.
