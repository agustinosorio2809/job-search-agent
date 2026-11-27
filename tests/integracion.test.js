// Test de integración de runJobSearchAgent (Código.js) con stubs de los servicios de Google
const { test } = require('node:test');
const assert = require('node:assert');
const { cargar } = require('./cargar.js');

const BUSQUEDA_NETWORK_AR = { familia: 'network', mercado: 'ar', keywords: 'Network Engineer NOC Telecom' };

const JOBS_FALSOS = [
  {
    employer_name: 'Telco AR', job_title: 'Network Engineer', job_city: 'Buenos Aires', job_country: 'AR',
    job_apply_link: 'https://example.com/valida', job_is_remote: false,
    job_description: 'Operación de red NOC con NFV y monitoreo 24x7.',
  },
  {
    employer_name: 'Nube SA', job_title: 'Senior Cloud Engineer', job_city: 'Buenos Aires', job_country: 'AR',
    job_apply_link: 'https://example.com/senior', job_is_remote: false,
    job_description: 'Cloud infra con AWS.',
  },
  {
    employer_name: 'Gov Corp', job_title: 'Network Engineer', job_city: 'Austin', job_country: 'US',
    job_apply_link: 'https://example.com/us', job_is_remote: true,
    job_description: 'Remote role. US citizenship required.',
  },
];

function respuesta(obj, codigo = 200) {
  return { getContentText: () => JSON.stringify(obj), getResponseCode: () => codigo };
}

// Gemini que responde texto que no es JSON: el lote entero queda sin evaluar
function geminiInvalido(llamadasGemini) {
  return () => {
    llamadasGemini.push('invalido');
    return respuesta({ candidates: [{ content: { parts: [{ text: 'esto no es JSON' }] } }] });
  };
}

// Gemini falso: puntúa 80 en todas las dimensiones a cada oferta del prompt
function geminiFalso(llamadasGemini) {
  return (options) => {
    const prompt = JSON.parse(options.payload).contents[0].parts[0].text;
    const indices = [...prompt.matchAll(/^\[(\d+)\] /gm)].map((m) => Number(m[1]));
    llamadasGemini.push(indices.length);
    const evaluaciones = indices.map((index) => ({
      index, stack_match: 80, industria_match: 80, seniority_match: 80, modalidad_match: 80,
      razon: 'Experiencia NOC', notas: 'Destacar NFV',
    }));
    return respuesta({ candidates: [{ content: { parts: [{ text: JSON.stringify(evaluaciones) }] } }] });
  };
}

function preparar(jobs, opciones = {}) {
  const { gemini = geminiFalso, columnas = 23, busquedas = [BUSQUEDA_NETWORK_AR], jsearch } = opciones;
  const get = cargar('Familias.js', 'Filtros.js', 'Seleccion.js', 'Email.js', 'Código.js');
  const g = get('globalThis');
  const registro = { llamadasGemini: [], filas: [], encabezados: [], mails: [], errores: [], eventos: [] };

  g.busquedasDelDia = () => busquedas;
  g.Logger = { log: () => {} };
  g.Utilities = { sleep: () => {} };
  g.PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => `test-${k}` }) };
  g.UrlFetchApp = {
    fetch: (url, options) => {
      if (url.includes('generativelanguage')) return gemini(registro.llamadasGemini)(options);
      if (jsearch) return jsearch(url);
      if (url.includes('jsearch') && url.includes('Network%20Engineer%20NOC')) return respuesta({ data: jobs });
      return respuesta({ data: [] });
    },
  };
  const celdas = {};
  let maxColumnas = columnas;
  const hoja = {
    getDataRange: () => ({ getValues: () => [['ID', 'Fecha']] }),
    getLastRow: () => 1 + registro.filas.length,
    appendRow: (fila) => registro.filas.push(fila),
    getMaxColumns: () => maxColumnas,
    insertColumnsAfter: (despuesDe, cantidad) => {
      registro.eventos.push(`insertColumnsAfter(${despuesDe},${cantidad})`);
      maxColumnas += cantidad;
    },
    // Como Apps Script: pedir un rango fuera de la grilla tira error
    getRange: (fila, columna, filas = 1, cols = 1) => {
      if (columna + cols - 1 > maxColumnas) throw new Error('Range out of bounds');
      return {
      getValue: () => celdas[`${fila},${columna}`] || '',
      setValues: (valores) => {
        registro.eventos.push('setValues');
        registro.encabezados.push(...valores.map((v) => [...v]));
        valores[0].forEach((v, i) => { celdas[`${fila},${columna + i}`] = v; });
      },
      };
    },
  };
  g.SpreadsheetApp = { openById: () => ({ getSheetByName: () => hoja }) };
  g.GmailApp = {
    sendEmail: (destino, asunto, cuerpo, opciones) => {
      if (asunto.includes('ERROR')) registro.errores.push(cuerpo);
      else registro.mails.push({ asunto, html: opciones && opciones.htmlBody });
    },
  };
  return { get, registro };
}

test('flujo completo: filtra, puntúa solo las elegibles, guarda y manda el mail por familia', () => {
  const { get, registro } = preparar(JOBS_FALSOS);
  get('runJobSearchAgent')();

  assert.deepStrictEqual(registro.errores, []);
  assert.deepStrictEqual(registro.llamadasGemini, [1], 'Gemini recibe solo la oferta válida');

  assert.strictEqual(registro.filas.length, 1);
  const fila = registro.filas[0];
  assert.strictEqual(fila.length, 23);
  assert.strictEqual(fila[6], 'https://example.com/valida');
  assert.strictEqual(fila[7], 'JSearch');
  assert.deepStrictEqual([...fila.slice(16)], [
    'Network / Telecom / NOC', 'A — Network Telecom', 80, 80, 80, 80, 80,
  ]);
  assert.deepStrictEqual(registro.encabezados, [[
    'Familia', 'Variante CV', 'Score', 'Score Stack', 'Score Industria', 'Score Seniority', 'Score Modalidad',
  ]]);

  assert.strictEqual(registro.mails.length, 1);
  const { asunto, html } = registro.mails[0];
  assert.match(asunto, /^Job Search Agent - 1 ofertas - \d{2}\/\d{2}\/\d{4}$/);
  assert.ok(html.includes('Network / Telecom / NOC'), html);
  assert.ok(html.includes('Descartadas por filtro: 2 (seniority: 1, elegibilidad: 1, ubicación: 0)'), html);
  assert.ok(!html.includes('Sin evaluar'), html);
  assert.ok(!html.includes('Búsquedas fallidas'), html);
  assert.deepStrictEqual(registro.eventos, ['setValues'], 'con 23 columnas no se insertan columnas');
});

test('sin ofertas válidas: manda el mail vacío y no un mail de error', () => {
  const { get, registro } = preparar(JOBS_FALSOS.slice(1));
  get('runJobSearchAgent')();

  assert.deepStrictEqual(registro.errores, []);
  assert.deepStrictEqual(registro.llamadasGemini, []);
  assert.strictEqual(registro.filas.length, 0);
  assert.strictEqual(registro.mails.length, 1);
  assert.match(registro.mails[0].asunto, /^Job Search Agent - 0 ofertas - /);
  assert.ok(registro.mails[0].html.includes('No hubo ofertas que pasen el filtro hoy.'));
});

test('error de Gemini: la oferta no se guarda (se reintenta) y el mail la cuenta como sin evaluar', () => {
  const { get, registro } = preparar(JOBS_FALSOS, { gemini: geminiInvalido });
  get('runJobSearchAgent')();

  assert.deepStrictEqual(registro.errores, []);
  assert.deepStrictEqual(registro.llamadasGemini, ['invalido']);
  assert.strictEqual(registro.filas.length, 0, 'la oferta sin evaluar no se escribe en el sheet');
  assert.strictEqual(registro.mails.length, 1);
  assert.ok(registro.mails[0].html.includes('Sin evaluar (error Gemini): 1'), registro.mails[0].html);
});

test('hoja con 16 columnas: se agregan columnas hasta 23 antes de escribir los encabezados', () => {
  const { get, registro } = preparar(JOBS_FALSOS, { columnas: 16 });
  get('runJobSearchAgent')();

  assert.deepStrictEqual(registro.errores, []);
  assert.deepStrictEqual(registro.eventos, ['insertColumnsAfter(16,7)', 'setValues']);
  assert.strictEqual(registro.filas.length, 1);
});

test('búsquedas fallidas (HTTP, excepción o sin data) se cuentan y no cortan la corrida', () => {
  const busquedas = [
    BUSQUEDA_NETWORK_AR,
    { familia: 'cloud', mercado: 'ar', keywords: 'Falla HTTP' },
    { familia: 'cloud', mercado: 'ar', keywords: 'Falla Excepcion' },
    { familia: 'cloud', mercado: 'ar', keywords: 'Falla SinData' },
  ];
  const jsearch = (url) => {
    if (url.includes('Falla%20HTTP')) return respuesta({ message: 'Too many requests' }, 429);
    if (url.includes('Falla%20Excepcion')) throw new Error('timeout');
    if (url.includes('Falla%20SinData')) return respuesta({ message: 'You are not subscribed' });
    return respuesta({ data: JOBS_FALSOS });
  };
  const { get, registro } = preparar(JOBS_FALSOS, { busquedas, jsearch });
  get('runJobSearchAgent')();

  assert.deepStrictEqual(registro.errores, []);
  assert.strictEqual(registro.filas.length, 1, 'la búsqueda que anduvo se procesa igual');
  assert.strictEqual(registro.mails.length, 1);
  assert.ok(registro.mails[0].html.includes('Búsquedas fallidas: 3'), registro.mails[0].html);
});
