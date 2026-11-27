// Filtro duro de elegibilidad: descarta ofertas a las que no se puede aplicar
// antes de mandarlas a puntuar con Gemini.

const REGEX_SEMI_SENIOR = /\b(semi[\s-]?(senior|sr)|ssr)\b/i;
const REGEX_SENIOR = /\b(senior|sr|lead|principal|staff|manager|director|architect|head|iii|expert|experto|experta|l[ií]der|jefe|jefa|gerente)(?![\wáéíóú])/i;
const REGEX_NIVEL_INICIAL = /\b(trainee|intern|internship|pasante|pasant[ií]a|junior|jr)\b/i;

// Ciudadanía: solo frases que la exigen (no el boilerplate EEO "citizenship status").
const PATRON_US = String.raw`(us|u\.s\.?|united states)`;
const REGEX_INELEGIBLE = new RegExp([
  String.raw`\bcitizenship (is )?required\b`,
  String.raw`\bmust be an? ${PATRON_US} citizen`,
  String.raw`\bmust be a citizen of the united states\b`,
  String.raw`\brequires? ${PATRON_US} citizenship\b`,
  String.raw`\b${PATRON_US} citizens only\b`,
  String.raw`\b${PATRON_US} citizen(ship)? (is )?required\b`,
  String.raw`\bclearance\b`,
  String.raw`\bgreen card\b`,
  String.raw`\bmust reside in the (us|united states)\b`,
  String.raw`\bauthorized to work in the united states\b`,
  String.raw`\bw-?2\b`,
].join('|'), 'i');

const REGEX_REGION_LATAM = /\b(latam|latin america|south america|argentina)\b/i;
// Solo cuentan en título o ubicación: en la descripción suelen ser "anywhere in the US".
const REGEX_REMOTO_GLOBAL = /\b(anywhere|worldwide|americas)\b/i;

// Modalidad: JSearch solo informa si es remoto. Si no, se mira el título
// (no todos la dicen; sin dato queda "Presencial/Híbrido").
const REGEX_TITULO_REMOTO = /\b(remot[oa]|remote|home ?office|teletrabajo)\b/i;
const REGEX_TITULO_HIBRIDO = /\b(h[ií]brid[oa]|hybrid)(?![\wáéíóú])/i;

function detectarModalidad(esRemoto, titulo) {
  if (esRemoto || REGEX_TITULO_REMOTO.test(titulo || '')) return 'Remoto';
  if (REGEX_TITULO_HIBRIDO.test(titulo || '')) return 'Híbrido';
  return 'Presencial/Híbrido';
}

function pasaSeniority(oferta) {
  const titulo = oferta.rol || '';
  const esSenior = !REGEX_SEMI_SENIOR.test(titulo) && REGEX_SENIOR.test(titulo);
  if (esSenior) return false;
  // En data solo se buscan niveles de entrada (FAMILIAS.data.niveles)
  if (oferta.familia === 'data') return REGEX_NIVEL_INICIAL.test(titulo);
  return true;
}

function pasaUbicacion(oferta) {
  if (oferta.mercado === 'ar' || oferta.pais === 'AR') return true;
  const encabezado = [oferta.rol, oferta.ubicacion].join(' ');
  if (REGEX_REMOTO_GLOBAL.test(encabezado)) return true;
  return REGEX_REGION_LATAM.test([encabezado, oferta.textoCompleto].join(' '));
}

function evaluarElegibilidad(oferta) {
  if (!pasaSeniority(oferta)) return { ok: false, motivo: 'seniority' };
  if (REGEX_INELEGIBLE.test(oferta.textoCompleto || '')) return { ok: false, motivo: 'elegibilidad' };
  if (!pasaUbicacion(oferta)) return { ok: false, motivo: 'ubicacion' };
  return { ok: true, motivo: null };
}

function contarDescartes(resultados) {
  const conteo = { seniority: 0, elegibilidad: 0, ubicacion: 0 };
  for (const r of resultados) {
    if (!r.ok && r.motivo in conteo) conteo[r.motivo]++;
  }
  return conteo;
}
