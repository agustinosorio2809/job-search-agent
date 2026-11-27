// ============================================================
// Prompt de fit (seniority por familia) y selección para el mail
// ============================================================

function construirPromptFit(lote, perfil, bloqueFeedback) {
  const texto = lote.map((o, i) => {
    const familia = FAMILIAS[o.familia];
    const lineaFamilia = familia
      ? `\nFamilia: ${familia.nombre} (niveles aceptados: ${familia.niveles.join(", ")})`
      : "";
    return `[${i+1}] ${o.empresa} | ${o.rol} | ${o.modalidad} | ${o.ubicacion}\n${o.descripcion}${lineaFamilia}`;
  }).join("\n\n");

  return `Evaluá el fit laboral entre este perfil y estas ofertas de trabajo.
Para cada oferta, asigná un puntaje de 0 a 100 en CADA una de estas 4 dimensiones:

- stack_match: que tan bien coinciden las tecnologias/skills concretas de la oferta con el stack del perfil
- industria_match: que tan alineado esta el sector/dominio de la empresa con la experiencia del perfil (telecom, cloud infra, cybersecurity)
- seniority_match: puntuá contra los niveles aceptados de la familia de cada oferta, no contra un nivel general.
- modalidad_match: si la modalidad/ubicacion de la oferta coincide con la preferencia del perfil

notas: solo sugerí destacar experiencia que figure en el PERFIL. No sugieras herramientas ni experiencia que el perfil no tenga.
revisar: las skills que pide la oferta y que el perfil tiene solo en "En desarrollo" (no en producción), separadas por coma. Pueden sumar al stack_match, pero se listan para que la persona revise si llega. Vacío si no hay ninguna.

PERFIL:
${perfil}
${bloqueFeedback}
OFERTAS:
${texto}

Respondé ÚNICAMENTE con un JSON array sin markdown ni backticks:
[{"index":1,"stack_match":0,"industria_match":0,"seniority_match":0,"modalidad_match":0,"razon":"una linea","notas":"tip concreto para aplicar","revisar":""},...]

No calcules un fit global, solo los 4 puntajes por dimension.`;
}

function seleccionarParaMail(ofertas, max = 10, umbral = 65) {
  return ofertas
    .filter((o) => typeof o.fitScore === "number" && o.fitScore >= umbral)
    .sort((a, b) => b.fitScore - a.fitScore)
    .slice(0, max);
}
