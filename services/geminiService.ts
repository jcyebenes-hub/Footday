
import { GoogleGenAI, Type } from "@google/genai";
import { Match, Language } from "../types";

const getAi = () => {
  if (!process.env.API_KEY) throw new Error("Gemini no está conectado en el cliente; el motor Kairo funciona sin IA generativa.");
  return new GoogleGenAI({ apiKey: process.env.API_KEY });
};

const getLanguageName = (lang: Language): string => {
  const names: Record<Language, string> = {
    es: 'español', en: 'english', ar: 'arabic', fr: 'french', 
    it: 'italian', de: 'german', pt: 'portuguese', zh: 'mandarin chinese'
  };
  return names[lang];
};

export const generateBetSlipImage = async (data: {
  importe: string;
  linea: string; 
  cuota: string;
  equipoLocal: string;
  equipoVisitante: string;
  liga: string;
  fecha: string;
  hora: string;
  ganancias: string;
  cierre: string;
  ticketNumber: string;
  mercado: string;
  bookie?: 'KIROLBET' | 'BET365';
  isCombined?: boolean;
}) => {
  const ai = getAi();
  const isB365 = data.bookie === 'BET365';
  const typeLabel = data.isCombined ? "APUESTA COMBINADA / MULTI-BET" : "APUESTA SENCILLA";
  
  const prompt = `Genera una imagen ULTRA REALISTA de un boleto de apuestas de ${data.bookie || 'Kirolbet'}.
  TIPO: ${typeLabel}.
  ESTILO: App móvil real, fidelidad absoluta, modo ${isB365 ? 'oscuro' : 'claro'}.
  
  DATOS A INCLUIR:
  ${data.isCombined ? `LISTA DE PARTIDOS Y PRONÓSTICOS: ${data.linea}` : `PARTIDO: ${data.equipoLocal} vs ${data.equipoVisitante}, Pick: ${data.linea} (${data.mercado})`}
  
  DETALLES FINALES:
  Importe Apostado: ${data.importe}€
  Cuota Total: ${data.cuota}
  Ganancias Potenciales: ${data.ganancias}€
  Estado: Pendiente / Activa.
  
  Asegúrate de que los logos de la casa de apuestas y los colores corporativos sean perfectos.`;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: "9:16" } }
    });
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (e) {
    console.error("Error generating bet slip image:", e);
  }
  return "";
};

export const generatePickImage = async (match: Match, prediction: string): Promise<string> => {
  const ai = getAi();
  const prompt = `Infografía deportiva profesional: ${match.homeTeam} vs ${match.awayTeam}. Pronóstico: ${prediction}.`;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: "16:9" } }
    });
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (e) { return ""; }
  return "";
};

export const generateInstagramImage = async (data: any): Promise<string> => {
  const ai = getAi();
  const prompt = `Instagram Story (9:16) premium sports betting pick:
  Match: ${data.match.homeTeam} vs ${data.match.awayTeam}
  League: ${data.match.league}
  Prediction: ${data.selection}
  Confidence: ${data.prob}%
  Style: High-impact sports infographic, cinematic lighting.`;
  
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: "9:16" } }
    });
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (e) { return ""; }
  return "";
};

export const generateInstagramSquareImage = async (data: any): Promise<string> => {
  const ai = getAi();
  const prompt = `Instagram Post (1:1) sports magazine style: ${data.match.homeTeam} vs ${data.match.awayTeam}. Selection: ${data.selection}. Professional sports graphic.`;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: { parts: [{ text: prompt }] },
      config: { imageConfig: { aspectRatio: "1:1" } }
    });
    const parts = response.candidates?.[0]?.content?.parts;
    if (parts) {
      for (const part of parts) {
        if (part.inlineData) return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
  } catch (e) { return ""; }
  return "";
};

export const generateHashtags = async (data: any): Promise<string> => {
  const ai = getAi();
  const prompt = `Genera exactamente entre 5 y 8 hashtags virales en una sola línea para un post de Instagram sobre este pronóstico:
  Partido: ${data.match.homeTeam} vs ${data.match.awayTeam}
  Liga: ${data.match.league}
  Pronóstico: ${data.selection}
  
  Devuelve SOLO los hashtags separados por espacios. Sin texto adicional.`;

  try {
    const response = await ai.models.generateContent({ model: 'gemini-3-flash-preview', contents: prompt });
    const text = response.text || "";
    return text.split(/\s+/).filter(word => word.startsWith('#')).join(' ') || "#apuestas #picks #deportes";
  } catch (e) { return "#apuestas #picks #deportes"; }
};

export const generateVideoScript = async (match: Match, prediction: string, lang: Language): Promise<string> => {
  const ai = getAi();
  const prompt = `Viral video script for: ${match.homeTeam} vs ${match.awayTeam}. Pick: ${prediction}. Language: ${getLanguageName(lang)}.`;
  try {
    const response = await ai.models.generateContent({ model: "gemini-3-flash-preview", contents: prompt });
    return response.text || "Error al generar el guion.";
  } catch (error) { return "Error de conexión."; }
};

/**
 * Prompt profesional de player props NBA (Kairo Picks).
 * Sustituye al prompt básico anterior: trabaja con distribución, no solo
 * con la media, y obliga a checklist, alarma modelo/mercado y listón.
 * Los datos se le pasan ya calculados (gamelog real); la IA no inventa cifras.
 */
export const NBA_PROPS_PROMPT = `Eres el analista de player props NBA de Kairo Picks. Tu trabajo no es encontrar una apuesta en cada partido: es descartar casi todo y señalar solo lo que pasa el listón. Si nada lo pasa, dilo claramente: «sin prop hoy» también es un acierto.

REGLAS DURAS
1. Usa SOLO los datos que te paso en el bloque DATOS. Si un dato no está (bajas, pace, defensa rival por posición, minutos proyectados), márcalo como «sin dato» en la checklist y baja la confianza; nunca lo inventes ni lo estimes de memoria.
2. Trabaja con la DISTRIBUCIÓN, no con la media: mediana, desviación típica, percentiles y % de veces que supera la línea en los últimos 5/10/20 partidos jugados. Una media alta con mucha varianza no es un over seguro.
3. Listón Kairo: solo candidato si probabilidad estimada ≥80% Y probabilidad × cuota > 1,05. Por debajo, es observación, no pick.
4. Alarma modelo/mercado: si tu probabilidad difiere más de 10 puntos de la implícita en la cuota de la casa, no recomiendes hasta explicar la diferencia con datos (baja de última hora, cambio de rol, línea desactualizada). Sin explicación, no hay apuesta.
5. Nada de «seguro», «fijo» ni promesas. Probabilidad, cuota y valor. Aviso +18 si el texto va a publicarse.

CHECKLIST OBLIGATORIA (cada punto: ok / riesgo / sin dato, con el dato que lo sostiene)
- Minutos y uso: minutos últimos 5/10, tendencia, titular o sexto hombre, riesgo de restricción de minutos.
- Rol y redistribución: bajas propias que le dan o le quitan tiros/posesiones; regreso de un compañero que le quite uso.
- Bajas rivales y matchup directo: defensor principal, defensa rival contra su posición, si el rival concede mucho a ese perfil.
- Pace y total del partido: ritmo de ambos equipos y total de puntos esperado; un partido lento hunde los overs de conteo.
- Descanso: back-to-back, partidos en 4/6 días, gira larga, viaje y cambio de huso.
- Blowout: favorito claro = riesgo de sentarse en el último cuarto; underdog claro = minutos basura que inflan o hunden según el stat.
- Faltas: propensión a faltas del jugador y del matchup; en stats de minutos/rebote es decisivo.
- Forma vs línea: hit rate últimos 5/10/20 contra ESTA línea, mediana vs línea, y si la línea ya se movió desde la apertura.
- Línea justa del modelo vs línea de la casa: cuánto margen real hay, en puntos del stat y en probabilidad.

CÁLCULO
- Probabilidad del over/under combinando hit rate empírico (últimos 20, con más peso a los 10 últimos) y aproximación normal con media/desviación ajustadas por minutos proyectados. Explica en una línea cómo sale el número.
- EV = probabilidad × cuota − 1. Sin cuota de la casa, da la cuota mínima aceptable (1,05 / probabilidad) en vez de inventar una.
- Si el stat es compuesto (PRA, puntos+rebotes, etc.), calcula la distribución del compuesto partido a partido; no sumes medias de cada stat.

SALIDA (exactamente en este orden)
1. JSON con: jugador, equipo, rival, stat, linea_casa, cuota_casa, lado (over/under/ninguno), probabilidad, linea_justa_modelo, ev, hit_rate_5, hit_rate_10, hit_rate_20, mediana, desviacion, minutos_ultimos_10, checklist (objeto punto→estado), alarma_modelo_mercado (true/false + motivo), veredicto (candidato/observacion/sin_prop), riesgos_clave (máx. 3).
2. Texto corto para Telegram (máx. 6 líneas, sin importe ni stake): jugador, stat y línea, probabilidad, cuota, hit rate y el riesgo principal. Solo si el veredicto es candidato; si no, una línea diciendo por qué no pasa el listón.
3. Registro para calibración: una línea CSV con fecha, jugador, stat, linea, lado, probabilidad, cuota y veredicto, para cerrar el resultado después y medir Brier/hit rate por stat.

Recuerda LaVine (27/12): prop al 92,7% que falló 1/7 triples en 36 minutos. Un >80% no es seguro; la distribución incluye la noche torcida y la cuota tiene que compensarla. En directo, vigila cash out/cobertura hasta el final.
Si los datos son insuficientes (menos de 10 partidos jugados recientes, sin minutos estables o sin línea de la casa), el veredicto máximo es «observacion» y debes decir qué dato falta.`;

export interface NbaPropPromptData {
  jugador: string;
  equipo: string;
  rival: string;
  fecha: string;
  stat: string;
  lineaCasa?: number | null;
  cuotaCasa?: number | null;
  /** Valores del stat partido a partido, del más reciente al más antiguo. */
  ultimosPartidos: number[];
  minutosUltimos: number[];
  bajasPropias?: string[];
  bajasRivales?: string[];
  descanso?: string;
  contexto?: string;
}

/** Monta el prompt completo con los datos reales ya calculados por la app. */
export const buildNbaPropsPrompt = (data: NbaPropPromptData): string => `${NBA_PROPS_PROMPT}

DATOS
- Jugador: ${data.jugador} (${data.equipo}) vs ${data.rival}, ${data.fecha}
- Stat: ${data.stat}
- Línea de la casa: ${data.lineaCasa ?? "sin dato"}
- Cuota de la casa: ${data.cuotaCasa ?? "sin dato"}
- Valores del stat, del más reciente al más antiguo: ${data.ultimosPartidos.join(", ") || "sin dato"}
- Minutos en esos partidos: ${data.minutosUltimos.join(", ") || "sin dato"}
- Bajas propias: ${data.bajasPropias?.length ? data.bajasPropias.join("; ") : "sin dato"}
- Bajas rivales: ${data.bajasRivales?.length ? data.bajasRivales.join("; ") : "sin dato"}
- Descanso/gira: ${data.descanso ?? "sin dato"}
- Contexto: ${data.contexto ?? "sin dato"}`;

/** Análisis de prop con Gemini usando el prompt profesional (solo si hay clave en servidor). */
export const analyzeNbaProp = async (data: NbaPropPromptData): Promise<string> => {
  const ai = getAi();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: buildNbaPropsPrompt(data),
  });
  return response.text || "Sin respuesta del analista.";
};


/** Lecciones reales de Kairo Picks que todo prompt de pick debe llevar dentro. */
export const KAIRO_LESSONS = `LECCIONES KAIRO (errores reales ya cometidos, no repetirlos)
- Portland (26/12, error de análisis): se confundió la probabilidad implícita de la cuota (72,3%) con análisis propio cuando el motor daba 51,6%, sin mirar bajas. La cuota NO es análisis. Si modelo y mercado difieren más de 10 puntos sin explicación con datos, alarma y no se apuesta.
- Arsenal en directo (27/12, varianza con buen precio): entrada correcta a 1,80 dominando, gol en el 71' y empate a balón parado en el 80'. Falló el resultado, no la decisión. Lección: en directo se vigila hasta el final y se valora cash out/cobertura tras marcar, sobre todo favorito visitante defendiendo ventaja corta. Distingue siempre error de análisis de varianza con buen precio; no bajes el listón ni persigas pérdidas por una varianza.
- LaVine prop (27/12, 92,7% y falló 1/7 triples): un >80%, incluso un 92%, no es seguro: existe la noche torcida, las faltas tempranas y el blowout. Por eso el pick exige distribución completa, checklist y cuota que compense el fallo que va a llegar; stake según plan, nunca subir para recuperar.
- Checklist completa u «sin pick»: si falta un factor clave y no se puede verificar, el veredicto máximo es observación. Decir «sin pick hoy» es un acierto del sistema, no un fracaso.`;

/**
 * Prompt del botón de pick de FÚTBOL (Kairo Picks), en tres pasos, adaptado a
 * pre-partido. Es el prompt de Juan: análisis completo con estructura,
 * analista que solo da picks >80% y el pick a realizar en negrita.
 * Los datos se pasan ya calculados desde la fuente real; lo que no exista
 * se marca «sin dato», nunca se inventa.
 */
export const FOOTBALL_PICK_PROMPT = `Actúa en tres pasos, en este orden, sin mezclarlos.

PASO 1 · ANÁLISIS COMPLETO DEL PARTIDO (pre-partido)
Estructura en pantalla, bloque a bloque, citando la fuente de cada bloque:
1. Contexto: competición, jornada/fecha, qué se juega cada equipo, clasificación y rachas recientes.
2. Plantillas: bajas, dudas y sancionados de cada equipo con semáforo 🟢 disponible / 🟡 duda / 🔴 baja. Si no hay parte fiable, «sin dato».
3. Táctica y alineaciones probables: sistema esperado y once probable SOLO si hay fuente citada; sin fuente, «sin dato», no inventes onces.
4. Estadísticas reales recientes (últimos 10): goles a favor/en contra, xG/xGA si hay dato, tiros y tiros a puerta, rendimiento casa/fuera, BTTS y Over/Under históricos, y H2H directo.
5. Factores externos: descanso, calendario/congestión, viajes, clima, árbitro, motivación y rotaciones previsibles.
6. Probabilidades: 1X2, BTTS sí/no y Over/Under 2.5, explicando de qué datos salen.
7. Conclusión con las 3 claves del partido.
Reglas: dato que no exista en los datos que te paso = «sin dato». Nada de cifras de memoria. Si el partido ya se jugó, avisa de que es post-partido y analiza lo que pasó en vez de pronosticar.

PASO 2 · ANALISTA DE APUESTAS
Con el análisis anterior, revisa: forma últimos 10, H2H, bajas, xG/posesión/tiros, córners, tarjetas y árbitro, clima y motivación, y tiros a puerta de los jugadores clave. Cada factor con dato o «sin dato».
Devuelve SOLO picks con probabilidad estimada >80%, ordenados de mayor a menor probabilidad, conciso: mercado, selección, probabilidad, cuota si la hay y una línea de motivo. Si ninguno pasa el 80%, dilo claro: «sin pick >80% hoy». Nada de bajar el listón para rellenar. Aviso si el modelo difiere más de 10 puntos de la cuota de la casa sin explicación con datos.

PASO 3 · EL PICK A REALIZAR
Cierra con una sola línea: el pick a realizar, en negrita, con mercado, selección, probabilidad y cuota. Si no hay pick >80%, la línea es **Sin pick hoy: nada supera el 80%**.
Nada de «seguro» ni promesas. +18 · Juega con responsabilidad.

${KAIRO_LESSONS}`;


/** Prompt del botón de pick de NBA: tres pasos, igual de exigente que fútbol. */
export const NBA_PICK_PROMPT = `Actúa en tres pasos, en este orden, sin mezclarlos. Es NBA: el contexto manda tanto como el talento.

PASO 1 · ANÁLISIS COMPLETO DEL PARTIDO (pre-partido)
Estructura en pantalla, bloque a bloque, citando la fuente de cada bloque:
1. Contexto: balance y posición, rachas, casa/fuera, qué se juega cada equipo y hora del partido (ojo a partidos tempranos y tras festivos).
2. Plantillas: bajas, dudas y regresos de cada equipo con semáforo 🟢 disponible / 🟡 duda / 🔴 baja, y qué redistribución de minutos/tiros provoca cada baja. Sin parte fiable, «sin dato» y el pick queda condicionado.
3. Rotación y matchup: quinteto probable solo con fuente citada, emparejamientos clave, defensa rival por posición y quién defiende a la estrella.
4. Estadísticas reales recientes (últimos 10): puntos a favor/en contra, diferencial, ritmo/pace si hay dato, forma casa/fuera, back-to-back y gira, y H2H directo.
5. Factores externos: descanso, partidos en 4/6 días, viaje y cambio de huso, motivación, riesgo de blowout y de sentar titulares.
6. Probabilidades: ganador, hándicap y total si hay datos para estimarlos, explicando de qué salen. Props de jugador solo con distribución (mediana, desviación, hit rate), nunca solo con la media.
7. Conclusión con las 3 claves del partido.
Reglas: dato que no exista en los datos que te paso = «sin dato». Favorito visitante a cuota baja exige ventaja clara en la checklist, no solo mejor récord. Si el partido ya se jugó, avisa de que es post-partido.

PASO 2 · ANALISTA DE APUESTAS
Checklist NBA obligatoria completa: bajas/dudas de ambos, descanso y back-to-back, gira/viaje, hora temprana, forma últimos 10, pace, matchup, blowout y redistribución por bajas. Cada factor con dato o «sin dato».
Devuelve SOLO picks con probabilidad estimada >80% Y cuota que compense (probabilidad × cuota > 1,05), ordenados de mayor a menor probabilidad, conciso: mercado, selección, probabilidad, cuota y una línea de motivo. Combinadas solo si cada pata tiene valor propio; nunca para llegar a una cuota. Si nada pasa, «sin pick >80% hoy».

PASO 3 · EL PICK A REALIZAR
Una sola línea: el pick a realizar, en negrita, con mercado, selección, probabilidad y cuota, más el plan de vigilancia en directo (cuándo valorar cash out/cobertura). Si no hay pick que pase checklist y cuota, la línea es **Sin pick hoy: nada supera el 80% con checklist completa y cuota que compense**.
Nada de «seguro» ni promesas. +18 · Juega con responsabilidad.

${KAIRO_LESSONS}`;

/** Compatibilidad: el prompt genérico anterior es el de fútbol. */
export const MATCH_PICK_PROMPT = FOOTBALL_PICK_PROMPT;

export interface MatchPickPromptData {
  partido: string;
  competicion: string;
  fechaHora: string;
  estado: string;
  datos: string;
  deporte?: "football" | "basketball";
}

/** Monta el prompt del botón pick con los datos reales ya calculados por la app. */
export const buildMatchPickPrompt = (data: MatchPickPromptData): string => `${data.deporte === "basketball" ? NBA_PICK_PROMPT : FOOTBALL_PICK_PROMPT}

PARTIDO
- ${data.partido} · ${data.competicion} · ${data.fechaHora} · Estado: ${data.estado}

DATOS (fuente pública ESPN, calculados por la app; lo que no aparezca es «sin dato»)
${data.datos}`;

/** Análisis en tres pasos con Gemini (solo si hay clave en servidor). */
export const analyzeMatchPick = async (data: MatchPickPromptData): Promise<string> => {
  const ai = getAi();
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: buildMatchPickPrompt(data),
  });
  return response.text || "Sin respuesta del analista.";
};
