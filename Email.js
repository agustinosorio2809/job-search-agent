// ============================================================
// MAIL DIARIO - HTML agrupado por familia con CV sugerido
// ============================================================

// Los datos de las ofertas vienen de una API externa: se escapan antes de interpolarlos
function escaparHtml(texto) {
  return String(texto == null ? "" : texto)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function armarTablaFamilia(nombre, cvVariante, ofertas) {
  let html = `<h3 style="color:#2c3e50;margin-top:20px;">${escaparHtml(nombre)}</h3>
    <p style="color:#555;font-size:13px;margin:4px 0 8px;">CV sugerido: ${escaparHtml(cvVariante)}</p>
    <table style="width:100%;border-collapse:collapse;">
      <tr style="background:#3498db;color:white;">
        <th style="padding:8px;text-align:left;">Empresa</th>
        <th style="padding:8px;text-align:left;">Rol</th>
        <th style="padding:8px;text-align:left;">Modalidad</th>
        <th style="padding:8px;text-align:left;">Score</th>
        <th style="padding:8px;text-align:left;">Link</th>
      </tr>`;
  ofertas.forEach((o, i) => {
    const bg = i % 2 === 0 ? "#f9f9f9" : "#fff";
    const score = typeof o.fitScore === "number" ? Math.round(o.fitScore) : "N/D";
    html += `
      <tr style="background:${bg};">
        <td style="padding:8px;border:1px solid #ddd;">${escaparHtml(o.empresa)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escaparHtml(o.rol)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${escaparHtml(o.modalidad)}</td>
        <td style="padding:8px;border:1px solid #ddd;">${score}</td>
        <td style="padding:8px;border:1px solid #ddd;"><a href="${escaparHtml(o.link)}">Ver oferta</a></td>
      </tr>
      <tr style="background:${bg};">
        <td colspan="5" style="padding:8px;border:1px solid #ddd;color:#555;font-size:13px;">
          <strong>Por qué aplica:</strong> ${escaparHtml(o.razon)}<br>
          <strong>Tip:</strong> ${escaparHtml(o.notas)}${o.revisar
            ? `<br><strong>Revisar (en desarrollo):</strong> ${escaparHtml(o.revisar)}` : ""}
        </td>
      </tr>`;
  });
  html += `</table>`;
  return html;
}

function armarEmailHtml(seleccion, descartes, fechaTexto, extras = {}) {
  let html = `
  <div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;">
    <h2 style="color:#2c3e50;border-bottom:2px solid #3498db;padding-bottom:10px;">
      Job Search Agent - ${escaparHtml(fechaTexto)}
    </h2>
    <p style="color:#555;"><strong>${seleccion.length} ofertas para revisar hoy</strong></p>`;

  if (seleccion.length === 0) {
    html += `<p style="color:#999;">No hubo ofertas que pasen el filtro hoy.</p>`;
  }

  Object.keys(FAMILIAS).forEach((clave) => {
    const ofertas = seleccion.filter((o) => o.familia === clave);
    if (ofertas.length > 0) {
      html += armarTablaFamilia(FAMILIAS[clave].nombre, FAMILIAS[clave].cvVariante, ofertas);
    }
  });

  // Red de seguridad: una oferta con familia desconocida no se pierde del mail
  const sinFamilia = seleccion.filter((o) => !FAMILIAS[o.familia]);
  if (sinFamilia.length > 0) {
    html += armarTablaFamilia("Otras", "Sin variante todavía", sinFamilia);
  }

  const seniority = descartes.seniority || 0;
  const elegibilidad = descartes.elegibilidad || 0;
  const ubicacion = descartes.ubicacion || 0;
  const totalDescartes = seniority + elegibilidad + ubicacion;

  // Problemas de la corrida: cada línea aparece solo cuando hubo alguno
  const sinEvaluar = extras.sinEvaluar || 0;
  const busquedasFallidas = extras.busquedasFallidas || 0;
  let lineasProblemas = "";
  if (sinEvaluar > 0) lineasProblemas += `Sin evaluar (error Gemini): ${sinEvaluar}<br>`;
  if (busquedasFallidas > 0) lineasProblemas += `Búsquedas fallidas: ${busquedasFallidas}<br>`;

  html += `
    <br>
    <p style="color:#aaa;font-size:12px;border-top:1px solid #eee;padding-top:10px;">
      Descartadas por filtro: ${totalDescartes} (seniority: ${seniority}, elegibilidad: ${elegibilidad}, ubicación: ${ubicacion})<br>
      ${lineasProblemas}Ejecutado automáticamente todos los días.
    </p>
  </div>`;

  return html;
}
