# CAL 012 — Política de días adicionales (preparada, NO activa)

Encargo de Fidel Calva, 15-nov-2026. Estado: **preparada y probada; no activada en el backend compartido; no publicada.**
No autoriza cargos automáticos, mensajes a clientes ni cambios en otras tarifas.

## 1. Política confirmada (versión `RDP-2026.11-v2`)
- Incluye 7 días naturales (sábados y domingos cuentan).
- Cada día adicional: $50, a partir del día 8.
- Fórmula: `máx(0, días totales − 7) × $50`.
- Solo nuevas rentas. Cotizaciones, órdenes y contratos existentes conservan sus condiciones.

| Días | Adicional |
|---|---|
| 7 | $0 |
| 8 | $50 |
| 10 | $150 |
| 14 | $350 |

## 2. Una sola configuración
`supabase/functions/_shared/rental-policy.ts` (el sitio la carga vía `src/lib/pricing/rentalPolicy.ts`; las funciones del backend pueden importarla directamente).
Contiene la política vigente hoy (`RDP-2026.03-legacy`), la nueva (`RDP-2026.11-v2`), el interruptor `RENTAL_DAY_POLICY_ACTIVATION` (hoy `null`), cálculo en centavos, resolución por fecha de vigencia (America/Los_Angeles) y la “foto” de condiciones (`rentalTermsSnapshot`) para guardar en cada nueva cotización/orden/contrato.

Mientras el interruptor esté apagado todo devuelve exactamente lo de hoy: **$15/día en la calculadora en línea y $35/día en términos, contratos, FAQ y cobro por retraso.** Al activarlo, ambos pasan a $50.

### Conectado (sitio, solo vista previa hasta publicar)
- Cotizador V3 (`/quote` y ventas “New quote”): cálculo, selector de días, resumen y confirmación.
- Ventas: detalle de cotización, tarjeta y selector de nivel, guion de llamada, PDF de cotización, biblioteca de extras.
- Administración: panel de días de renta, reglas de exhibición pública, resumen de precios, salud de configuración, cobro por retraso y cola de aprobaciones (valor de respaldo), precios por ubicación.
- Contratos y Términos (`EXTRA_DAY_NOTICE` → `POLICIES.extraDayCost`).
- Textos públicos: Pricing, How It Works, FAQ, páginas de servicio/trabajo/ciudad/ZIP, plantilla de nuevo mercado, PDF de lista de precios.
- Corregida una tercera cifra contradictoria: la FAQ de `/pricing` decía **$20/día**; ahora usa la configuración ($35 hoy, $50 al activar).

### No modificado a propósito (backend compartido)
Chat público `calsan-dumpster-ai`, PDF interno, agente Calsan, `save-quote`, `create-order-from-quote` y la automatización `overdue-billing-daily`. Cambios listos en `docs/CAL_012_prepared/03_backend_changes.md`.

### No son esta política (no se tocaron)
Permisos de calle “$5–15/día”, costo de proveedores `vendor_rates.extra_day_cost`, descuento “Free Extra Day”, $15 o $35 de otros conceptos, límites de páginas SEO por día.

## 3. Conservación de condiciones existentes (evidencia)
- **Cotizaciones**: guardan su total (`subtotal`). Hay 3 con más de 7 días — CA-219 (14 d, $1,175), CA-460 (10 d, $758), CA-543 (14 d, $818); el código no recalcula totales guardados.
- **Contratos**: `quote_contracts.terms_content` guarda el texto firmado; el texto nuevo solo afecta contratos generados después.
- **Órdenes**: hoy NO guardan tarifa diaria; el cobro por retraso usa una tarifa global (`overdue.daily_rate` = 35). Cambiar esa clave sin la “foto” por orden cobraría $50 a órdenes existentes. Por eso la migración preparada agrega `rental_policy_version` y `extra_day_rate_cents`; vacío = condiciones anteriores.

## 4. Cómo se cuentan los días hoy (hallazgo)
- La calculadora solo multiplica los días elegidos (3, 7, 10, 14); no mide fechas.
- En operación, `days_out` = periodos completos de 24 h desde `deployed_at` (función `update_assets_days_out`); el cobro empieza cuando `days_out > 7`. Es decir: cuenta horas, no días naturales, y el día de entrega es el día 0.
- No existe registro de cuándo pidió el cliente la recogida ni de quién causó un retraso.

## 5. Decisiones pendientes (antes de activar)
1. **Día de entrega y de recogida.**
   - Opción A “inclusiva”: el día de entrega es el día 1 y el de recogida cuenta. Entrega lunes → recogida domingo = 7 días ($0); lunes siguiente = 8 días ($50).
   - Opción B “noches”: el día de entrega es el día 0. Entrega lunes → recogida lunes siguiente = 7 días ($0); martes = 8 días ($50).
   - Ambas están programadas (`countRentalDays`) y probadas; no hay valor por defecto. La lectura literal de “7 días naturales” es la A. Debe decidir Fidel.
2. **Retrasos atribuibles a Calsan.** Propuesta: los días cobrables terminan en la fecha en que el cliente pidió la recogida (con el aviso requerido) más el plazo de recogida que Calsan se compromete a cumplir; los días posteriores por falta de camión/chofer/ruta de Calsan no se cobran. Acceso bloqueado, caja sobrellenada o cliente no listo sí siguen contando. Falta definir: canal válido del aviso (llamada, SMS, portal), hora límite, plazo comprometido (¿mismo día o siguiente día hábil?) y si domingos/festivos cuentan para el plazo. Requiere los campos `pickup_requested_at` y `pickup_delay_cause` (migración preparada).
3. **Cobro automático.** `overdue-billing-daily` corre diario y tiene `auto_bill_enabled = true` para contratistas y comerciales hasta $250 (5 días a $50). Hoy no hay cajas desplegadas, así que no ha cobrado nada. Esta instrucción no autoriza cargos automáticos: recomiendo apagarlo o exigir aprobación para todos antes de activar. Además crea números de factura `INV-OD-…`, que choca con “no renumerar facturas”.
4. **Momento que fija la tarifa.** ¿Una cotización enviada antes de la fecha de vigencia y aceptada después conserva $15/$35 o pasa a $50? Propuesta: conserva las condiciones de la cotización durante su validez.
5. **Tarifa “acordada” en rentas anteriores.** La calculadora mostró $15/día, pero términos, contratos y la automatización dicen $35. El código mantiene el comportamiento actual (órdenes sin “foto” → $35). Confirmar cuál se respeta si una renta antigua se excede.
6. **Material pesado.** 24 tarifas de material pesado tienen 5 días incluidos (28 tienen 7). ¿Los 7 días aplican también a pesado?
7. **Fecha de vigencia** y aviso a clientes (no se envía nada sin autorización).
8. **Revisión legal** del texto de Términos/contratos y subir `TERMS_VERSION`/`CONTRACT_VERSION`.

## 6. Activación (cuando Fidel la autorice)
1. Resolver §5.
2. Aplicar `docs/CAL_012_prepared/01_rental_policy_schema.sql` (aditivo).
3. Cambiar backend según `03_backend_changes.md`; decidir cobro automático.
4. Registrar la versión y fecha: `02_register_policy_data.sql`.
5. En código: `RENTAL_DAY_POLICY_ACTIVATION = { version: 'RDP-2026.11-v2', effectiveFrom: 'YYYY-MM-DD' }`; subir versiones de términos/contrato.
6. Correr `bun test ./tests/rental-day-policy.test.ts` y cotizar 7/8/10/14 días en vista previa; luego publicar.

## 7. Pruebas realizadas (15-nov-2026)
- `tests/rental-day-policy.test.ts`: 20/20 — 7→$0, 8→$50, 10→$150, 14→$350; 3 días → $0; misma tarifa en calculadora y términos; interruptor apagado → hoy $15/$35; activación exacta a medianoche de Los Ángeles; versión desconocida o fecha inválida no activan; registros sin “foto” conservan $35; “foto” legado $15 no se reprecia; “foto” v2 cobra $50; métodos A y B de conteo.
- `tests/official-price.test.ts` sigue pasando (8/8).
- Vista previa: `/pricing`, `/terms`, `/how-it-works` muestran $35/día (sin cambio); `/quote` carga sin errores.
- No probado: la vista previa con la política activada; funciones del backend (no se cambiaron).

## 8. Recuperación
Volver `RENTAL_DAY_POLICY_ACTIVATION` a `null` regresa todo el sitio a las tarifas anteriores. Las columnas nuevas son aditivas; las órdenes creadas con v2 conservan su “foto”. Revertir `overdue.daily_rate` al valor previo si se cambió.
