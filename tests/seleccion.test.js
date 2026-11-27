// Tests del prompt de fit y la selección para el mail (Seleccion.js)
const { test } = require('node:test');
const assert = require('node:assert');
const { cargar } = require('./cargar.js');

const get = cargar('Familias.js', 'Seleccion.js');
const construirPromptFit = get('construirPromptFit');
const seleccionarParaMail = get('seleccionarParaMail');

const oferta = (extra) => ({
  empresa: 'Acme', rol: 'SOC Analyst', modalidad: 'Remoto', ubicacion: 'Buenos Aires',
  descripcion: 'Monitoreo de alertas SIEM', familia: 'soc', ...extra,
});

test('el prompt lista la familia de cada oferta con sus niveles y las dos reglas', () => {
  const prompt = construirPromptFit([oferta()], 'PERFIL DE PRUEBA', '');
  assert.ok(prompt.includes('[1] Acme | SOC Analyst | Remoto | Buenos Aires\nMonitoreo de alertas SIEM'), prompt);
  assert.ok(prompt.includes('Familia: Ciberseguridad / SOC (niveles aceptados: junior, semi-senior)'), prompt);
  assert.ok(prompt.includes('seniority_match: puntuá contra los niveles aceptados de la familia de cada oferta, no contra un nivel general.'), prompt);
  assert.ok(prompt.includes('notas: solo sugerí destacar experiencia que figure en el PERFIL. No sugieras herramientas ni experiencia que el perfil no tenga.'), prompt);
  assert.ok(prompt.includes('PERFIL DE PRUEBA'), prompt);
  assert.ok(prompt.includes('"index":1,"stack_match":0,"industria_match":0,"seniority_match":0,"modalidad_match":0,"razon"'), prompt);
});

test('seleccionarParaMail filtra por umbral, descarta null y ordena descendente', () => {
  const ofertas = [90, 64, 65, null, 80].map((fitScore) => oferta({ fitScore }));
  const puntajes = seleccionarParaMail(ofertas).map((o) => o.fitScore);
  assert.deepStrictEqual([...puntajes], [90, 80, 65]);
});

test('seleccionarParaMail corta en 10 por defecto', () => {
  const ofertas = Array.from({ length: 12 }, () => oferta({ fitScore: 70 }));
  assert.strictEqual(seleccionarParaMail(ofertas).length, 10);
});

test('el prompt pide listar en "revisar" las skills que el perfil solo tiene en desarrollo', () => {
  const prompt = get('construirPromptFit')([], 'PERFIL', '');
  assert.match(prompt, /"revisar"/);
  assert.match(prompt, /En desarrollo/);
});
