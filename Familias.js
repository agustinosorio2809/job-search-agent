// ============================================================
// FAMILIAS DE ROL - niveles objetivo y variante de CV
// ============================================================

const FAMILIAS = {
  network: {
    nombre: "Network / Telecom / NOC",
    niveles: ["junior", "semi-senior"],
    cvVariante: "A — Network Telecom",
  },
  cloud: {
    nombre: "Cloud Infrastructure / Ops",
    niveles: ["junior", "semi-senior"],
    cvVariante: "B — Cloud Infrastructure",
  },
  soc: {
    nombre: "Ciberseguridad / SOC",
    niveles: ["junior", "semi-senior"],
    cvVariante: "A — Network Telecom",
  },
  data: {
    nombre: "Data / Analytics",
    niveles: ["trainee", "junior"],
    cvVariante: "Sin variante todavía",
  },
};

// ============================================================
// BÚSQUEDAS - una por familia y mercado (Argentina o remoto LATAM)
// ============================================================

const BUSQUEDAS_FAMILIA = [
  { familia: "network", mercado: "ar",     keywords: "Network Engineer NOC Telecom" },
  { familia: "network", mercado: "remoto", keywords: "Network Engineer Telecom NFV" },
  { familia: "cloud",   mercado: "ar",     keywords: "Cloud Infrastructure Engineer" },
  { familia: "cloud",   mercado: "remoto", keywords: "Cloud Operations Engineer" },
  { familia: "soc",     mercado: "ar",     keywords: "SOC Analyst Ciberseguridad" },
  { familia: "soc",     mercado: "remoto", keywords: "SOC Analyst" },
  { familia: "data",    mercado: "ar",     keywords: "Data Analyst Junior Trainee" },
  { familia: "data",    mercado: "remoto", keywords: "Junior Data Analyst" },
];

// Día del año en fecha local, contando desde 1 el 1 de enero
function diaDelAño(fecha) {
  const inicio = new Date(fecha.getFullYear(), 0, 1);
  const dia = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  // Math.round absorbe los cambios de horario de verano
  return Math.round((dia - inicio) / 86400000) + 1;
}

// Rotación circular: cada día arranca donde terminó el anterior,
// así en dos corridas se cubren todas las búsquedas sin pasar el límite de JSearch
function busquedasDelDia(fecha, cantidad = 6) {
  const total = BUSQUEDAS_FAMILIA.length;
  const inicio = (diaDelAño(fecha) * cantidad) % total;
  const resultado = [];
  for (let i = 0; i < cantidad; i++) {
    resultado.push(BUSQUEDAS_FAMILIA[(inicio + i) % total]);
  }
  return resultado;
}

// URL de JSearch (endpoint: Search) según el mercado de la búsqueda
function armarUrlJSearch(busqueda) {
  const query = busqueda.mercado === "ar"
    ? `${busqueda.keywords} in Buenos Aires, Argentina`
    : `${busqueda.keywords} remote LATAM`;
  const filtroMercado = busqueda.mercado === "ar" ? "&country=ar" : "&work_from_home=true";
  return `https://jsearch.p.rapidapi.com/search?query=${encodeURIComponent(query)}&page=1&num_pages=1&date_posted=3days${filtroMercado}`;
}
