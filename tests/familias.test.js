// Tests de familias de rol y rotación de búsquedas (Familias.js)
const { test } = require('node:test');
const assert = require('node:assert');
const { cargar } = require('./cargar.js');

const get = cargar('Familias.js');
const FAMILIAS = get('FAMILIAS');
const BUSQUEDAS_FAMILIA = get('BUSQUEDAS_FAMILIA');
const busquedasDelDia = get('busquedasDelDia');
const armarUrlJSearch = get('armarUrlJSearch');

const clave = (b) => `${b.familia}/${b.mercado}`;

test('FAMILIAS tiene exactamente network, cloud, soc y data', () => {
  assert.deepStrictEqual(Object.keys(FAMILIAS), ['network', 'cloud', 'soc', 'data']);
  assert.deepStrictEqual([...FAMILIAS.data.niveles], ['trainee', 'junior']);
  assert.strictEqual(FAMILIAS.soc.cvVariante, 'A — Network Telecom');
});

test('BUSQUEDAS_FAMILIA tiene 8 búsquedas: cada familia una vez en ar y una en remoto', () => {
  assert.strictEqual(BUSQUEDAS_FAMILIA.length, 8);
  for (const familia of Object.keys(FAMILIAS)) {
    for (const mercado of ['ar', 'remoto']) {
      const n = BUSQUEDAS_FAMILIA.filter((b) => b.familia === familia && b.mercado === mercado).length;
      assert.strictEqual(n, 1, `${familia}/${mercado} debería aparecer una vez`);
    }
  }
});

test('busquedasDelDia del 1 de enero devuelve 6 y arranca en data/ar (índice 6)', () => {
  const hoy = busquedasDelDia(new Date(2026, 0, 1));
  assert.strictEqual(hoy.length, 6);
  assert.strictEqual(clave(hoy[0]), 'data/ar');
  assert.strictEqual(hoy[0], BUSQUEDAS_FAMILIA[6]);
});

test('dos días seguidos cubren las 8 búsquedas', () => {
  const vistas = new Set([
    ...busquedasDelDia(new Date(2026, 0, 1)),
    ...busquedasDelDia(new Date(2026, 0, 2)),
  ].map(clave));
  assert.strictEqual(vistas.size, 8);
});

test('armarUrlJSearch arma la URL según el mercado', () => {
  const buscar = (familia, mercado) =>
    BUSQUEDAS_FAMILIA.find((b) => b.familia === familia && b.mercado === mercado);

  const urlAr = armarUrlJSearch(buscar('network', 'ar'));
  assert.ok(urlAr.includes('country=ar'), urlAr);
  assert.ok(urlAr.includes('date_posted=3days'), urlAr);

  const urlRemoto = armarUrlJSearch(buscar('soc', 'remoto'));
  assert.ok(urlRemoto.includes('work_from_home=true'), urlRemoto);
  assert.ok(urlRemoto.includes('remote%20LATAM'), urlRemoto);
});
