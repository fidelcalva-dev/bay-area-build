# CAL 013 — Catálogo central de precios por categoría de cliente

Encargo de Fidel Calva, 15-nov-2026. **Estado: preparado y probado en una base de datos aislada. Nada activo en el backend compartido. No publicado.**

## 1. Revisión de lo existente
| Pieza | Qué hay hoy | Uso en CAL 013 |
|---|---|---|
| `customers.customer_type` | Lo detecta el cotizador (homeowner/contractor); lo declara el visitante | **No confiable** para precio; no se usa |
| `customers.contractor_tier`, `contractor_tiers`, `contractor_pricing_rules` | Descuentos en % (5/8/10 %) sin aprobación; 0 cuentas de contratista aprobadas | Se conservan sin cambios; el nuevo catálogo usa precios explícitos con aprobación |
| `public_price_catalog` (19 filas), `market_price_versions` | Exhibición pública / versiones por mercado | Sin cambios |
| `src/lib/price-list-data.ts` | Lista META 2026 por ZIP que usan web y ventas | Sigue igual; solo se añadió `getZipGroupCode` (referencia, sin cambiar precios) |
| Acceso de clientes | Portal con código SMS (`customer_sessions`) o enlace mágico; no usan cuentas de Lovable Cloud | El servicio de precios valida esa sesión en el servidor |
| Permisos de personal | `has_any_role`, `current_user_is_office_staff()` (niegan personal desactivado) | Reutilizados |

## 2. Qué quedó preparado
- **Estructura** (`docs/CAL_013_prepared/01_customer_price_catalog.sql`, aditiva): versiones del catálogo, ZIP→zona por versión, categoría por cuenta (por defecto *regular*), tarifas por categoría, acuerdos por cuenta, promociones separadas (sin acumulación, forzado en la base) y registro de cambios. Cada tarifa guarda categoría, zona, tamaño, material, precio, días incluidos, peso o volumen incluido, sobrepeso, cargos adicionales, vigencia y estado de aprobación.
- **Reglas en la base**: el público solo lee tarifas *regular* aprobadas y vigentes; tarifas especiales y acuerdos solo personal de oficina activo; cambiar categoría solo con `set_customer_price_category` (admin/system_admin/owner activos, con motivo); aprobar sin precio o sin vigencia se rechaza; todo cambio queda registrado.
- **Cálculo único** (`supabase/functions/_shared/customer-pricing.ts`): acuerdo de cuenta > tarifa de la categoría autorizada > revisión de ventas. No usa la regular como respaldo para categorías especiales. 7 días incluidos y $50/día desde el 8. Promoción solo para cliente nuevo regular. Rechaza totales del navegador que difieran en 1 centavo.
- **Servicio del servidor** (`_shared/customer-price-service.ts`): decide quién pregunta (visitante, cliente con sesión, personal) y lee la categoría de la base; ignora `category`, `price`, `total`, `customer_type` enviados por el navegador; un visitante que manda el ID de otro cliente no obtiene nada extra.
- **Función nueva y herramienta del agente**: listas en `supabase/prepared-functions/` (fuera de la carpeta que se despliega). Cambios a `save-quote`, agente, cotizador y portal descritos en `docs/CAL_013_prepared/02_backend_changes.md`.
- **Vista previa**: Admin → Pricing → *Customer Categories* (solo vista previa del sitio). Muestra reglas, la matriz pendiente y un simulador con tarifas ficticias TEST. No lee ni escribe el backend.
- **Matriz de tarifas pendientes**: `/mnt/documents/CAL_013/matriz_tarifas_pendientes_v1.xlsx` — 728 celdas (4 categorías × 14 zonas × 13 tamaño/material), **0 aprobadas**. La lista web aparece solo como referencia, no asignada.

## 3. Qué funciona en producción
Nada de CAL 013. El sitio publicado y el backend siguen exactamente igual: precios de la lista actual calculados en el navegador, `save-quote` guarda el subtotal enviado (riesgo ya documentado en CAL 010), agente con sus 6 herramientas de consulta.

## 4. Pruebas (15-nov-2026)
Entorno aislado: PostgreSQL 17 local en el sandbox (`/tmp/pgiso`, puerto 55432) con una réplica mínima de Supabase; las funciones de permisos se copiaron tal cual del backend (solo lectura). El ayudante de pruebas borra las variables de conexión para no poder tocar el backend compartido.

| Archivo | Resultado | Qué prueba |
|---|---|---|
| `tests/customer-pricing.test.ts` | 26/26 | tarifas por categoría y acuerdo; pendiente/faltante/borrador/vencida → revisión; 7/8/10/14 días = +$0/50/150/350; promociones sin acumular; total manipulado → 409; categoría del navegador ignorada; web = ventas; portal = ventas para el mismo cliente; personal desactivado → 403 |
| `tests/customer-pricing-isolated-db.test.ts` | 22/22 | migración no cambia cotizaciones existentes (huella idéntica); cuentas existentes y nuevas = regular; visitante no ve especiales, acuerdos, categorías ni registro; cliente no cambia su categoría (tabla ni función) ni ve tarifas ajenas; ventas ve todo pero no aprueba; admin desactivado pierde acceso; admin activo aprueba con motivo y queda registrado; tarifa sin precio no se aprueba; servidor: precio por categoría, rechazo de manipulación, portal = ventas, broker pendiente → revisión; agente: consulta con la sesión del usuario, desactivado y cliente no ven especiales, no escribe nada |
| `tests/rental-day-policy.test.ts`, `tests/official-price.test.ts` | 20/20, 8/8 | sin regresiones |

Todos los datos son ficticios (`TEST`, `@calsan.test`); sin mensajes, cobros ni órdenes reales. No probado: la función desplegada contra el backend real, el portal del cliente con sesión real y el agente con el modelo (requieren activar).

Repetir: arrancar PostgreSQL local (usuario sin privilegios, `pg_ctl -D /tmp/pgiso/data -o "-p 55432 -k /tmp/pgiso" start`) y `bun test ./tests/customer-pricing-isolated-db.test.ts`. Si la base local no está, esas pruebas se omiten.

## 5. Decisiones pendientes
1. Importes de las 728 celdas (ninguno aprobado).
2. Alcance de la lista PDF META 2026: ¿regular u otra categoría?
3. Zonas: 14 grupos ZIP actuales o las 10 zonas provisionales de la propuesta.
4. Peso/volumen incluido para limpio y mixto; sobrepeso ($165 vs $65 en el sistema); cargos adicionales por categoría.
5. Categoría sin tarifa propia: revisión de ventas (configurado) o usar la regular.
6. Roles que aprueban: admin, system_admin, owner (configurado). ¿Agregar finanzas o ventas-admin?
7. Promoción de cliente nuevo: monto, vigencia y definición (configurado: sin órdenes previas).
8. Conteo de días y retrasos de Calsan: pendientes de CAL 012 §5; sin eso no se activan cobros por días.

## 6. Pasos para activar
1. Aprobar importes y decisiones de §5; llenar la matriz.
2. Aplicar `01_customer_price_catalog.sql` (aditivo) y cargar la versión aprobada con sus zonas y tarifas.
3. Asignar categorías especiales una por una con `set_customer_price_category` (motivo obligatorio).
4. Desplegar `customer-quote-price`, cambiar `save-quote` y el agente según `02_backend_changes.md`.
5. Conectar cotizador web, ventas y portal al servicio; mostrar "Sales will confirm your price" en revisión.
6. Repetir las pruebas aisladas y las vivas con cuentas `@calsan.test`; luego publicar.

## 7. Recuperación
La estructura es aditiva: si algo falla, el sitio sigue usando la lista actual. Retirar la función nueva o devolver `save-quote` a su versión anterior regresa al comportamiento de hoy. Cotizaciones existentes no se modifican; las nuevas guardan su tarifa y versión.
