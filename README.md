# Job Search Agent

Agente diario de búsqueda laboral en **Google Apps Script**: busca ofertas con la
API de JSearch, descarta las que no son postulables, puntúa el fit con **Gemini** y
manda un mail con las mejores. Todo queda registrado en un Google Sheet, y la
columna Estado funciona como feedback para las corridas siguientes.

## Cómo funciona

1. **Búsquedas por familia de rol** (Network/Telecom, Cloud Ops, SOC, Data), con
   rotación diaria para no pasarse del plan gratis de JSearch. Cada familia se busca
   en Argentina y en remoto LATAM (`Familias.js`).
2. **Filtro duro antes de la IA** (`Filtros.js`): descarta títulos senior/lead/líder,
   requisitos de ciudadanía o clearance de EE.UU., y remotos que no acepten LATAM.
3. **Puntaje por dimensiones** con Gemini (`Seleccion.js`): stack, industria,
   seniority y modalidad, ponderados 40/30/20/10. Las skills que el perfil tiene solo
   "en desarrollo" se marcan aparte para revisión humana.
4. **Mail HTML** (`Email.js`): hasta 10 ofertas con puntaje ≥ 65, agrupadas por
   familia, con el CV sugerido y el conteo de descartes por motivo.

## Configuración

Las claves **no están en el código**: se leen de las propiedades del script
(*Configuración del proyecto > Propiedades del script*):

| Propiedad | Qué es |
|---|---|
| `GEMINI_API_KEY` | API key de Google AI Studio |
| `RAPIDAPI_KEY` | API key de JSearch en RapidAPI |
| `SHEET_ID` | ID del Google Sheet de seguimiento |
| `EMAIL_DESTINO` | Mail que recibe el resumen |

Deploy con [clasp](https://github.com/google/clasp): `clasp push`. Después,
ejecutar `setupTrigger` una vez para programar la corrida diaria.

## Tests

```bash
node --test "tests/*.test.js"
```

Corren en Node 24 con `node:test`; los archivos de Apps Script se cargan en un
contexto `vm` con los servicios de Google simulados. Corren también en CI con GitHub Actions.
