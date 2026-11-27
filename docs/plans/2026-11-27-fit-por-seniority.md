# Fit por seniority y elegibilidad — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Que el Job Search Agent mande hasta 10 ofertas por corrida, todas postulables desde Argentina y del nivel correcto, buscando en las 4 familias de rol y evaluando contra el perfil recalibrado.

**Architecture:** Apps Script V8 carga todos los `.js` del proyecto en un único scope global. La lógica nueva va en archivos chicos de funciones puras (`Familias.js`, `Filtros.js`, `Seleccion.js`, `Email.js`) que se testean localmente con `node --test` cargándolos en un contexto `vm`. `Código.js` queda como orquestador con las llamadas a servicios de Google (UrlFetchApp, SpreadsheetApp, GmailApp). Deploy con `clasp push`.

**Tech Stack:** Google Apps Script (V8), JSearch (RapidAPI), Gemini API, Node 24 `node:test` + `node:vm` solo para tests locales, clasp 3.4.1.

**Spec:** `C:\Users\agust\Documents\Cosas personales\Vault-de-Oso\Proyectos\Buscador de trabajo\diseno-fit-por-seniority-2026-11.md`

## Global Constraints

- Proyecto: `C:\Users\agust\Documents\Codigo\job-search-agent` (git local, backup en commit `2d1edd2`). **No crear remoto ni pushear a GitHub**: `Código.js` tiene API keys.
- No usar `Documents/Codigo/Job Search Agent.gs` (copia vieja de junio).
- JSearch: máximo **6 consultas por corrida** (corre a diario; límite gratis 200/mes).
- Apps Script: ejecución ≤ 6 minutos; sin dependencias npm en el código que se sube.
- Mail: hasta **10** ofertas con puntaje **≥ 65**, agrupadas por familia, con variante de CV.
- Fórmula de puntaje existente intacta: `PESOS_FIT` 0.40 / 0.30 / 0.20 / 0.10, `clasificarFit` (Alto ≥ 70, Medio ≥ 40).
- Familias, niveles y variante de CV (de la spec):
  - `network` — junior y semi-senior — CV "A — Network Telecom"
  - `cloud` — junior y semi-senior — CV "B — Cloud Infrastructure"
  - `soc` — junior y semi-senior — CV "A — Network Telecom"
  - `data` — trainee y junior — sin CV ("Sin variante todavía")
- Modalidad aceptada en todas las familias: remoto, híbrido o presencial; híbrido/presencial solo Buenos Aires/AMBA.
- Los tips de Gemini solo pueden sugerir destacar experiencia que figure en `PERFIL`.
- Tests locales y docs no se suben a Apps Script (`.claspignore`).

## Review Focus

1. Títulos "Semi Senior", "Semi-Senior", "Ssr" o "SSR" son el nivel objetivo: el filtro de seniority **no** debe descartarlos (test en Task 2).
2. La frase de inelegibilidad aparece después del carácter 500 de la descripción (que se trunca para el prompt): el filtro tiene que ver el texto completo (test en Task 2).
3. JSearch devuelve `job_country` vacío en una búsqueda del mercado Argentina: la oferta se conserva, no se descarta por ubicación (test en Task 2).
4. Gemini responde mal y la oferta queda con `fitScore: null`: nunca llega al mail (test en Task 3).
5. Ninguna oferta pasa el filtro: igual sale un mail con "0 ofertas" y el conteo de descartes, sin mail de error (test en Task 5).

---

### Task 1: Familias, rotación de búsquedas y arnés de tests

**Files:**
- Create: `Familias.js`
- Create: `tests/cargar.js`, `tests/familias.test.js`
- Create: `package.json` (solo `{"private":true,"scripts":{"test":"node --test tests/"}}`)
- Create: `.claspignore` (excluir `tests/**`, `docs/**`, `package.json`, `node_modules/**`, `.git/**`)

**Interfaces:**
- Produces:
  - `FAMILIAS: { [id: 'network'|'cloud'|'soc'|'data']: { nombre: string, niveles: string[], cvVariante: string } }` con los valores de Global Constraints. `nombre`: "Network / Telecom / NOC", "Cloud Infrastructure / Ops", "Ciberseguridad / SOC", "Data / Analytics".
  - `BUSQUEDAS_FAMILIA: Array<{ familia: string, mercado: 'ar'|'remoto', keywords: string }>` — exactamente 8, en este orden:
    1. network/ar "Network Engineer NOC Telecom"
    2. network/remoto "Network Engineer Telecom NFV"
    3. cloud/ar "Cloud Infrastructure Engineer"
    4. cloud/remoto "Cloud Operations Engineer"
    5. soc/ar "SOC Analyst Ciberseguridad"
    6. soc/remoto "SOC Analyst"
    7. data/ar "Data Analyst Junior Trainee"
    8. data/remoto "Junior Data Analyst"
  - `busquedasDelDia(fecha: Date, cantidad = 6): Array<Busqueda>` — rotación circular sobre las 8: el índice inicial es `(diaDelAño(fecha) * cantidad) % 8`, donde `diaDelAño` cuenta desde 1 el 1 de enero en la fecha local.
  - `armarUrlJSearch(busqueda: Busqueda): string` — mercado `ar`: `query = "<keywords> in Buenos Aires, Argentina"` y `&country=ar`; mercado `remoto`: `query = "<keywords> remote LATAM"` y `&work_from_home=true`. Ambos con `page=1&num_pages=1&date_posted=3days`, query con `encodeURIComponent`.
  - `tests/cargar.js`: `cargar(...archivos: string[]): (nombre: string) => any` — lee los archivos de la raíz del proyecto, los concatena, los corre en un `vm.createContext({})` con el sufijo `;globalThis.__get = (n) => eval(n);` y devuelve `__get` (así se acceden también los `const` de nivel superior).

- [ ] **Step 1: Write the failing tests** en `tests/familias.test.js`:
  - `FAMILIAS` tiene exactamente las claves `network, cloud, soc, data`; `FAMILIAS.data.niveles` es `['trainee','junior']`; `FAMILIAS.soc.cvVariante === 'A — Network Telecom'`.
  - `BUSQUEDAS_FAMILIA.length === 8` y cada familia aparece una vez con `ar` y una con `remoto`.
  - `busquedasDelDia(new Date(2026, 0, 1)).length === 6` y empieza por el índice `(1*6)%8 = 6` (o sea `data/ar`).
  - Dos días seguidos cubren las 8 búsquedas al menos una vez.
  - `armarUrlJSearch` de `network/ar` contiene `country=ar` y `date_posted=3days`; la de `soc/remoto` contiene `work_from_home=true` y `remote%20LATAM`.
- [ ] **Step 2: Run** `npm test` → FAIL (`Familias.js` no existe).
- [ ] **Step 3: Implement** `tests/cargar.js`, `Familias.js`, `package.json`, `.claspignore` según Interfaces.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: familias de rol y rotacion de busquedas"`

### Task 2: Filtro duro de elegibilidad

**Files:**
- Create: `Filtros.js`, `tests/filtros.test.js`

**Interfaces:**
- Consumes: `FAMILIAS` (Task 1).
- Produces:
  - Oferta (forma que arma `buscarOfertas` en Task 5): `{ empresa, rol, ubicacion, link, fuente, fecha, descripcion /*≤500*/, textoCompleto /*descripción entera*/, modalidad, pais /*job_country o ''*/, familia, mercado }`.
  - `evaluarElegibilidad(oferta): { ok: boolean, motivo: null | 'seniority' | 'elegibilidad' | 'ubicacion' }` — reglas evaluadas en este orden, la primera que falla define el motivo:
    1. **seniority**: título con `senior`, `sr`/`sr.`, `lead`, `principal`, `staff`, `manager`, `director`, `architect`, `head`, `III` como palabra → descarta, **excepto** si es semi-senior (`semi senior`, `semi-senior`, `semisenior`, `ssr`). En `data`, además descarta si el título no contiene `trainee`, `intern`, `internship`, `pasante`/`pasantía`, `junior` o `jr`.
    2. **elegibilidad** (sobre `textoCompleto`, sin importar mayúsculas): `u.s. citizen`/`us citizen`, `citizenship`, `clearance`, `green card`, `must reside in the us`/`united states`, `authorized to work in the united states`, `w2`/`w-2`.
    3. **ubicacion**: si `mercado === 'ar'` → ok (aunque `pais` venga vacío). Si `pais === 'AR'` → ok. Si no, solo ok cuando título, ubicación o `textoCompleto` mencionan `latam`, `latin america`, `south america`, `argentina`, `anywhere`, `worldwide` o `americas`.
  - `contarDescartes(resultados: Array<{ok, motivo}>): { seniority: number, elegibilidad: number, ubicacion: number }`.

- [ ] **Step 1: Write the failing tests** en `tests/filtros.test.js` (oferta base válida: `cloud/ar`, título "Cloud Operations Engineer", `pais:'AR'`):
  - "Senior DevOps Engineer" → `{ok:false, motivo:'seniority'}`; "Sr. Network Engineer" → seniority; "Network Engineer III" → seniority.
  - "Network Engineer Semi Senior", "SSR Cloud Engineer", "Analista SOC Semi-Senior" → `ok:true`.
  - `data` con "Data Analyst" → seniority; `data` con "Data Analyst Trainee" → ok.
  - `textoCompleto` con 600 caracteres de relleno y luego "Active security clearance required" → `motivo:'elegibilidad'` (Review Focus 2).
  - `remoto`, `pais:'US'`, sin palabras de LATAM → `motivo:'ubicacion'`; igual pero con "Remote - LATAM" en el título → ok.
  - `mercado:'ar'`, `pais:''` → ok (Review Focus 3).
  - `contarDescartes` de `[{ok:true},{ok:false,motivo:'seniority'},{ok:false,motivo:'seniority'},{ok:false,motivo:'ubicacion'}]` → `{seniority:2, elegibilidad:0, ubicacion:1}`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `Filtros.js` según Interfaces (regex con `\b` y flag `i`; la excepción semi-senior se chequea antes que la lista de senior).
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `git commit -am "feat: filtro duro de seniority, elegibilidad y ubicacion"` (agregar los archivos nuevos con `git add` primero).

### Task 3: Prompt de fit y selección para el mail

**Files:**
- Create: `Seleccion.js`, `tests/seleccion.test.js`

**Interfaces:**
- Consumes: `FAMILIAS` (Task 1).
- Produces:
  - `construirPromptFit(lote: Oferta[], perfil: string, bloqueFeedback: string): string` — mismo formato de respuesta JSON que hoy (`index, stack_match, industria_match, seniority_match, modalidad_match, razon, notas`). Cada oferta se lista como hoy y agrega la línea `Familia: <nombre> (niveles aceptados: <niveles unidos por ", ">)`. Debe incluir textualmente estas dos reglas:
    - `seniority_match: puntuá contra los niveles aceptados de la familia de cada oferta, no contra un nivel general.`
    - `notas: solo sugerí destacar experiencia que figure en el PERFIL. No sugieras herramientas ni experiencia que el perfil no tenga.`
  - `seleccionarParaMail(ofertas, max = 10, umbral = 65): Oferta[]` — se queda con `fitScore` numérico `>= umbral`, orden descendente por `fitScore`, corta en `max`.

- [ ] **Step 1: Write the failing tests:**
  - El prompt de un lote con una oferta `soc` contiene `Familia: Ciberseguridad / SOC (niveles aceptados: junior, semi-senior)` y las dos reglas textuales.
  - `seleccionarParaMail` con puntajes `[90, 64, 65, null, 80]` devuelve los puntajes `[90, 80, 65]` (Review Focus 4: `null` nunca entra).
  - Con 12 ofertas de puntaje 70, devuelve 10.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `Seleccion.js` según Interfaces. El texto de criterios de dimensiones se copia del prompt actual de `evaluarFitConGemini` en `Código.js`, para no cambiar cómo se puntúa.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: prompt con seniority por familia y seleccion para el mail"`

### Task 4: Mail agrupado por familia

**Files:**
- Create: `Email.js`, `tests/email.test.js`

**Interfaces:**
- Consumes: `FAMILIAS` (Task 1).
- Produces: `armarEmailHtml(seleccion: Oferta[], descartes: {seniority, elegibilidad, ubicacion}, fechaTexto: string): string`
  - Encabezado `Job Search Agent - <fechaTexto>` y la línea `<N> ofertas para revisar hoy`.
  - Una sección por familia que tenga ofertas, en el orden de `FAMILIAS`, con `<h3>` = `nombre` de la familia. Cada oferta: empresa, rol, modalidad, puntaje redondeado, link "Ver oferta", "CV sugerido: <cvVariante>", y "Por qué aplica" / "Tip" con `razon` y `notas`.
  - Con 0 ofertas: el texto `No hubo ofertas que pasen el filtro hoy.`
  - Pie: `Descartadas por filtro: <total> (seniority: x, elegibilidad: y, ubicación: z)` y `Ejecutado automáticamente todos los días.`
  - Reusar el estilo inline del HTML actual de `enviarEmailResumen`.

- [ ] **Step 1: Write the failing tests:** con una oferta `network` y una `cloud`: aparecen los `<h3>` "Network / Telecom / NOC" y "Cloud Infrastructure / Ops", y "CV sugerido: B — Cloud Infrastructure". Con `[]` y descartes `{seniority:3, elegibilidad:1, ubicacion:2}`: contiene "No hubo ofertas que pasen el filtro hoy." y "Descartadas por filtro: 6 (seniority: 3, elegibilidad: 1, ubicación: 2)".
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `Email.js`.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: mail agrupado por familia con CV sugerido"`

### Task 5: Integración en `Código.js`

**Files:**
- Modify: `Código.js` (`PERFIL` ~27-48, borrar `BUSQUEDAS` ~65-72, `runJobSearchAgent` ~78-114, `buscarOfertas` ~152-205, `evaluarFitConGemini` ~211-275, `guardarEnSheet` ~328-358, `enviarEmailResumen` ~363-454)
- Create: `tests/integracion.test.js`

**Interfaces:**
- Consumes: todo lo de Tasks 1-4.
- Produces: `runJobSearchAgent()` con este flujo: `getDatosSheet` → `buscarOfertas(links, busquedasDelDia(new Date()))` → `evaluarElegibilidad` a cada una → `contarDescartes` → `evaluarFitConGemini(elegibles, feedback)` → `guardarEnSheet` (Alto + Medio, como hoy) → `seleccionarParaMail` → `enviarEmailResumen(seleccion, descartes)`.

- [ ] **Step 1: Write the failing integration test** que carga `Familias.js, Filtros.js, Seleccion.js, Email.js, Código.js` con stubs globales de `UrlFetchApp`, `SpreadsheetApp`, `GmailApp`, `Utilities` (`sleep` no-op), `Logger` y `MailApp` si se usa. JSearch falso devuelve 3 trabajos: uno válido (`AR`, "Network Engineer"), uno "Senior Cloud Engineer", uno remoto `US` con "US citizenship required". Gemini falso devuelve dimensiones que dan 80. Afirmaciones:
  - Gemini recibió solo 1 oferta; el sheet recibió 1 fila con 23 columnas (16 actuales + Familia, Variante CV, Score, Stack, Industria, Seniority, Modalidad).
  - El HTML enviado contiene "Network / Telecom / NOC" y "Descartadas por filtro: 2 (seniority: 1, elegibilidad: 1, ubicación: 0)".
  - Variante con JSearch sin resultados válidos: se envía el mail con "No hubo ofertas que pasen el filtro hoy." y no se llama a `enviarEmailError` (Review Focus 5).
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** los cambios en `Código.js`:
  - `PERFIL` reemplazado por este texto exacto:
    ```
    Nombre: Agustín "Oso" Osorio. Buenos Aires, Argentina. Inglés avanzado certificado.
    Nivel: semi-senior. 5+ años en IT (1,5 en SOC + desde feb 2023 en Huawei), ~3,5 en infraestructura NFV/cloud.

    Experiencia actual: Cloud Core Engineer en Huawei (feb 2023 - presente), core 4G/5G de operadores de telecomunicaciones.
    En producción: NFVI sobre FusionSphere (OpenStack) — monitoreo de alarmas y capacidad en MAE y eSight, migración de VMs y nodos;
    MANO (NFVO/NSD y VNFM/LCM/VNFD) para healing y scaling, parametrizando templates; CNFs sobre Kubernetes (FusionStage) a través del MANO;
    AWS (EC2, VPC, Security Groups) en un esquema híbrido; KPIs 4G/5G en MAE y Grafana (uso); Wireshark con GTP/Diameter/S1AP; Python para reportes.

    Experiencia previa: Cybersecurity Analyst en Lightech (sep 2021 - feb 2023): monitoreo SIEM (Splunk, FortiSIEM) y Harmony Endpoint,
    triage y escalamiento a L2, reglas de firewall Fortinet, soporte de VPN, Wireshark junto a L2, MITRE ATT&CK.

    En desarrollo (no en producción): Docker, Kubernetes hands-on, Terraform, Prometheus. CI/CD con GitHub Actions en proyecto propio.
    Conocimientos: Linux (línea de comandos), redes Cisco (conceptual), React/Vite, Supabase, Gemini API.
    Educación: Tecnicatura en Gestión y Análisis de Datos (UBA, en curso); Ingeniería en Sistemas (UTN).

    Modalidad: remoto (desde Argentina), o híbrido/presencial en Buenos Aires/AMBA.
    ```
  - `buscarOfertas(ofertasExistentes, busquedas)`: usa `armarUrlJSearch(busqueda)`; cada oferta suma `textoCompleto` (descripción entera), `pais: job.job_country || ''`, `familia`, `mercado`; `fuente` pasa a `"JSearch"`.
  - `evaluarFitConGemini`: usa `construirPromptFit(lote, PERFIL, construirBloqueFeedback(feedback))` y guarda en cada oferta `dimensiones: {stack, industria, seniority, modalidad}` además de `fitScore` y `fit`.
  - `guardarEnSheet`: agrega al final de cada fila `FAMILIAS[o.familia].nombre, FAMILIAS[o.familia].cvVariante, o.fitScore, stack, industria, seniority, modalidad` (cadena vacía si falta); antes de escribir, si la celda de encabezado de la columna 17 está vacía, escribe los 7 encabezados en la fila 1.
  - `enviarEmailResumen(seleccion, descartes)`: asunto `Job Search Agent - <N> ofertas - <dd/mm/yyyy>`; cuerpo `armarEmailHtml(...)`; mismo método de envío que hoy.
  - Borrar `BUSQUEDAS` y el HTML viejo de `enviarEmailResumen`.
- [ ] **Step 4: Run** `npm test` → PASS (todas las suites).
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: integrar filtro, familias y mail nuevo en el agente"`

### Task 6: Deploy y verificación real

**Files:** ninguno nuevo.

- [ ] **Step 1:** `clasp status` → lista solo `appsscript.json`, `Código.js`, `Familias.js`, `Filtros.js`, `Seleccion.js`, `Email.js` (nada de `tests/`, `docs/`, `package.json`).
- [ ] **Step 2:** `clasp push` → "Pushed 6 files".
- [ ] **Step 3:** Agustín corre `testAgent` desde el editor de Apps Script (o lo dispara el trigger diario). Verificar en Gmail el mail nuevo: secciones por familia, "CV sugerido", pie con descartes, y ninguna oferta solo-EE.UU. ni senior. Verificar en el sheet las 7 columnas nuevas.
- [ ] **Step 4:** Si algo falla, `git log` y `clasp push` de la versión anterior (`2d1edd2`) para volver atrás.
- [ ] **Step 5: Commit** cualquier ajuste: `git commit -am "fix: ajustes tras la primera corrida real"`.

### Task 7: Guía de búsquedas manuales y notas del vault

**Files:**
- Create: `C:\Users\agust\Documents\Cosas personales\Vault-de-Oso\Job Search\Recursos\busquedas-manuales.md`
- Modify: `C:\Users\agust\Documents\Cosas personales\Vault-de-Oso\Proyectos\Buscador de trabajo\Agente buscador.md` (historial)

- [ ] **Step 1:** Escribir la guía con frontmatter del vault (`status`, `área`, `fecha`, `tipo: guia`) y `## Links relacionados`. Para cada familia (con su nivel) y cada sitio — LinkedIn, Computrabajo, Bumeran, Indeed, Get on Board — una búsqueda lista para pegar, los filtros a marcar (nivel, fecha, modalidad, ubicación) y cómo dejarla guardada como alerta. Más la rutina: 2 sesiones por semana de ~30 min.
- [ ] **Step 2:** En `Agente buscador.md`, agregar al historial: fecha 27/11/2026, link a la spec y al plan, qué cambió y que el código vive en `Documents/Codigo/job-search-agent` vía clasp.
- [ ] **Step 3:** Verificar que los wikilinks nuevos apuntan a notas existentes (`entrevistas-2026`, `cv-y-linkedin-2026-11`, `diseno-fit-por-seniority-2026-11`).
- [ ] **Step 4: Commit** en el repo del vault solo si Agustín lo pide.
