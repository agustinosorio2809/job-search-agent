// ============================================================
// JOB SEARCH AGENT - Google Apps Script
// Oso - Búsqueda Laboral 2026
// IA: Google Gemini (gratis) | Jobs: JSearch via RapidAPI (gratis)
// ============================================================
// INSTRUCCIONES:
// 1. Abrí script.google.com y creá un nuevo proyecto
// 2. Pegá este código completo
// 3. Completá las 3 keys en CONFIG abajo
// 4. Ejecutá setupTrigger() UNA sola vez
// 5. Autorizá los permisos que pide Google
// ============================================================

const CONFIG = {
  get GEMINI_API_KEY() { return leerClave("GEMINI_API_KEY"); },
  get RAPIDAPI_KEY() { return leerClave("RAPIDAPI_KEY"); },
  get SHEET_ID() { return leerClave("SHEET_ID"); },
  get EMAIL_DESTINO() { return leerClave("EMAIL_DESTINO"); },
  HORA_EJECUCION: 10,
  NOMBRE_HOJA: "Job Search Tracker - Oso 2026",
};

// Las claves viven en las propiedades del script (Configuración del proyecto >
// Propiedades del script), no en el código. Ver README.
function leerClave(nombre) {
  const valor = PropertiesService.getScriptProperties().getProperty(nombre);
  if (!valor) throw new Error(`Falta la propiedad del script "${nombre}"`);
  return valor;
}

// ============================================================
// PERFIL - usado por Gemini para evaluar fit
// ============================================================

const PERFIL = `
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
`;

// ============================================================
// PESOS PARA EL CALCULO DE FIT (deben sumar 1.0)
// ============================================================

const PESOS_FIT = {
  stack:     0.40,
  industria: 0.30,
  seniority: 0.20,
  modalidad: 0.10,
};

// ============================================================
// FUNCIÓN PRINCIPAL
// ============================================================
// Las búsquedas del día salen de busquedasDelDia (Familias.js).

function runJobSearchAgent() {
  Logger.log("=== Iniciando Job Search Agent ===");

  try {
    const sheetData = getDatosSheet();
    Logger.log(`Ofertas existentes: ${sheetData.links.size}`);
    Logger.log(`Ofertas con feedback (aplicadas/descartadas): ${sheetData.feedback.length}`);

    const { ofertas: ofertasNuevas, fallidas: busquedasFallidas } =
      buscarOfertas(sheetData.links, busquedasDelDia(new Date()));
    Logger.log(`Ofertas nuevas encontradas: ${ofertasNuevas.length}`);

    // Filtro duro antes de Gemini: seniority, elegibilidad y ubicación
    const resultados = ofertasNuevas.map(o => evaluarElegibilidad(o));
    const elegibles = ofertasNuevas.filter((o, i) => resultados[i].ok);
    const descartes = contarDescartes(resultados);
    Logger.log(`Elegibles: ${elegibles.length} | Descartes: ${JSON.stringify(descartes)}`);

    const ofertasEvaluadas = evaluarFitConGemini(elegibles, sheetData.feedback);

    // Las que Gemini no evaluó (fitScore no numérico) no se guardan: así su link
    // no queda deduplicado y se reintentan en la próxima corrida.
    const conScore = ofertasEvaluadas.filter(o => typeof o.fitScore === "number");
    const sinEvaluar = ofertasEvaluadas.length - conScore.length;

    const ofertasAlto  = conScore.filter(o => o.fit === "Alto");
    const ofertasMedio = conScore.filter(o => o.fit === "Medio");

    Logger.log(`Alto: ${ofertasAlto.length} | Medio: ${ofertasMedio.length} | Sin evaluar: ${sinEvaluar}`);

    guardarEnSheet([...ofertasAlto, ...ofertasMedio]);
    enviarEmailResumen(seleccionarParaMail(conScore), descartes, { sinEvaluar, busquedasFallidas });

    Logger.log("=== Agente finalizado con éxito ===");

  } catch (error) {
    Logger.log(`ERROR: ${error.message}`);
    enviarEmailError(error.message);
  }
}

// ============================================================
// PASO 1: Leer Sheet (links existentes + feedback de aplicaciones)
// ============================================================
// Columnas del sheet (0-indexed):
// 0 ID | 1 Fecha | 2 Empresa | 3 Rol | 4 Modalidad | 5 Ubicación | 6 Link |
// 7 Fuente | 8 Fit Score | 9 Estado | 10 Contacto | 11 Email Contacto |
// 12 Cover Letter | 13 Fecha Entrevista | 14 Notas | 15 Última Actualización |
// 16 Familia | 17 Variante CV | 18 Score | 19 Stack | 20 Industria | 21 Seniority | 22 Modalidad

function getDatosSheet() {
  const sheet = SpreadsheetApp.openById(CONFIG.SHEET_ID)
    .getSheetByName(CONFIG.NOMBRE_HOJA);
  const datos = sheet.getDataRange().getValues();

  const links = new Set();
  const feedback = [];

  for (let i = 1; i < datos.length; i++) {
    const fila = datos[i];
    if (fila[6]) links.add(fila[6].toString().trim());

    const estado = (fila[9] || "").toString().trim();
    // Solo nos interesa feedback de ofertas donde el usuario ya tomó una decisión
    if (estado && estado !== "Por aplicar") {
      feedback.push({
        empresa: fila[2],
        rol:     fila[3],
        fit:     fila[8],
        estado:  estado,
        notas:   fila[14] || "",
      });
    }
  }

  return { links, feedback };
}

// ============================================================
// PASO 2: Buscar con JSearch (endpoint: Search)
// ============================================================

// Devuelve { ofertas, fallidas }: fallidas cuenta las búsquedas con error HTTP,
// excepción o respuesta sin array `data`. Una búsqueda fallida no corta las demás.
function buscarOfertas(ofertasExistentes, busquedas) {
  const todas = [];
  let fallidas = 0;
  const vistos = new Set(ofertasExistentes);

  for (const busqueda of busquedas) {
    try {
      Logger.log(`Buscando: "${busqueda.keywords}" (${busqueda.familia}, ${busqueda.mercado})`);

      const url = armarUrlJSearch(busqueda);

      const options = {
        method: "GET",
        headers: {
          "X-RapidAPI-Key":  CONFIG.RAPIDAPI_KEY,
          "X-RapidAPI-Host": "jsearch.p.rapidapi.com",
        },
        muteHttpExceptions: true,
      };

      const response = UrlFetchApp.fetch(url, options);
      const codigo = response.getResponseCode();
      if (codigo >= 400) throw new Error(`HTTP ${codigo}`);
      const data = JSON.parse(response.getContentText());
      if (!Array.isArray(data.data)) throw new Error("respuesta sin array data");

      if (data.data.length > 0) {
        for (const job of data.data) {
          const link = job.job_apply_link || job.job_url || "";
          if (link && !vistos.has(link)) {
            vistos.add(link);
            todas.push({
              empresa:   job.employer_name || "N/A",
              rol:       job.job_title || "N/A",
              ubicacion: job.job_city
                ? `${job.job_city}, ${job.job_country}`
                : (busqueda.mercado === "ar" ? "Buenos Aires, Argentina" : "Remoto"),
              link:      link,
              fuente:    "JSearch",
              fecha:     new Date().toISOString().split("T")[0],
              descripcion: (job.job_description || "").substring(0, 500),
              textoCompleto: job.job_description || "",
              pais:      job.job_country || "",
              familia:   busqueda.familia,
              mercado:   busqueda.mercado,
              modalidad: detectarModalidad(job.job_is_remote, job.job_title),
            });
          }
        }
      }

      Utilities.sleep(1000);

    } catch (error) {
      fallidas++;
      Logger.log(`Error en búsqueda "${busqueda.keywords}": ${error.message}`);
    }
  }

  return { ofertas: todas, fallidas };
}

// ============================================================
// PASO 3: Evaluar fit con Gemini por dimensiones + feedback histórico
// ============================================================

function evaluarFitConGemini(ofertas, feedback) {
  const evaluadas = [];
  const lotes = chunkArray(ofertas, 4); // lotes mas chicos: el prompt ahora es mas largo

  const bloqueFeedback = construirBloqueFeedback(feedback);

  for (const lote of lotes) {
    const prompt = construirPromptFit(lote, PERFIL, bloqueFeedback);

    try {
      const respuesta = llamarGeminiAPI(prompt);
      const evaluaciones = JSON.parse(respuesta);

      for (let i = 0; i < lote.length; i++) {
        const ev = evaluaciones.find(e => e.index === i + 1);

        if (!ev) {
          evaluadas.push({ ...lote[i], fit: "Medio", razon: "", notas: "", fitScore: null });
          continue;
        }

        const fitScore = calcularFitPonderado(ev);
        evaluadas.push({
          ...lote[i],
          fit:      clasificarFit(fitScore),
          fitScore: fitScore,
          dimensiones: {
            stack:     Number(ev.stack_match)     || 0,
            industria: Number(ev.industria_match) || 0,
            seniority: Number(ev.seniority_match) || 0,
            modalidad: Number(ev.modalidad_match) || 0,
          },
          razon:    ev.razon || "",
          notas:    ev.notas || "",
          revisar:  ev.revisar || "",
        });
      }
    } catch (error) {
      Logger.log(`Error evaluando lote: ${error.message}`);
      lote.forEach(o => evaluadas.push({ ...o, fit: "Medio", razon: "Error en evaluación", notas: "", fitScore: null }));
    }

    Utilities.sleep(500);
  }

  return evaluadas;
}

// ============================================================
// Calcular fit final ponderado a partir de las 4 dimensiones
// ============================================================

function calcularFitPonderado(ev) {
  const stack     = Number(ev.stack_match)     || 0;
  const industria = Number(ev.industria_match) || 0;
  const seniority = Number(ev.seniority_match) || 0;
  const modalidad = Number(ev.modalidad_match)  || 0;

  return (
    stack     * PESOS_FIT.stack +
    industria * PESOS_FIT.industria +
    seniority * PESOS_FIT.seniority +
    modalidad * PESOS_FIT.modalidad
  );
}

function clasificarFit(score) {
  if (score >= 70) return "Alto";
  if (score >= 40) return "Medio";
  return "Bajo";
}

// ============================================================
// Armar bloque de feedback historico para el prompt
// ============================================================

function construirBloqueFeedback(feedback) {
  if (!feedback || feedback.length === 0) return "";

  const aplicadas  = feedback.filter(f => f.estado === "Aplicado" || f.estado === "Entrevista");
  const descartadas = feedback.filter(f => f.estado === "Descartado" || f.estado === "Rechazado");

  if (aplicadas.length === 0 && descartadas.length === 0) return "";

  let bloque = "\nFEEDBACK HISTORICO DEL USUARIO (usalo para calibrar los puntajes):\n";

  if (aplicadas.length > 0) {
    bloque += "Ofertas que el usuario consideró BUEN fit y aplicó:\n";
    bloque += aplicadas.map(f => `- ${f.empresa} | ${f.rol}`).join("\n") + "\n";
  }

  if (descartadas.length > 0) {
    bloque += "Ofertas que el usuario consideró MAL fit y descartó:\n";
    bloque += descartadas.map(f => `- ${f.empresa} | ${f.rol}`).join("\n") + "\n";
  }

  return bloque;
}

// ============================================================
// PASO 4: Guardar en Google Sheet
// ============================================================

// Columnas 17-23 (1-indexed) agregadas por el fit por seniority
const ENCABEZADOS_NUEVOS = ["Familia", "Variante CV", "Score", "Score Stack", "Score Industria", "Score Seniority", "Score Modalidad"];

function guardarEnSheet(ofertas) {
  if (ofertas.length === 0) return;

  const sheet = SpreadsheetApp.openById(CONFIG.SHEET_ID)
    .getSheetByName(CONFIG.NOMBRE_HOJA);

  // getRange tira error fuera de la grilla: la hoja tiene que tener al menos 23 columnas
  if (sheet.getMaxColumns() < 23) sheet.insertColumnsAfter(sheet.getMaxColumns(), 23 - sheet.getMaxColumns());

  // Columnas nuevas (17-23): se agregan los encabezados si la hoja todavía no los tiene
  if (!sheet.getRange(1, 17).getValue()) {
    sheet.getRange(1, 17, 1, ENCABEZADOS_NUEVOS.length).setValues([ENCABEZADOS_NUEVOS]);
  }

  let nextId = sheet.getLastRow();

  for (const o of ofertas) {
    nextId++;
    const familia = FAMILIAS[o.familia] || {};
    const dim = o.dimensiones || {};
    const valor = (v) => (v === undefined || v === null ? "" : v);
    sheet.appendRow([
      nextId - 1,
      o.fecha,
      o.empresa,
      o.rol,
      o.modalidad,
      o.ubicacion,
      o.link,
      o.fuente,
      o.fit,
      "Por aplicar",
      "", "",
      "No", "",
      o.revisar ? `${o.notas} | Revisar (en desarrollo): ${o.revisar}` : o.notas,
      new Date().toISOString().split("T")[0],
      valor(familia.nombre),
      valor(familia.cvVariante),
      valor(o.fitScore),
      valor(dim.stack),
      valor(dim.industria),
      valor(dim.seniority),
      valor(dim.modalidad),
    ]);
  }

  Logger.log(`${ofertas.length} ofertas guardadas.`);
}

// ============================================================
// PASO 5: Enviar resumen por Gmail
// ============================================================

function enviarEmailResumen(seleccion, descartes, extras) {
  const hoy = new Date();
  const fecha = [
    String(hoy.getDate()).padStart(2, "0"),
    String(hoy.getMonth() + 1).padStart(2, "0"),
    hoy.getFullYear(),
  ].join("/");

  GmailApp.sendEmail(
    CONFIG.EMAIL_DESTINO,
    `Job Search Agent - ${seleccion.length} ofertas - ${fecha}`,
    `${seleccion.length} ofertas para revisar hoy. Abrí en HTML para ver el detalle.`,
    { htmlBody: armarEmailHtml(seleccion, descartes, fecha, extras) }
  );

  Logger.log("Email enviado.");
}

// ============================================================
// HELPERS
// ============================================================

function enviarEmailError(mensaje) {
  GmailApp.sendEmail(
    CONFIG.EMAIL_DESTINO,
    "Job Search Agent - ERROR",
    `Error en la ejecución:\n\n${mensaje}\n\nRevisá los logs en script.google.com`
  );
}

function llamarGeminiAPI(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${CONFIG.GEMINI_API_KEY}`;

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.1, maxOutputTokens: 1500 },
  };

  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(url, options);
  const data = JSON.parse(response.getContentText());

  if (data.error) throw new Error(`Gemini error: ${data.error.message}`);

  let texto = data.candidates[0].content.parts[0].text.trim();
  texto = texto.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  return texto;
}

function chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) chunks.push(arr.slice(i, i + size));
  return chunks;
}

// ============================================================
// SETUP: Ejecutar UNA SOLA VEZ para activar el scheduler
// ============================================================

function setupTrigger() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("runJobSearchAgent")
    .timeBased()
    .everyDays(3)
    .atHour(CONFIG.HORA_EJECUCION)
    .create();
  Logger.log(`Trigger creado: corre cada 3 días a las ${CONFIG.HORA_EJECUCION}:00hs`);
}

// ============================================================
// TEST: Correr manualmente para probar
// ============================================================

function testAgent() {
  Logger.log("=== TEST MODE ===");
  runJobSearchAgent();
}
