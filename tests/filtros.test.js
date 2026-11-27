// Tests del filtro duro de elegibilidad (Filtros.js)
const { test } = require('node:test');
const assert = require('node:assert');
const { cargar } = require('./cargar.js');

const get = cargar('Familias.js', 'Filtros.js');
const evaluarElegibilidad = get('evaluarElegibilidad');
const contarDescartes = get('contarDescartes');

const ofertaBase = {
  empresa: 'Acme',
  rol: 'Cloud Operations Engineer',
  ubicacion: 'Buenos Aires',
  link: 'https://example.com/oferta',
  fuente: 'JSearch',
  fecha: '2026-11-27',
  descripcion: 'Operación de infraestructura cloud.',
  textoCompleto: 'Operación de infraestructura cloud.',
  modalidad: 'Híbrido',
  pais: 'AR',
  familia: 'cloud',
  mercado: 'ar',
};

const oferta = (cambios) => ({ ...ofertaBase, ...cambios });
const evaluar = (cambios) => ({ ...evaluarElegibilidad(oferta(cambios)) });

test('la oferta base es elegible', () => {
  assert.deepStrictEqual(evaluar({}), { ok: true, motivo: null });
});

test('títulos senior se descartan por seniority', () => {
  for (const rol of ['Senior DevOps Engineer', 'Sr. Network Engineer', 'Network Engineer III']) {
    assert.deepStrictEqual(evaluar({ rol }), { ok: false, motivo: 'seniority' }, rol);
  }
});

test('títulos semi-senior pasan', () => {
  for (const rol of ['Network Engineer Semi Senior', 'SSR Cloud Engineer', 'Analista SOC Semi-Senior']) {
    assert.deepStrictEqual(evaluar({ rol }), { ok: true, motivo: null }, rol);
  }
});

test('en data solo pasan títulos de nivel trainee/junior', () => {
  assert.deepStrictEqual(evaluar({ familia: 'data', rol: 'Data Analyst' }), { ok: false, motivo: 'seniority' });
  assert.deepStrictEqual(evaluar({ familia: 'data', rol: 'Data Analyst Trainee' }), { ok: true, motivo: null });
});

test('requisitos de elegibilidad se buscan en el texto completo, no solo en los primeros 500', () => {
  const textoCompleto = 'x'.repeat(600) + ' Active security clearance required';
  assert.deepStrictEqual(evaluar({ textoCompleto }), { ok: false, motivo: 'elegibilidad' });
});

test('remoto fuera de AR sin mención de LATAM se descarta por ubicación', () => {
  const remotoUS = { mercado: 'remoto', pais: 'US', ubicacion: 'Remote' };
  assert.deepStrictEqual(evaluar(remotoUS), { ok: false, motivo: 'ubicacion' });
  assert.deepStrictEqual(
    evaluar({ ...remotoUS, rol: 'Cloud Operations Engineer - Remote - LATAM' }),
    { ok: true, motivo: null },
  );
});

test('mercado ar pasa aunque pais venga vacío', () => {
  assert.deepStrictEqual(evaluar({ mercado: 'ar', pais: '' }), { ok: true, motivo: null });
});

test('boilerplate EEO y "us citizen developers" no disparan elegibilidad', () => {
  const eeo = 'We are an equal opportunity employer and consider applicants without regard to race, color, religion, national origin, citizenship status, or disability.';
  assert.deepStrictEqual(evaluar({ textoCompleto: eeo }), { ok: true, motivo: null });
  assert.deepStrictEqual(evaluar({ textoCompleto: 'help us citizen developers build apps' }), { ok: true, motivo: null });
});

test('frases de ciudadanía requerida se descartan por elegibilidad', () => {
  for (const textoCompleto of [
    'US citizenship required',
    'Must be a U.S. citizen',
    'Must be a United States citizen',
    'Citizenship is required for this role',
    'This role requires US citizenship',
    'U.S. citizens only',
    'US citizen required',
  ]) {
    assert.deepStrictEqual(evaluar({ textoCompleto }), { ok: false, motivo: 'elegibilidad' }, textoCompleto);
  }
});

test('"must be a citizen of the united states" se descarta por elegibilidad', () => {
  for (const textoCompleto of [
    'Candidates must be a citizen of the United States.',
    'MUST BE A CITIZEN OF THE UNITED STATES',
  ]) {
    assert.deepStrictEqual(evaluar({ textoCompleto }), { ok: false, motivo: 'elegibilidad' }, textoCompleto);
  }
});

test('anywhere/worldwide/americas solo cuentan en título o ubicación', () => {
  const remotoUS = { mercado: 'remoto', pais: 'US', ubicacion: 'Remote' };
  assert.deepStrictEqual(
    evaluar({ ...remotoUS, textoCompleto: 'You can work from anywhere in the US' }),
    { ok: false, motivo: 'ubicacion' },
  );
  assert.deepStrictEqual(evaluar({ ...remotoUS, ubicacion: 'Anywhere' }), { ok: true, motivo: null });
  assert.deepStrictEqual(
    evaluar({ ...remotoUS, textoCompleto: 'candidates in Latin America welcome' }),
    { ok: true, motivo: null },
  );
});

test('variantes "Semi Sr" pasan la excepción semi-senior', () => {
  for (const rol of ['Network Engineer Semi Sr', 'Semi-Sr Cloud Engineer', 'Analista SOC Semi Sr.']) {
    assert.deepStrictEqual(evaluar({ rol }), { ok: true, motivo: null }, rol);
  }
});

test('palabras que contienen términos senior no disparan seniority', () => {
  for (const rol of [
    'Headquarters IT Support',
    'Leading Telecom Operator NOC Engineer',
    'Staffing Cloud Engineer',
    'Internal Network Analyst',
  ]) {
    assert.deepStrictEqual(evaluar({ rol }), { ok: true, motivo: null }, rol);
  }
});

test('contarDescartes cuenta descartes por motivo', () => {
  const resultados = [
    { ok: true },
    { ok: false, motivo: 'seniority' },
    { ok: false, motivo: 'seniority' },
    { ok: false, motivo: 'ubicacion' },
  ];
  assert.deepStrictEqual({ ...contarDescartes(resultados) }, { seniority: 2, elegibilidad: 0, ubicacion: 1 });
});

test('títulos de líder/jefe/experto en español se descartan por seniority', () => {
  for (const rol of ['Líder DevOps & Cloud Infra (Remoto, Argentina)', 'Lider de Infraestructura', 'Jefe de Redes',
    'Jefa de Seguridad', 'Gerente de IT', 'Cloud Infrastructure Engineer — AWS/GCP/OCI, DevOps Expert', 'Experto en Ciberseguridad']) {
    assert.deepStrictEqual(evaluar({ rol }), { ok: false, motivo: 'seniority' }, rol);
  }
});

test('detectarModalidad: usa job_is_remote y, si no, el título; sin datos queda Presencial/Híbrido', () => {
  const detectar = get('detectarModalidad');
  assert.strictEqual(detectar(true, 'Cloud Engineer'), 'Remoto');
  assert.strictEqual(detectar(false, 'Líder DevOps (Remoto, Argentina)'), 'Remoto');
  assert.strictEqual(detectar(false, 'Cloud Engineer - Remote'), 'Remoto');
  assert.strictEqual(detectar(false, 'NOC Analyst - Híbrido CABA'), 'Híbrido');
  assert.strictEqual(detectar(false, 'SOC Analyst (Hybrid)'), 'Híbrido');
  assert.strictEqual(detectar(false, 'Network Engineer'), 'Presencial/Híbrido');
});
