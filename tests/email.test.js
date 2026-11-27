// Tests del HTML del mail diario agrupado por familia (Email.js)
const { test } = require('node:test');
const assert = require('node:assert');
const { cargar } = require('./cargar.js');

const get = cargar('Familias.js', 'Email.js');
const armarEmailHtml = get('armarEmailHtml');

const oferta = (extra) => ({
  empresa: 'Acme', rol: 'Network Engineer', modalidad: 'Remoto', link: 'https://example.com/1',
  razon: 'Experiencia en NFV', notas: 'Destacar NOC', fitScore: 82.6, familia: 'network', ...extra,
});

const sinDescartes = { seniority: 0, elegibilidad: 0, ubicacion: 0 };

test('agrupa por familia en el orden de FAMILIAS con CV sugerido', () => {
  const html = armarEmailHtml(
    [oferta({ familia: 'cloud', empresa: 'Nube SA' }), oferta()],
    sinDescartes,
    '27/11/2026',
  );
  assert.ok(html.includes('Job Search Agent - 27/11/2026'), html);
  assert.ok(html.includes('2 ofertas para revisar hoy'), html);
  const network = html.indexOf('Network / Telecom / NOC</h3>');
  const cloud = html.indexOf('Cloud Infrastructure / Ops</h3>');
  assert.ok(network > -1 && cloud > -1, html);
  assert.ok(network < cloud, 'network va antes que cloud');
  assert.ok(html.includes('CV sugerido: B — Cloud Infrastructure'), html);
  assert.ok(html.includes('CV sugerido: A — Network Telecom'), html);
  assert.ok(!html.includes('Ciberseguridad / SOC'), 'sin sección para familias vacías');
  assert.ok(html.includes('>83<'), 'puntaje redondeado');
  assert.ok(html.includes('<a href="https://example.com/1">Ver oferta</a>'), html);
  assert.ok(html.includes('<strong>Por qué aplica:</strong> Experiencia en NFV'), html);
  assert.ok(html.includes('<strong>Tip:</strong> Destacar NOC'), html);
  assert.ok(html.includes('Ejecutado automáticamente todos los días.'), html);
});

test('sin ofertas muestra el aviso y el conteo de descartes', () => {
  const html = armarEmailHtml([], { seniority: 3, elegibilidad: 1, ubicacion: 2 }, '27/11/2026');
  assert.ok(html.includes('No hubo ofertas que pasen el filtro hoy.'), html);
  assert.ok(html.includes('Descartadas por filtro: 6 (seniority: 3, elegibilidad: 1, ubicación: 2)'), html);
  assert.ok(!html.includes('<h3'), html);
});

test('escapa HTML en los campos de la oferta', () => {
  const html = armarEmailHtml(
    [oferta({ empresa: '<script>x</script>', rol: 'A & B', razon: '"q"', notas: "it's", link: 'https://e.com/?a=1&b="2"' })],
    sinDescartes,
    'hoy',
  );
  assert.ok(!html.includes('<script>'), html);
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt;'), html);
  assert.ok(html.includes('A &amp; B'), html);
  assert.ok(html.includes('&quot;q&quot;'), html);
  assert.ok(html.includes('it&#39;s'), html);
  assert.ok(html.includes('href="https://e.com/?a=1&amp;b=&quot;2&quot;"'), html);
});

test('pie del mail: sin evaluar y búsquedas fallidas solo cuando son > 0', () => {
  const sinExtras = armarEmailHtml([], sinDescartes, 'hoy');
  assert.ok(!sinExtras.includes('Sin evaluar'), sinExtras);
  assert.ok(!sinExtras.includes('Búsquedas fallidas'), sinExtras);

  const enCero = armarEmailHtml([], sinDescartes, 'hoy', { sinEvaluar: 0, busquedasFallidas: 0 });
  assert.ok(!enCero.includes('Sin evaluar'), enCero);
  assert.ok(!enCero.includes('Búsquedas fallidas'), enCero);

  const conExtras = armarEmailHtml([], sinDescartes, 'hoy', { sinEvaluar: 3, busquedasFallidas: 2 });
  assert.ok(conExtras.includes('Sin evaluar (error Gemini): 3'), conExtras);
  assert.ok(conExtras.includes('Búsquedas fallidas: 2'), conExtras);
});

test('muestra "Revisar" solo si la oferta tiene skills en desarrollo para chequear', () => {
  const base = { empresa: 'Acme', rol: 'Cloud Engineer', modalidad: 'Remoto', link: 'https://x', fitScore: 80,
    razon: 'r', notas: 'n', familia: 'cloud' };
  const descartes = { seniority: 0, elegibilidad: 0, ubicacion: 0 };
  const con = get('armarEmailHtml')([{ ...base, revisar: 'Terraform, Kubernetes' }], descartes, '27/11/2026');
  assert.match(con, /Revisar \(en desarrollo\):<\/strong> Terraform, Kubernetes/);
  const sin = get('armarEmailHtml')([{ ...base, revisar: '' }], descartes, '27/11/2026');
  assert.doesNotMatch(sin, /Revisar \(en desarrollo\)/);
});
