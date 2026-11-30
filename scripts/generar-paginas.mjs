#!/usr/bin/env node
/**
 * Generador de páginas estáticas para TuAsistenteAndaluz (SEO).
 *
 * Lee los trámites publicados de Supabase y escribe en /public:
 *   - /ayuda/<slug>/index.html        una página por ficha (contenido completo en el HTML)
 *   - /categoria/<cat>/index.html     una página por categoría
 *   - /sitemap.xml                    con <lastmod> real (sustituye al que tengas)
 *   - bloque de enlaces en /index.html, entre los marcadores <!-- TAA:ENLACES --> ... <!-- /TAA:ENLACES -->
 *
 * Uso:
 *   node scripts/generar-paginas.mjs                 (lee de Supabase)
 *   node scripts/generar-paginas.mjs --datos x.json  (lee de un JSON local, para probar sin red)
 *
 * Variables de entorno (todas opcionales):
 *   SUPABASE_URL, SUPABASE_ANON_KEY   si faltan, se leen de public/app.js (son las mismas públicas)
 *   SITE_URL                          por defecto https://tuasistenteandaluz.es
 *
 * IMPORTANTE: usa solo la clave ANON (pública). Nunca la service key.
 * No necesita dependencias: solo Node 18 o superior.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';

// ---------------------------------------------------------------------------
// Configuración
// ---------------------------------------------------------------------------
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(RAIZ, 'public');
const SITIO = (process.env.SITE_URL || 'https://tuasistenteandaluz.es').replace(/\/+$/, '');
const NOMBRE = 'TuAsistenteAndaluz';
// Páginas legales escritas a mano en public/legal/<slug>/index.html (el generador no las crea ni las borra)
const PAGINAS_LEGALES = ['aviso-legal', 'privacidad', 'cookies', 'quienes-somos'];
const DOMINIOS_OFICIALES = ['juntadeandalucia.es', 'boe.es', 'sepe.es', 'sepe.gob.es', 'seg-social.es', 'prestaciones.seg-social.es', 'sede.agenciatributaria.gob.es', 'sede.mscbs.gob.es', 'bonosocial.gob.es', 'miteco.gob.es', 'www.miteco.gob.es', 'seg-social.gob.es', 'lamoncloa.gob.es', 'junta-andalucia.es', 'imserso.gob.es', 'imserso.es'];

const COLUMNAS = [
  'id', 'created_at', 'slug', 'titulo', 'categoria', 'estado', 'cuantia',
  'fecha_apertura', 'fecha_cierre', 'proxima_apertura', 'apertura_estimada',
  'destacado', 'url_oficial', 'guia', 'guia_html', 'fuentes_extra', 'actualizado_en', 'revisado_en', 'perfil'
].join(',');

const ORDEN_CATEGORIAS = ['educacion', 'empleo', 'vivienda', 'ayudas', 'tramites'];
const INFO_CATEGORIAS = {
  educacion: {
    h1: 'Becas y ayudas de educación en Andalucía',
    intro: 'Becas, ayudas al transporte, comedor escolar y otras ayudas para estudiar en Andalucía, explicadas paso a paso y con enlace a la web oficial.'
  },
  empleo: {
    h1: 'Empleo y desempleo en Andalucía: ayudas y trámites',
    intro: 'Programas de empleo de la Junta de Andalucía y trámites del SEPE, como la prestación por desempleo, explicados en lenguaje sencillo.'
  },
  vivienda: {
    h1: 'Ayudas de vivienda en Andalucía',
    intro: 'Bonos de alquiler, avales y otras ayudas para acceder a una vivienda en Andalucía, con los requisitos y los pasos para solicitarlas.'
  },
  ayudas: {
    h1: 'Ayudas sociales en Andalucía',
    intro: 'Ayudas económicas y sociales de la Junta de Andalucía para familias, personas mayores y personas con discapacidad.'
  },
  tramites: {
    h1: 'Trámites oficiales en Andalucía',
    intro: 'Gestiones y trámites oficiales (tarjeta sanitaria, certificados, licencias, citas previas…) explicados paso a paso.'
  }
};

const CLASE_ESTADO = { 'Abierto': 'abierto', 'Próximamente': 'proximo', 'Cerrado': 'cerrado', 'Desconocido': 'desconocido' };
const ORDEN_ESTADO = { 'Abierto': 0, 'Próximamente': 1, 'Cerrado': 2, 'Desconocido': 3 };

// Guías estáticas escritas a mano en public/: se añaden al sitemap
const PAGINAS_GUIAS = ['guia-paro.html', 'guia-inscripcion-sae.html', 'guia-sae-sepe.html', 'guia-clave.html',
  'guia-imv-o-renta-minima.html', 'guia-errores-paro.html', 'guia-cuidar-familiar-mayor.html', 'guias.html'];
const FECHA_GUIAS = '2026-11-15';

// <title>, meta description y H1 fijados a mano para fichas concretas (por slug)
const SEO_MANUAL = {
  // --- Fichas de los vídeos de TikTok (insertadas con engine/src/insertar-guias-videos.js) ---
  'renta-minima-insercion-social-andalucia': {
    title: 'Renta Mínima de Inserción Social Andalucía 2026: 733 € y requisitos',
    description: '¿Te han denegado el IMV? La Renta Mínima de la Junta: 733,60 € al mes de referencia para una persona sola. Requisitos, papeles y cómo pedirla.',
    h1: 'Renta Mínima de Inserción Social en Andalucía (RMISA): cuánto es y cómo pedirla'
  },
  'dependencia-equivale-discapacidad': {
    title: 'Dependencia = discapacidad: 33 % o 65 % con la nueva ley 4/2026',
    description: 'Con la Ley 4/2026, la dependencia reconocida cuenta como discapacidad: grado I = 33 %, grados II y III = 65 %. Qué cambia y por qué no vale para Hacienda.',
    h1: 'Si tienes la dependencia reconocida, ya cuentas como persona con discapacidad'
  },
  'deduccion-maternidad-100-euros': {
    title: 'Deducción por maternidad: 100 € al mes también si cobrabas el paro',
    description: 'Hasta 1.200 € al año (100 € al mes) por hijo menor de 3 años, también si cobrabas el paro o un subsidio al nacer. Requisitos y cómo pedir el abono anticipado.',
    h1: 'Deducción por maternidad: 100 € al mes por tu hijo, aunque cobraras el paro'
  },
  'convenio-especial-cuidadores-no-profesionales': {
    title: 'Cuidadoras de un familiar dependiente: cotiza gratis para tu pensión',
    description: 'Si cuidas de un familiar con dependencia, el convenio especial de cuidadores te permite cotizar para tu jubilación sin pagar: la cuota la paga el Imserso.',
    h1: 'Si cuidas de un familiar dependiente, puedes cotizar para tu pensión sin pagar'
  },
  'complemento-brecha-genero-pension': {
    title: 'Complemento de la pensión por hijos 2026: 36,90 € al mes por hijo',
    description: 'Si cobras una pensión desde 2021 y tienes hijos: 36,90 € al mes por hijo (hasta 4), en 14 pagas. Qué pensiones lo llevan y cómo pedirlo.',
    h1: 'El extra de la pensión por cada hijo: 36,90 € al mes por hijo'
  },
  'pension-viudedad': {
    title: 'Pensión de viudedad 2026: requisitos, cuantía y el plazo de 3 meses',
    description: 'No hay plazo para pedirla, pero solo se paga 3 meses hacia atrás. 52 % de la base reguladora (60-70 % en algunos casos). Requisitos y cómo pedirla.',
    h1: 'Pensión de viudedad: cómo pedirla y por qué no dejar pasar 3 meses'
  },
  'subsidio-desempleo-agotamiento-prestacion': {
    title: 'Subsidio por agotamiento del paro 2026: 570 €, hasta 30 meses',
    description: 'Si agotas el paro: subsidio de 570 € los primeros 6 meses, 540 € y luego 480 €. Con hijos a cargo, hasta 30 meses. Pídelo en 15 días hábiles.',
    h1: 'Subsidio por agotamiento del paro: cuánto se cobra, cuánto dura y cómo pedirlo'
  },
  'subsidio-mayores-52': {
    title: 'Subsidio para mayores de 52 años 2026: 480 € al mes hasta la jubilación',
    description: 'Subsidio de +52 en 2026: 480 € al mes hasta la jubilación, límite de ingresos de 915,75 € y cotización para tu pensión. Requisitos y cómo pedirlo.',
    h1: 'Subsidio para mayores de 52 años: cuánto se cobra, requisitos y cómo pedirlo'
  },
  // --- Búsquedas con más impresiones en Search Console (noviembre 2026) ---
  'tarjeta-sanitaria': {
    title: 'Cómo solicitar la tarjeta sanitaria en Andalucía: requisitos y pasos',
    description: 'Cómo obtener la tarjeta sanitaria del Servicio Andaluz de Salud paso a paso: quién puede pedirla, documentos que necesitas y dónde solicitarla.',
    h1: 'Cómo solicitar la tarjeta sanitaria en Andalucía: requisitos y pasos'
  },
  'titulo-familia-numerosa-andalucia': {
    title: 'Título de familia numerosa en Andalucía: cómo pedirlo y renovarlo',
    description: 'Cómo solicitar, renovar o modificar el título de familia numerosa en Andalucía: requisitos, documentos, plazos y dónde hacer el trámite paso a paso.',
    h1: 'Título de familia numerosa en Andalucía: cómo solicitarlo, renovarlo o modificarlo'
  },
  'beca-6000': {
    title: 'Beca 6000 Andalucía: requisitos, cuantía y cómo solicitarla',
    description: 'Requisitos de la Beca 6000 para alumnado de Bachillerato y Grado Medio en Andalucía: quién puede pedirla, cuánto se cobra, plazos y cómo solicitarla.',
    h1: 'Beca 6000 en Andalucía: requisitos, cuantía y cómo solicitarla'
  },
  'ayuda-transporte': {
    title: 'Ayudas para el transporte escolar en Andalucía: requisitos',
    description: 'Ayudas individualizadas para el transporte escolar en Andalucía: qué alumnado puede pedirlas, requisitos, plazos y cómo solicitarlas paso a paso.',
    h1: 'Ayudas individualizadas para el transporte escolar en Andalucía: requisitos y cómo pedirlas'
  },
  'bono-alquiler-joven': {
    title: 'Bono Alquiler Joven Andalucía: requisitos, cuantía y plazos',
    description: 'Bono Alquiler Joven en Andalucía: requisitos de edad e ingresos, cuánto se cobra al mes, cuándo se abre el plazo y cómo solicitarlo paso a paso.',
    h1: 'Bono Alquiler Joven en Andalucía: requisitos, cuantía y plazos'
  },
  'pensiones-no-contributivas-andalucia': {
    title: 'Pensiones no contributivas en Andalucía: requisitos y cómo pedirlas',
    description: 'Pensión no contributiva de jubilación e invalidez en Andalucía: quién puede pedirla, requisitos de edad e ingresos, documentos y cómo solicitarla.',
    h1: 'Pensiones no contributivas de jubilación e invalidez en Andalucía: requisitos y cómo pedirlas'
  },
  'ayudas-alquiler-junta-andalucia': {
    title: 'Ayudas al alquiler de la Junta de Andalucía: requisitos y cómo prepararte',
    description: 'Las ayudas al alquiler de la Junta de Andalucía salen por convocatorias. Requisito clave: contrato de alquiler a tu nombre, aunque sea de una habitación.',
    h1: 'Ayudas al alquiler de la Junta de Andalucía: requisitos y cómo estar preparado'
  }
};

// "Resumen rápido" por slug: lista de [etiqueta, texto]
const RESUMENES_RAPIDOS = {
  'subsidio-mayores-52': [
    ['Cuánto', '480 €/mes en 2026 (80 % del IPREM).'],
    ['Hasta cuándo', 'hasta la edad de jubilación, mientras cumplas los requisitos.'],
    ['Límite de ingresos propios', '915,75 €/mes brutos (75 % del SMI de 1.221 €).'],
    ['Cotiza para la jubilación', 'sí, al 125 % de la base mínima.']
  ],
  'ayudas-alquiler-junta-andalucia': [
    ['Cuándo', 'salen por convocatorias publicadas en el BOJA, sin fecha fija.'],
    ['Requisito clave', 'contrato de alquiler a tu nombre, aunque sea de una habitación.'],
    ['Consejo', 'prepara ya el contrato para poder pedirla en cuanto se abra el plazo.']
  ]
};

// Consejos que se añaden a una ficha existente sin tocar sus datos (enlaces internos [texto](/ruta/))
const CONSEJOS_EXTRA = {
  'ingreso-minimo-vital': [
    'Si tienes 52 años o más y estás en desempleo, mira también el [subsidio para mayores de 52 años](/ayuda/subsidio-mayores-52/).'
  ]
};

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

// JSON para <script type="application/ld+json">: evita que un "<" cierre la etiqueta
const jsonSeguro = (obj) =>
  JSON.stringify(obj).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const quitarTildes = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slugDe = (t) => quitarTildes(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const SLUG_VALIDO = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function recortar(texto, max) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const punto = corte.lastIndexOf('. ');
  if (punto > max * 0.6) return corte.slice(0, punto + 1);
  return corte.slice(0, corte.lastIndexOf(' ')).replace(/[,;:\s]+$/, '') + '…';
}

function enlaceSeguro(texto) {
  try {
    const u = new URL(texto);
    const ok = DOMINIOS_OFICIALES.some((d) => u.hostname === d || u.hostname.endsWith('.' + d));
    return u.protocol === 'https:' && ok ? u.href : null;
  } catch {
    return null;
  }
}

function motivoEnlaceNoValido(texto) {
  if (!texto) return 'url_oficial vacía';
  console.log("DEBUG URL:", texto);
  try {
    const u = new URL(texto);
    if (u.protocol !== 'https:') return `no es https (${u.protocol})`;
    return `dominio no permitido: ${u.hostname}`;
  } catch {
    return `no es una URL: "${String(texto).slice(0, 60)}"`;
  }
}

function fechaISO(ts) {
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}
function fechaLarga(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Madrid' });
}

async function existe(ruta) {
  try { await fs.access(ruta); return true; } catch { return false; }
}

async function escribir(relativa, contenido) {
  const destino = path.join(PUBLIC, relativa);
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.writeFile(destino, contenido, 'utf8');
}

// ---------------------------------------------------------------------------
// Estado de la convocatoria (misma lógica que public/app.js)
// OJO: esta función se inyecta tal cual en las páginas con .toString(), así que
// debe ser AUTÓNOMA (no puede usar nada de fuera de ella).
// ---------------------------------------------------------------------------
function calcularEstado(t, ahora) {
  const pf = (s) => {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s ?? ''));
    if (!m) return null;
    const f = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    return Number.isNaN(f.getTime()) ? null : f;
  };
  const hayFecha = (f) => Boolean(f) && f !== 'No especificada';
  const h = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
  const ap = pf(t.fecha_apertura);
  const ci = pf(t.fecha_cierre);
  const hayProxima = Boolean(t.proxima_apertura);
  let estado = t.estado;
  let apertura = ap;

  if (estado === 'Abierto' && ci && ci < h) estado = 'Cerrado';
  if (estado === 'Próximamente' && ap && ap <= h && ci && ci >= h) estado = 'Abierto';
  if (estado === 'Cerrado' && hayProxima) estado = 'Próximamente';
  if (estado === 'Próximamente' && !hayProxima && ci && ci < h) estado = 'Cerrado';
  if (estado === 'Próximamente' && apertura && apertura <= h) apertura = null;
  if (estado === 'Próximamente' && !apertura && !hayProxima) estado = 'Desconocido';

  let etiqueta;
  if (estado === 'Abierto') {
    etiqueta = hayFecha(t.fecha_cierre) ? 'Abierto hasta el ' + t.fecha_cierre : 'Plazo abierto';
  } else if (estado === 'Próximamente') {
    if (apertura) etiqueta = 'Abre el ' + t.fecha_apertura;
    else if (t.proxima_apertura) etiqueta = t.apertura_estimada ? t.proxima_apertura + ' (sin confirmar)' : t.proxima_apertura;
    else etiqueta = 'Próximamente';
  } else if (estado === 'Cerrado') {
    etiqueta = hayFecha(t.fecha_cierre) ? 'Cerró el ' + t.fecha_cierre : 'Plazo cerrado';
  } else {
    etiqueta = 'Consulta el plazo en la web oficial';
  }
  return { estado, etiqueta };
}

// ---------------------------------------------------------------------------
// Carga de datos
// ---------------------------------------------------------------------------
async function credenciales() {
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    const app = await fs.readFile(path.join(PUBLIC, 'app.js'), 'utf8');
    url ||= app.match(/SUPABASE_URL\s*=\s*'([^']+)'/)?.[1];
    key ||= app.match(/SUPABASE_ANON_KEY\s*=\s*'([^']+)'/)?.[1];
  }
  if (!url || !key) throw new Error('No encuentro SUPABASE_URL / SUPABASE_ANON_KEY (ni en el entorno ni en public/app.js).');
  return { url: url.replace(/\/+$/, ''), key };
}

async function cargarTramites() {
  const i = process.argv.indexOf('--datos');
  if (i !== -1 && process.argv[i + 1]) {
    console.log(`Leyendo datos de ${process.argv[i + 1]} (modo prueba)`);
    return JSON.parse(await fs.readFile(process.argv[i + 1], 'utf8'));
  }
  const { url, key } = await credenciales();
  const q = new URLSearchParams({
    select: COLUMNAS,
    publicado: 'eq.true',
    order: 'id.asc',
    limit: '1000'
  });
  let r = await fetch(`${url}/rest/v1/tramites?${q}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  if (!r.ok) {
    const cuerpo = await r.text();
    // Si aún no existe la columna "perfil", se genera todo igual (el test saldrá vacío).
    if (/perfil/i.test(cuerpo)) {
      console.warn('Aviso: la tabla no tiene la columna "perfil". Créala con: alter table tramites add column if not exists perfil jsonb;');
      q.set('select', COLUMNAS.split(',').filter((c) => c !== 'perfil').join(','));
      r = await fetch(`${url}/rest/v1/tramites?${q}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${(await r.text()).slice(0, 300)}`);
    } else {
      throw new Error(`Supabase respondió ${r.status}: ${cuerpo.slice(0, 300)}`);
    }
  }
  return r.json();
}

// Frases que a veces vienen en los datos de origen y no queremos mostrar en las páginas
const FRASES_A_QUITAR = [
  /El texto de la página solo enumera las gestiones[^.\n]*\.?[ \t]*/gi
];

// La IA a veces escribe "El texto no indica…": suena a contenido automático (malo para AdSense).
// Se reescribe para que hable de la información oficial, sin perder lo que dice la frase.
const FRASES_A_REESCRIBIR = [
  [/\bEl texto(?: de la página| oficial)? no (indica|detalla|concreta|explica|especifica|aclara|menciona|dice|fija|recoge|da|incluye|aporta|precisa)\b/g, 'La información oficial no $1'],
  [/\bel texto(?: de la página| oficial)? no (indica|detalla|concreta|explica|especifica|aclara|menciona|dice|fija|recoge|da|incluye|aporta|precisa)\b/g, 'la información oficial no $1'],
  [/\bEl texto no (lo|los|la|las) (detalla|indica|concreta|explica)\b/g, 'La información oficial no $1 $2'],
  [/\bel texto no (lo|los|la|las) (detalla|indica|concreta|explica)\b/g, 'la información oficial no $1 $2']
];

// Quita esas frases de cualquier texto (también dentro de listas y objetos anidados)
// Frases en las que la ficha reconoce que la fuente "no indica / no detalla" algo, o que hablan
// del "texto oficial / disponible / que he recibido". Para AdSense son la marca de un resumen
// automático sin valor ("Contenido de poco valor"), así que se quitan al generar la página.
const VERBOS_NO = '(?:indica|indican|detalla|detallan|concreta|concretan|especifica|especifican|aclara|menciona|mencionan|dice|dicen|fija|recoge|recogen|da|incluye|aporta|precisa|explica|explican|desglosa|enumera|publica|ofrece|establece|describe)';
const SUJETO_NO = '(?:(?:el|este|ese)\\s+texto(?:\\s+[\\wáéíóúñ]+){0,5}?|la\\s+información(?:\\s+(?:oficial|disponible|consultada|publicada))?|(?:la|esta|esa)\\s+(?:página|ficha|web)(?:\\s+(?:oficial|consultada|web|de\\s+origen))?|la\\s+fuente(?:\\s+oficial)?|la\\s+convocatoria\\s+consultada)';
const RE_SIN_DATO = new RegExp(`\\b${SUJETO_NO}\\s+(?:no|tampoco)\\s+(?:(?:lo|los|la|las|le|les|aquí|ahora|todavía|aún)\\s+)?${VERBOS_NO}\\b`, 'i');
const RE_META = /\b(?:(?:el|este|ese|del|en el)\s+texto\s+(?:oficial|disponible|consultado|facilitado|que\s+he\s+recibido)|texto\s+que\s+he\s+recibido)\b/i;
const RE_PARENTESIS_SIN_DATO = new RegExp(`\\s*\\([^()]*(?:\\b${SUJETO_NO}\\s+(?:no|tampoco)\\s+|${RE_META.source})[^()]*\\)`, 'gi');
const RE_COLA_SIN_DATO = new RegExp(`,?\\s*(?:pero|aunque|y|así que)\\s+(?:esta\\s+página\\s+|la\\s+ficha\\s+)?no\\s+(?:(?:lo|los|la|las)\\s+)?${VERBOS_NO}\\b[^.;]*`, 'gi');

function quitarFrasesSinDato(texto) {
  return texto.split('\n').map((linea) => {
    const l = linea.replace(RE_PARENTESIS_SIN_DATO, '').replace(RE_COLA_SIN_DATO, '');
    const frases = l.split(/(?<=[.!?…])\s+(?=[¿¡"'«(]?[A-ZÁÉÍÓÚÑ0-9])/);
    return frases
      .filter((f) => !RE_SIN_DATO.test(f) && !(RE_META.test(f) && !/https?:\/\//.test(f)))
      .join(' ').replace(/\s+([.,;])/g, '$1').trim();
  }).filter((l) => l && !/^\d{1,2}[.)]?\s*$/.test(l)).join('\n');
}

function limpiarFrases(valor) {
  if (typeof valor === 'string') {
    const limpio = quitarFrasesSinDato(FRASES_A_QUITAR.reduce((texto, re) => texto.replace(re, ''), valor));
    return FRASES_A_REESCRIBIR.reduce((texto, [re, por]) => texto.replace(re, por), limpio).trim();
  }
  if (Array.isArray(valor)) {
    return valor.map(limpiarFrases).filter((v) => v !== '');
  }
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, limpiarFrases(v)]));
  }
  return valor;
}

function normalizarRegistro(r) {
  let guia = r.guia;
  if (typeof guia === 'string') { try { guia = JSON.parse(guia); } catch { guia = null; } }
  let extra = r.fuentes_extra;
  if (typeof extra === 'string') { try { extra = JSON.parse(extra); } catch { extra = []; } }
  let perfil = r.perfil;
  if (typeof perfil === 'string') { try { perfil = JSON.parse(perfil); } catch { perfil = null; } }
  return {
    ...r,
    perfil: perfil && typeof perfil === 'object' ? perfil : null,
    guia: guia && typeof guia === 'object' ? limpiarFrases(guia) : null,
    ...Object.fromEntries(['fecha_cierre', 'fecha_apertura', 'proxima_apertura', 'cuantia']
      .filter((k) => typeof r[k] === 'string')
      .map((k) => [k, r[k].replace(/\s+(?:en|según)\s+(?:el|la)\s+(?:texto|información|página)(?:\s+(?:oficial|disponible|consultad[oa]))?/gi, '').trim()])),
    fuentes_extra: Array.isArray(extra) ? extra.filter((x) => typeof x === 'string') : []
  };
}

// ---------------------------------------------------------------------------
// Plantillas HTML
// ---------------------------------------------------------------------------
const ICONO_SOL = '<svg class="taa-icono-sol" width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"/></svg>';
const ICONO_LUNA = '<svg class="taa-icono-luna" width="22" height="22" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/></svg>';

const SCRIPT_TEMA_INICIAL = `<script>(function(){try{var s=localStorage.getItem('theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.classList.toggle('dark',d);}catch(e){}})();</script>`;

const SCRIPT_TEMA_BOTON = `<script>(function(){var b=document.getElementById('theme-toggle');if(!b)return;b.onclick=function(){var d=!document.documentElement.classList.contains('dark');document.documentElement.classList.toggle('dark',d);b.setAttribute('aria-pressed',String(d));try{localStorage.setItem('theme',d?'dark':'light');}catch(e){}};b.setAttribute('aria-pressed',String(document.documentElement.classList.contains('dark')));})();</script>`;

function cabeza({ titulo, descripcion, canonico, tipoOg = 'article', tarjetaTw = 'summary', jsonld, imagen = null }) {
  const metaImagen = imagen
    ? `<meta property="og:image" content="${esc(imagen)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${OG_ANCHO}">
<meta property="og:image:height" content="${OG_ALTO}">
<meta property="og:image:alt" content="${esc(titulo)}">
<meta name="twitter:image" content="${esc(imagen)}">`
    : `<meta property="og:image" content="${SITIO}/logo-taa.png">`;
  if (imagen) tarjetaTw = 'summary_large_image';
  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descripcion)}">
<link rel="canonical" href="${esc(canonico)}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta name="google-adsense-account" content="ca-pub-6303400830418525">
<meta property="og:type" content="${tipoOg}">
<meta property="og:site_name" content="${NOMBRE}">
<meta property="og:locale" content="es_ES">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion)}">
<meta property="og:url" content="${esc(canonico)}">
${metaImagen}
<meta name="twitter:card" content="${tarjetaTw}">
<meta name="twitter:title" content="${esc(titulo)}">
<meta name="twitter:description" content="${esc(descripcion)}">
<link rel="icon" type="image/png" href="/logo-taa.png">
${SCRIPT_TEMA_INICIAL}
<script src="/cookie-consent.js" defer></script>
<link rel="stylesheet" href="/styles.css">
<link rel="stylesheet" href="/paginas.css">
<script type="application/ld+json">${jsonSeguro(jsonld)}</script>
</head>`;
}

const CABECERA = `<header class="glass-header taa-header">
  <a class="taa-volver" href="/">&larr; Inicio</a>
  <a class="taa-marca" href="/"><img src="/logo-taa.png" alt="" width="40" height="40"><span>TuAsistente<span class="taa-acento">Andaluz</span></span></a>
  <button id="theme-toggle" class="taa-tema" type="button" aria-label="Cambiar tema">${ICONO_SOL}${ICONO_LUNA}</button>
</header>`;

// Redes sociales: se muestran en el pie de todas las fichas y categorías.
const REDES = `<div class="taa-redes" aria-label="Redes sociales">
  <span class="taa-redes-titulo">Síguenos: @tuasistenteandaluz</span>
  <div class="taa-redes-botones">
    <a class="taa-red taa-red-ig" href="https://www.instagram.com/tuasistenteandaluz/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Instagram</a>
    <a class="taa-red taa-red-tt" href="https://www.tiktok.com/@tuasistenteandaluz" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>TikTok</a>
    <a class="taa-red taa-red-cafe" href="https://buymeacoffee.com/tuasistenteandaluz" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M18 8h1a4 4 0 010 8h-1M2 8h16v9a4 4 0 01-4 4H6a4 4 0 01-4-4V8zM6 1v3M10 1v3M14 1v3"/></svg>Invítame a un café</a>
    <a class="taa-red taa-red-in" href="https://linkedin.com/in/alv-fh" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 014 0v4M12 10v7"/></svg>LinkedIn</a>
  </div>
</div>`;

function pie(categorias) {
  const enlacesCat = categorias
    .map((c) => `<a href="/categoria/${c.slug}/">${esc(c.nombre)}</a>`)
    .join('');
  const legal = '<a href="/legal/aviso-legal/">Aviso legal</a><a href="/legal/privacidad/">Privacidad</a><a href="/legal/cookies/">Cookies</a><a href="/legal/quienes-somos/">Quiénes somos</a><button type="button" class="taa-enlace-boton" onclick="if(window.abrirCookies)window.abrirCookies()">Configurar cookies</button>';
  return `<footer class="taa-pie">
  ${REDES}
  <nav aria-label="Categorías">${enlacesCat}</nav>
  <nav aria-label="Información legal">${legal}</nav>
  <p>${NOMBRE} es un servicio independiente y no está vinculado a la Junta de Andalucía ni al SEPE. Comprueba siempre los datos en la web oficial antes de solicitar.</p>
</footer>`;
}

function pagina({ head, cuerpo, categorias, hayPrivacidad, scriptsExtra = '' }) {
  return `${head}
<body class="taa-pagina background-radial">
${CABECERA}
${cuerpo}
${pie(categorias)}
${SCRIPT_TEMA_BOTON}
${scriptsExtra}
</body>
</html>
`;
}

// Caja "Resumen rápido" (mismo aspecto que las de las fichas con resumen a medida)
function resumenRapido(items) {
  const filas = items
    .map(([etiqueta, texto], i) => `<li${i < items.length - 1 ? ' style="margin-bottom: 0.5rem;"' : ''}><strong>${esc(etiqueta)}:</strong> ${esc(texto)}</li>`)
    .join('\n        ');
  return `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        ${filas}
      </ul>
    </div>`;
}

function insigniaEstado(t, ahora) {
  const ef = calcularEstado(t, ahora);
  return `<span class="taa-badge taa-badge--${CLASE_ESTADO[ef.estado] || 'desconocido'}" data-taa-estado data-estado="${esc(t.estado)}" data-apertura="${esc(t.fecha_apertura)}" data-cierre="${esc(t.fecha_cierre)}" data-proxima="${esc(t.proxima_apertura)}" data-estimada="${t.apertura_estimada ? '1' : ''}">${esc(ef.etiqueta)}</span>`;
}

// Recalcula la etiqueta en el navegador, por si la página se generó hace días
function scriptEstado() {
  return `<script>
${calcularEstado.toString()}
(function(){
  var clases=${JSON.stringify(CLASE_ESTADO)};
  var els=document.querySelectorAll('[data-taa-estado]');
  for(var i=0;i<els.length;i++){
    var d=els[i].dataset;
    var r=calcularEstado({estado:d.estado,fecha_apertura:d.apertura,fecha_cierre:d.cierre,proxima_apertura:d.proxima,apertura_estimada:d.estimada==='1'},new Date());
    els[i].textContent=r.etiqueta;
    els[i].className='taa-badge taa-badge--'+(clases[r.estado]||'desconocido');
  }
})();
</script>`;
}

// --- Paso a paso -----------------------------------------------------------
// Acepta: lista de pasos, un paso por línea, o todo pegado en un párrafo con
// "Paso 1: ... Paso 2: ..." o "1. ... 2. ...". Devuelve { intro, pasos }.
const NUMERACION = /^\s*(?:Paso\s*\d+\s*[:.\-–)]\s*|\d{1,2}[.)]\s+)/i;
const quitarNumeracion = (s) => String(s).replace(NUMERACION, '').trim();

function pasosDeTexto(valor) {
  if (Array.isArray(valor)) {
    return { intro: '', pasos: valor.map((p) => quitarNumeracion(p)).filter(Boolean) };
  }
  const texto = String(valor ?? '').replace(/\r/g, '').trim();
  if (!texto) return { intro: '', pasos: [] };

  // 1) Un paso por línea
  const lineas = texto.split(/\n+/).map((x) => x.trim()).filter(Boolean);
  if (lineas.length >= 2) return { intro: '', pasos: lineas.map(quitarNumeracion).filter(Boolean) };

  // 2) Todo en un párrafo con "Paso N:" pegados
  const marcasPaso = [...texto.matchAll(/Paso\s*\d+\s*[:.\-–)]/gi)];
  if (marcasPaso.length >= 2) {
    const cortes = marcasPaso.map((m) => m.index);
    const intro = texto.slice(0, cortes[0]).trim();
    const pasos = cortes.map((ini, i) => quitarNumeracion(texto.slice(ini, cortes[i + 1] ?? texto.length))).filter(Boolean);
    return { intro, pasos };
  }

  // 3) Todo en un párrafo con "1. ... 2. ..." (solo si son consecutivos desde el 1, para no cortar por error)
  const numeradas = [...texto.matchAll(/(?:^|\s)(\d{1,2})[.)]\s+(?=\S)/g)];
  if (numeradas.length >= 2 && numeradas.every((m, i) => Number(m[1]) === i + 1)) {
    const cortes = numeradas.map((m) => m.index + (m[0].length - m[0].trimStart().length));
    const intro = texto.slice(0, cortes[0]).trim();
    const pasos = cortes.map((ini, i) => quitarNumeracion(texto.slice(ini, cortes[i + 1] ?? texto.length))).filter(Boolean);
    return { intro, pasos };
  }

  return { intro: '', pasos: [] }; // sin estructura: se mostrará como párrafo
}

// Escapa el texto y convierte en enlace SOLO las URLs de dominios oficiales
// Enlaces internos con la sintaxis [texto](/ruta/). Solo rutas del propio sitio (empiezan por "/" y no por "//").
const ENLACE_INTERNO = /(\[[^\]]+\]\(\/(?!\/)[^)\s]*\))/;

// `resto` procesa los trozos que no son enlaces internos (por defecto, solo escapa)
function enlazarInternos(texto, resto = esc) {
  return String(texto ?? '').split(ENLACE_INTERNO).map((trozo, n) => {
    if (n % 2 === 0) return resto(trozo);
    const m = /^\[([^\]]+)\]\((\/[^)\s]*)\)$/.exec(trozo);
    return m ? `<a href="${esc(m[2])}">${esc(m[1])}</a>` : esc(trozo);
  }).join('');
}

function enlazarUrls(texto) {
  return enlazarInternos(texto, enlazarUrlsExternas);
}

function enlazarUrlsExternas(texto) {
  return String(texto ?? '').split(/(https?:\/\/[^\s<>"']+)/g).map((parte, i) => {
    if (i % 2 === 0) return esc(parte);
    
    // URL cortada por la IA ("https://sede.../procedimient..."): no se enlaza ni se muestra
    if (/(?:\.\.\.|…)$/.test(parte)) return 'la web oficial';
    const limpia = parte.replace(/[.,;:!?)\]]+$/, '');
    const resto = parte.slice(limpia.length);
    const seguro = enlaceSeguro(limpia);
    
    // CAMBIO AQUÍ: Si es seguro, creamos un botón bonito con Tailwind en vez de la URL cruda
    const html = seguro
      ? `<a href="${esc(seguro)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 px-2.5 py-1 mt-1 text-sm font-medium text-emerald-700 bg-emerald-100/50 border border-emerald-200 rounded-md hover:bg-emerald-100 transition-colors dark:bg-emerald-900/30 dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-900/50 break-all">🔗 Enlace oficial</a>`
      : esc(limpia);
      
    return html + esc(resto);
  }).join('');
}

function bloquePasos(valor) {
  const { intro, pasos } = pasosDeTexto(valor);
  if (pasos.length >= 2) {
    return `${intro ? `<p>${enlazarUrls(intro)}</p>` : ''}
      <ol class="taa-pasos-lista">${pasos.map((p) => `<li>${enlazarUrls(p)}</li>`).join('')}</ol>`;
  }
  const texto = (Array.isArray(valor) ? valor.join('\n') : String(valor ?? '')).trim();
  return `<p class="taa-pasos">${enlazarUrls(texto || 'Sigue las instrucciones de la web oficial.')}</p>`;
}

function listaDesdeTexto(valor) {
  if (Array.isArray(valor)) return valor.map(String).filter(Boolean);
  return String(valor ?? '').split(/\n+/).map((s) => s.trim()).filter(Boolean);
}

// Consejos: un párrafo si hay uno solo, una lista si hay varios. Admite enlaces internos [texto](/ruta/).
function bloqueConsejos(valor, slug) {
  const todas = [...listaDesdeTexto(valor), ...(CONSEJOS_EXTRA[slug] || [])];
  if (todas.length > 1) return `<ul>${todas.map((c) => `<li>${enlazarUrls(c)}</li>`).join('')}</ul>`;
  return `<p>${enlazarUrls(todas[0] ?? '')}</p>`;
}

// ---------------------------------------------------------------------------
// SEO de cada ficha
// ---------------------------------------------------------------------------
function operadorDe(urlOficial) {
  try {
    const h = new URL(urlOficial).hostname;
    if (h.endsWith('juntadeandalucia.es')) return { nombre: 'Junta de Andalucía', ambito: 'Andalucía', tipo: 'AdministrativeArea' };
    if (h.endsWith('sepe.es') || h.endsWith('sepe.gob.es')) return { nombre: 'Servicio Público de Empleo Estatal (SEPE)', ambito: 'España', tipo: 'Country' };
  } catch { /* sin URL válida */ }
  return null;
}

function titulosSEO(t, operador) {
  const base = !/andaluc/i.test(t.titulo) && operador?.nombre === 'Junta de Andalucía'
    ? `${t.titulo} en Andalucía`
    : t.titulo;
  const candidatos = [
    `${base}: requisitos y cómo solicitar | ${NOMBRE}`,
    `${base}: requisitos y cómo solicitar`,
    `${base} | ${NOMBRE}`,
    base
  ];
  const title = candidatos.find((c) => c.length <= 62) || candidatos[candidatos.length - 1];
  return { title, h1: `${base}: requisitos, plazos y cómo solicitar` };
}

// Corta en el límite de palabra: nunca devuelve más de `max` caracteres ni deja una palabra a medias
function cortarEnPalabra(texto, max) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max + 1); // +1: si justo después hay un espacio, la última palabra cabe entera
  const i = corte.lastIndexOf(' ');
  const base = i > 0 ? corte.slice(0, i) : t.slice(0, max);
  return base.replace(/[\s,;:.\-–(]+$/, '');
}

// Quita los paréntesis y su contenido (también uno sin cerrar):
// "Beca Adriano (ayuda para facilitar la permanencia...)" -> "Beca Adriano"
function tituloLimpio(titulo) {
  const original = String(titulo ?? '').replace(/\s+/g, ' ').trim();
  const limpio = original
    .replace(/\([^)]*(\)|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s,;:.\-–]+$/, '');
  return limpio || original;
}

// Palabras que no pueden quedar al final de un texto cortado (preposiciones, artículos, conjunciones...)
const PALABRAS_COLA = new Set([
  'a', 'al', 'ante', 'bajo', 'con', 'contra', 'de', 'del', 'desde', 'durante', 'en', 'entre',
  'hacia', 'hasta', 'mediante', 'para', 'por', 'segun', 'según', 'sin', 'sobre', 'tras',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo',
  'y', 'e', 'o', 'u', 'ni', 'que', 'como', 'cómo', 'su', 'sus'
]);
const RUIDO_FINAL = /[\s,;:.…\-–]+$/;

// Limpia el final de un texto cortado: quita puntuación suelta, un paréntesis sin cerrar
// y las preposiciones/artículos/conjunciones finales. No añade puntuación.
function quitarCola(texto) {
  let r = String(texto ?? '');
  for (;;) {
    r = r.replace(RUIDO_FINAL, '');
    const abiertos = (r.match(/\(/g) || []).length;
    const cerrados = (r.match(/\)/g) || []).length;
    if (abiertos > cerrados) { r = r.slice(0, r.lastIndexOf('(')); continue; }
    const m = /(?:^|\s)(\S+)$/.exec(r);
    if (m && PALABRAS_COLA.has(m[1].toLowerCase().replace(/[^a-záéíóúüñ]/g, ''))) {
      r = r.slice(0, m.index);
      continue;
    }
    return r;
  }
}

// Ajusta una descripción a `max` caracteres (por defecto 155) y la termina en punto.
// Corta en el último fin de frase dentro del límite; si no hay, en el último espacio.
// Nunca termina en "..." ni en "…", ni en coma, preposición o artículo.
function ajustarDescripcion(texto, max = 155) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  const cerrar = (s) => {
    const r = quitarCola(s);
    return r && !/[.!?]$/.test(r) ? `${r}.` : r;
  };

  const completo = cerrar(t);
  if (completo.length <= max) return completo;

  // 1) Último fin de frase dentro del límite (con un mínimo para no dejarla demasiado corta)
  const finales = [...t.matchAll(/[.!?](?=\s|$)/g)].map((m) => m.index + 1).filter((n) => n <= max && n >= 40);
  if (finales.length) return cerrar(t.slice(0, finales[finales.length - 1]));

  // 2) Último espacio, dejando un hueco para el punto final
  const limite = max - 1;
  const corte = t.slice(0, limite + 1);
  const i = corte.lastIndexOf(' ');
  const base = /\s$/.test(corte) ? corte.trimEnd() : i > 0 ? corte.slice(0, i) : t.slice(0, limite);
  return cerrar(base);
}

// Título sin sufijo de marca: es el que usan las migas de pan (máx. 60 caracteres)
function tituloBase(titulo) {
  const t = tituloLimpio(titulo);
  return t.length <= 60 ? t : quitarCola(cortarEnPalabra(t, 60));
}

// <title> de la ficha: Google trunca a ~60 caracteres.
// El sufijo " | TuAsistenteAndaluz" solo se añade si el total no supera 60.
function tituloSeo(titulo) {
  const base = tituloBase(titulo);
  const conMarca = `${base} | ${NOMBRE}`;
  return conMarca.length <= 60 ? conMarca : base;
}

// Meta description de 120-155 caracteres
function metaDescription(titulo, categoria, guia, cuantia = guia?.cuantia) {
  const limpio = tituloLimpio(titulo);
  const corto = cortarEnPalabra(limpio, 50);
  const nombre = corto.length < limpio.length ? quitarCola(corto) : corto;
  const importe = quitarCola(cortarEnPalabra(cuantia, 40));

  let d = importe
    ? `Guía completa de ${nombre}: requisitos, plazos, cuantía (${importe}) y cómo solicitarlo en Andalucía.`
    : `Guía completa de ${nombre}: requisitos, plazos, documentos y cómo solicitarlo en Andalucía.`;

  if (d.length < 120) d += ' Con enlace a la web oficial.';
  if (d.length < 120) d += ` | ${NOMBRE}`;
  return ajustarDescripcion(d, 155);
}

// ---------------------------------------------------------------------------
// Páginas
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Imágenes de vista previa (WhatsApp, Facebook, X...) — public/og/<nombre>.jpg
// - 1200x630, JPG optimizado (~30-60 KB). La web NO las carga: solo las piden las
//   redes al compartir un enlace, así que no afectan a la velocidad de la página.
// - Solo se regeneran si cambia el título, la cuantía o el estado (public/og/manifest.json).
// - Usa el navegador (Playwright) que ya tiene instalado engine/. Si no está, se usa el logo.
// ---------------------------------------------------------------------------
const OG_ANCHO = 1200;
const OG_ALTO = 630;
const OG_VERSION = 1; // súbelo si cambias el diseño, para regenerarlas todas
const OG_CALIDAD = 78;

function htmlOg({ etiqueta, titulo, chips }, logo) {
  const n = titulo.length;
  const tam = n <= 45 ? 72 : n <= 75 ? 60 : n <= 110 ? 50 : 42;
  // Misma letra que la web (Inter). Si no hay internet, se usa la del sistema.
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@700;800&display=block"><style>
  *{margin:0;padding:0;box-sizing:border-box}
  body{width:${OG_ANCHO}px;height:${OG_ALTO}px;overflow:hidden;font-family:Inter,"Segoe UI",Roboto,"Helvetica Neue",Arial,"DejaVu Sans",sans-serif;
    background:linear-gradient(135deg,#064e3b 0%,#047857 55%,#10b981 100%);color:#fff;position:relative}
  .c1{position:absolute;width:520px;height:520px;border-radius:50%;background:rgba(255,255,255,.07);right:-140px;top:-180px}
  .c2{position:absolute;width:340px;height:340px;border-radius:50%;background:rgba(255,255,255,.06);right:120px;bottom:-200px}
  .caja{position:absolute;inset:56px 64px;display:flex;flex-direction:column}
  .marca{display:flex;align-items:center;gap:18px;font-size:34px;font-weight:800;letter-spacing:-.5px}
  .marca img{width:72px;height:72px;border-radius:18px;box-shadow:0 6px 18px rgba(0,0,0,.25)}
  .marca b{color:#a7f3d0}
  .etiqueta{margin-top:44px;font-size:26px;font-weight:700;text-transform:uppercase;letter-spacing:2px;color:#a7f3d0}
  h1{margin-top:12px;font-size:${tam}px;line-height:1.12;font-weight:800;letter-spacing:-1px;
    display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;max-width:1020px}
  .chips{margin-top:auto;display:flex;gap:14px;flex-wrap:wrap}
  .chip{font-size:26px;font-weight:700;padding:12px 22px;border-radius:999px;background:rgba(255,255,255,.16);border:2px solid rgba(255,255,255,.35);
    max-width:640px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .chip.fuerte{background:#fff;color:#065f46;border-color:#fff}
  .web{position:absolute;right:64px;top:82px;font-size:24px;font-weight:700;color:#d1fae5}
  </style></head><body><div class="c1"></div><div class="c2"></div>
  <div class="caja">
    <div class="marca">${logo ? `<img src="${logo}">` : ''}<span>TuAsistente<b>Andaluz</b></span></div>
    ${etiqueta ? `<div class="etiqueta">${esc(etiqueta)}</div>` : ''}
    <h1>${esc(titulo)}</h1>
    <div class="chips">${chips.filter(Boolean).slice(0, 2).map((c, i) => `<span class="chip${i === 0 ? ' fuerte' : ''}">${esc(c)}</span>`).join('')}</div>
  </div>
  <div class="web">tuasistenteandaluz.es</div>
  </body></html>`;
}

// Código QR (SVG de ~2 KB) de cada ficha para la versión impresa.
function cargarQR() {
  for (const base of [RAIZ, path.join(RAIZ, 'engine')]) {
    try { return createRequire(path.join(base, 'package.json'))('qrcode'); } catch { /* probar el siguiente */ }
  }
  return null;
}

async function qrSvg(QR, url) {
  const svg = await QR.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
  return svg.replace('<svg ', '<svg role="img" aria-label="Código QR de esta guía" ');
}

async function generarQRs(tramites, advertencias) {
  const QR = cargarQR();
  const mapa = new Map();
  if (!QR) {
    advertencias.push('Versión impresa: falta el paquete "qrcode" (npm install qrcode). Se imprime la dirección sin QR.');
    return mapa;
  }
  for (const t of tramites) {
    mapa.set(t.slug, await qrSvg(QR, `${SITIO}/ayuda/${t.slug}/?utm_source=impreso&utm_medium=qr`));
  }
  return mapa;
}

async function abrirNavegadorOg() {
  try {
    const requerir = createRequire(path.join(RAIZ, 'engine', 'package.json'));
    const { chromium } = requerir('playwright');
    const opciones = { args: ['--no-sandbox', '--disable-dev-shm-usage'] };
    if (process.env.OG_CHROME_PATH) opciones.executablePath = process.env.OG_CHROME_PATH;
    return await chromium.launch(opciones);
  } catch (e) {
    return { error: e.message.split('\n')[0] };
  }
}

// items: [{ nombre, etiqueta, titulo, chips }]. Devuelve Map nombre -> URL absoluta (con ?v= para refrescar cachés).
async function generarImagenesOg(items, advertencias) {
  const dir = path.join(PUBLIC, 'og');
  await fs.mkdir(dir, { recursive: true });
  const rutaManifest = path.join(dir, 'manifest.json');
  const manifest = await fs.readFile(rutaManifest, 'utf8').then(JSON.parse).catch(() => ({}));
  const nuevoManifest = {};
  const urls = new Map();
  const pendientes = [];

  for (const it of items) {
    const huella = createHash('sha1').update(JSON.stringify([OG_VERSION, it.etiqueta, it.titulo, it.chips])).digest('hex').slice(0, 10);
    const archivo = path.join(dir, `${it.nombre}.jpg`);
    nuevoManifest[it.nombre] = huella;
    if (manifest[it.nombre] === huella && await existe(archivo)) {
      urls.set(it.nombre, `${SITIO}/og/${it.nombre}.jpg?v=${huella}`);
    } else {
      pendientes.push({ ...it, huella, archivo });
    }
  }

  if (pendientes.length) {
    const navegador = await abrirNavegadorOg();
    if (!navegador || navegador.error) {
      advertencias.push(`Imágenes de vista previa: no se pudo abrir el navegador (${navegador?.error ?? 'desconocido'}). Esas páginas usan el logo.`);
      for (const it of pendientes) delete nuevoManifest[it.nombre];
    } else {
      const logoBuf = await fs.readFile(path.join(PUBLIC, 'logo-taa.png')).catch(() => null);
      const logo = logoBuf ? `data:image/png;base64,${logoBuf.toString('base64')}` : null;
      const pagina = await navegador.newPage({ viewport: { width: OG_ANCHO, height: OG_ALTO } });
      let hechas = 0;
      try {
        for (const it of pendientes) {
          await pagina.setContent(htmlOg(it, logo), { waitUntil: 'networkidle', timeout: 15000 })
            .catch(() => pagina.setContent(htmlOg(it, logo), { waitUntil: 'load' }));
          await pagina.screenshot({ path: it.archivo, type: 'jpeg', quality: OG_CALIDAD });
          urls.set(it.nombre, `${SITIO}/og/${it.nombre}.jpg?v=${it.huella}`);
          hechas++;
        }
      } catch (e) {
        advertencias.push(`Imágenes de vista previa: error generando (${e.message.split('\n')[0]}).`);
        for (const it of pendientes) if (!urls.has(it.nombre)) delete nuevoManifest[it.nombre];
      } finally {
        await navegador.close();
      }
      console.log(`Imágenes de vista previa: ${hechas} nuevas o actualizadas, ${items.length - pendientes.length} sin cambios.`);
    }
  } else {
    console.log(`Imágenes de vista previa: ${items.length} sin cambios.`);
  }

  // Borra las de fichas que ya no existen, para no acumular archivos.
  for (const f of await fs.readdir(dir).catch(() => [])) {
    if (f.endsWith('.jpg') && !(f.slice(0, -4) in nuevoManifest)) await fs.rm(path.join(dir, f), { force: true });
  }
  await fs.writeFile(rutaManifest, JSON.stringify(nuevoManifest, null, 1), 'utf8');
  return urls;
}

// ---------------------------------------------------------------------------
// Test "¿Qué ayudas me corresponden?"
// Los datos de cada ficha (perfil) los pone engine/src/etiquetar-perfiles.js.
// El filtrado se hace en el navegador: las respuestas no salen del dispositivo.
// ---------------------------------------------------------------------------
const RUTA_TEST = 'que-ayudas-me-corresponden';

function datosTest(tramites, ahora) {
  return tramites
    .filter((t) => t.perfil)
    .map((t) => {
      const ef = calcularEstado(t, ahora);
      return {
        s: t.slug,
        t: tituloBase(t.titulo),
        c: t.cuantia || null,
        e: ef.estado,
        el: ef.etiqueta,
        p: t.perfil
      };
    });
}

const SCRIPT_TEST = `<script>
(function () {
  var datos = JSON.parse(document.getElementById('taa-test-datos').textContent);
  var form = document.getElementById('taa-test-form');
  var res = document.getElementById('taa-test-resultados');
  var bloqueFn = document.getElementById('taa-test-fn');
  var ORDEN = { 'Abierto': 0, 'Próximamente': 1, 'Desconocido': 2, 'Cerrado': 3 };
  var CLASE = { 'Abierto': 'abierto', 'Próximamente': 'proximo', 'Cerrado': 'cerrado', 'Desconocido': 'desconocido' };
  var MOTIVO = { hijos: 'tienes hijos a tu cargo', familia_numerosa: 'sois familia numerosa', discapacidad: 'hay una discapacidad reconocida',
    alquiler: 'vives de alquiler', ingresos_bajos: 'tu hogar tiene ingresos bajos' };
  var SIT = { desempleado: 'estás en paro', trabajador: 'trabajas', autonomo: 'eres autónomo o tienes empresa', estudiante: 'estudias', jubilado: 'eres pensionista' };
  var PEND = { hijos: 'tienes hijos a tu cargo', familia_numerosa: 'sois familia numerosa', discapacidad: 'hay una discapacidad reconocida (33 % o más)',
    alquiler: 'vives de alquiler', ingresos_bajos: 'tus ingresos están por debajo del límite' };

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function valor(nombre) { var el = form.querySelector('input[name="' + nombre + '"]:checked'); return el ? el.value : ''; }

  form.addEventListener('change', function () {
    bloqueFn.hidden = valor('hijos') !== 'si';
  });

  // Si la ayuda tiene varias vías de acceso (p. ej. jubilación O invalidez), encaja si cumple alguna:
  // se queda con la vía que mejor encaja (más motivos, menos pendientes).
  function encaja(p, r) {
    if (p.alternativas && p.alternativas.length) {
      var mejor = null;
      p.alternativas.forEach(function (v) {
        var m = encajaVia({ edad_min: v.edad_min, edad_max: v.edad_max, situacion: v.situacion, requiere: v.requiere, para_empresas: p.para_empresas }, r);
        if (m && (!mejor || (m.motivos.length - m.pendientes.length) > (mejor.motivos.length - mejor.pendientes.length))) mejor = m;
      });
      return mejor;
    }
    return encajaVia(p, r);
  }

  // Devuelve null si NO encaja. Si encaja: motivos (lo que cumple seguro) y pendientes
  // (requisitos que no ha contestado y tendría que comprobar).
  function encajaVia(p, r) {
    var motivos = [], pendientes = [];
    if (r.edad !== null) {
      if (p.edad_min != null && r.edad < p.edad_min) return null;
      if (p.edad_max != null && r.edad > p.edad_max) return null;
      if (p.edad_min != null || p.edad_max != null) motivos.push('tienes ' + r.edad + ' años');
    } else if (p.edad_min != null || p.edad_max != null) {
      pendientes.push(p.edad_min != null && p.edad_max != null ? 'tienes entre ' + p.edad_min + ' y ' + p.edad_max + ' años'
        : p.edad_min != null ? 'tienes ' + p.edad_min + ' años o más' : 'tienes ' + p.edad_max + ' años o menos');
    }
    if (p.para_empresas && r.situacion !== 'autonomo') return null;
    // "Otra" significa que no está en ninguna de esas situaciones: descarta las que piden una concreta.
    if (p.situacion && p.situacion.length && r.situacion) {
      if (p.situacion.indexOf(r.situacion) === -1) return null;
      motivos.push(SIT[r.situacion]);
    } else if (p.situacion && p.situacion.length) {
      pendientes.push(p.situacion.map(function (x) { return SIT[x]; }).join(' o '));
    }
    var req = p.requiere || [];
    for (var i = 0; i < req.length; i++) {
      var resp = r[req[i]];
      if (resp === 'no') return null;
      if (resp === 'si') motivos.push(MOTIVO[req[i]]);
      else pendientes.push(PEND[req[i]]);
    }
    return { motivos: motivos, pendientes: pendientes };
  }

  function tarjeta(d, m) {
    var por = m.motivos.length ? '<p class="taa-test-por">✅ Encaja porque ' + esc(m.motivos.join(', ')) + '.</p>' : '';
    if (m.pendientes.length) por += '<p class="taa-test-por">❓ Solo si ' + esc(m.pendientes.join(', ')) + '.</p>';
    if (m.solo) por += '<p class="taa-test-por">ℹ️ Es solo para: ' + esc(m.solo) + '.</p>';
    return '<a class="taa-test-item" href="/ayuda/' + encodeURIComponent(d.s) + '/">' +
      '<span class="taa-test-item-tit">' + esc(d.t) + '</span>' +
      '<span class="taa-test-item-meta">' +
        '<span class="taa-badge taa-badge--' + (CLASE[d.e] || 'desconocido') + '">' + esc(d.el) + '</span>' +
        (d.c ? '<span class="taa-chip taa-chip--cuantia">' + esc(d.c) + '</span>' : '') +
      '</span>' + por + '</a>';
  }

  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var edadTxt = form.querySelector('#taa-test-edad').value.trim();
    var edad = edadTxt === '' ? null : parseInt(edadTxt, 10);
    if (edad !== null && (isNaN(edad) || edad < 0 || edad > 120)) edad = null;
    var r = {
      edad: edad,
      situacion: valor('situacion'),
      hijos: valor('hijos'),
      familia_numerosa: valor('hijos') === 'no' ? 'no' : valor('familia_numerosa'),
      discapacidad: valor('discapacidad'),
      alquiler: valor('alquiler'),
      ingresos_bajos: valor('ingresos_bajos')
    };

    var ayudas = [], generales = [], tramites = [], especiales = [];
    datos.forEach(function (d) {
      var m = encaja(d.p, r);
      if (m === null) return;
      var item = { d: d, m: m, peso: m.motivos.length - m.pendientes.length };
      if (d.p.colectivo_especifico) especiales.push(item);
      else if (d.p.tipo === 'tramite') tramites.push(item);
      // En la lista principal solo lo que encaja por algo que ha contestado.
      else if (m.motivos.length) ayudas.push(item);
      else generales.push(item);
    });
    var ordenar = function (a, b) {
      return (ORDEN[a.d.e] - ORDEN[b.d.e]) || (b.peso - a.peso) || a.d.t.localeCompare(b.d.t, 'es');
    };
    ayudas.sort(ordenar); generales.sort(ordenar); tramites.sort(ordenar); especiales.sort(ordenar);

    var abiertas = ayudas.filter(function (x) { return x.d.e === 'Abierto' || x.d.e === 'Próximamente'; }).length;
    var html = '<h2 tabindex="-1" id="taa-test-titulo-res">' + (ayudas.length
      ? 'Puede que te correspondan ' + ayudas.length + (ayudas.length === 1 ? ' ayuda' : ' ayudas')
      : 'No hemos encontrado ayudas que encajen con tus respuestas') + '</h2>';
    if (ayudas.length) {
      html += '<p class="taa-test-resumen">' + (abiertas ? abiertas + ' con el plazo abierto o a punto de abrir. ' : '') +
        'Entra en cada una para ver los requisitos completos: aquí solo comprobamos los principales.</p>';
      html += '<div class="taa-test-lista">' + ayudas.map(function (x) { return tarjeta(x.d, x.m); }).join('') + '</div>';
    } else {
      html += '<p class="taa-test-resumen">Prueba a marcar «Prefiero no decirlo» en alguna pregunta, o mira todas las ayudas en la <a href="/">página de inicio</a>.</p>';
    }
    if (generales.length) {
      html += '<details class="taa-test-mas"><summary>Otras ayudas generales que podrían interesarte (' + generales.length + ')</summary>' +
        '<div class="taa-test-lista">' + generales.map(function (x) { return tarjeta(x.d, x.m); }).join('') + '</div></details>';
    }
    if (tramites.length) {
      html += '<details class="taa-test-mas"><summary>Trámites que también te pueden servir (' + tramites.length + ')</summary>' +
        '<div class="taa-test-lista">' + tramites.map(function (x) { return tarjeta(x.d, x.m); }).join('') + '</div></details>';
    }
    if (especiales.length) {
      html += '<details class="taa-test-mas"><summary>Ayudas para situaciones concretas (' + especiales.length + ')</summary>' +
        '<div class="taa-test-lista">' + especiales.map(function (x) {
          return tarjeta(x.d, { motivos: x.m.motivos, pendientes: x.m.pendientes, solo: x.d.p.colectivo_especifico });
        }).join('') + '</div></details>';
    }
    html += '<p class="taa-test-aviso">Este test es orientativo. Que una ayuda aparezca aquí no garantiza que te la concedan: comprueba siempre los requisitos en la web oficial.</p>';
    html += '<p><button type="button" class="taa-test-otra" id="taa-test-repetir">Volver a empezar</button></p>';
    res.innerHTML = html;
    res.hidden = false;
    document.getElementById('taa-test-compartir').hidden = false;
    var t = document.getElementById('taa-test-titulo-res');
    t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    t.focus({ preventScroll: true });
    document.getElementById('taa-test-repetir').onclick = function () {
      form.reset(); bloqueFn.hidden = true; res.hidden = true;
      document.getElementById('taa-test-compartir').hidden = true;
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
  });
})();
</script>`;

// Bloque para compartir el test (mismos botones que en las fichas).
function bloqueCompartirTest(url) {
  const enlace = `${url}?utm_source=whatsapp&utm_medium=compartir_test`;
  const texto = `Mira este test gratis: en 1 minuto te dice a qué ayudas de la Junta y del SEPE puedes tener derecho 👉 ${enlace}`;
  return `<div class="taa-compartir taa-compartir-test">
        <p class="taa-compartir-pregunta">¿Conoces a alguien que podría tener derecho a alguna ayuda? Pásale el test:</p>
        <div class="taa-compartir-botones">
          <a class="taa-compartir-wa" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 01-12.3 7.5L3 21l2-5.5A8.4 8.4 0 1121 11.5z"/></svg>Compartir por WhatsApp</a>
          <button type="button" class="taa-compartir-copiar" data-url="${esc(url)}">Copiar enlace</button>
        </div>
      </div>`;
}

function pregunta(nombre, texto, opciones, ayuda = '') {
  return `<fieldset class="taa-test-pregunta">
      <legend>${esc(texto)}</legend>
      ${ayuda ? `<p class="taa-test-ayuda">${esc(ayuda)}</p>` : ''}
      <div class="taa-test-opciones">
        ${opciones.map(([v, etiqueta]) => `<label class="taa-test-op"><input type="radio" name="${nombre}" value="${v}"><span>${esc(etiqueta)}</span></label>`).join('\n        ')}
      </div>
    </fieldset>`;
}

const SI_NO = [['si', 'Sí'], ['no', 'No'], ['', 'Prefiero no decirlo']];

function paginaTest(tramites, ctx) {
  const { ahora, categorias, hayPrivacidad } = ctx;
  const url = `${SITIO}/${RUTA_TEST}/`;
  const datos = datosTest(tramites, ahora);
  const titulo = '¿Qué ayudas me corresponden? Test gratis | TuAsistenteAndaluz';
  const descripcion = 'Responde 6 preguntas rápidas y descubre qué ayudas, becas y prestaciones de la Junta de Andalucía y del SEPE te pueden corresponder. Gratis y anónimo.';
  const jsonld = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: '¿Qué ayudas me corresponden?',
    description: descripcion,
    url,
    inLanguage: 'es',
    publisher: { '@type': 'Organization', name: NOMBRE, url: SITIO }
  };
  // El JSON va dentro de <script type="application/json">: se escapa "<" para que no pueda cerrar la etiqueta.
  const json = JSON.stringify(datos).replace(/</g, '\\u003c');

  const cuerpo = `<main class="taa-main">
  <nav class="taa-migas" aria-label="Migas de pan">
    <ol>
      <li><a href="/">Inicio</a></li>
      <li aria-current="page">¿Qué ayudas me corresponden?</li>
    </ol>
  </nav>
  <article class="taa-ficha taa-test">
    <header>
      <h1>¿Qué ayudas me corresponden?</h1>
      <p class="taa-test-intro">Responde estas preguntas y te enseñamos las ayudas que encajan contigo. Si no quieres contestar alguna, déjala en blanco.</p>
      <p class="taa-test-privado">🔒 Es anónimo: tus respuestas no se envían a ningún sitio, se quedan en tu dispositivo.</p>
    </header>
    <form id="taa-test-form" class="taa-test-form" novalidate>
      <fieldset class="taa-test-pregunta">
        <legend><label for="taa-test-edad">1. ¿Cuántos años tienes?</label></legend>
        <input id="taa-test-edad" class="taa-test-edad" type="number" inputmode="numeric" min="0" max="120" placeholder="Ej.: 34">
      </fieldset>
      ${pregunta('situacion', '2. ¿Cuál es tu situación ahora mismo?', [
        ['desempleado', 'Estoy en paro'], ['trabajador', 'Trabajo por cuenta ajena'], ['autonomo', 'Soy autónomo o tengo empresa'],
        ['estudiante', 'Estudio'], ['jubilado', 'Soy jubilado o pensionista'], ['otra', 'Otra']
      ])}
      ${pregunta('hijos', '3. ¿Tienes hijos o menores a tu cargo?', SI_NO)}
      <div id="taa-test-fn" hidden>
      ${pregunta('familia_numerosa', '3b. ¿Tenéis el título de familia numerosa?', SI_NO)}
      </div>
      ${pregunta('discapacidad', '4. ¿Tienes tú, o alguien a tu cargo, una discapacidad reconocida?', SI_NO, 'Del 33 % o más.')}
      ${pregunta('alquiler', '5. ¿Vives de alquiler?', SI_NO)}
      ${pregunta('ingresos_bajos', '6. ¿Los ingresos de tu hogar son bajos o no tenéis ingresos?', [['si', 'Sí'], ['no', 'No'], ['', 'No lo sé']], 'Muchas ayudas tienen un límite de ingresos. Si dudas, marca «No lo sé».')}
      <button type="submit" class="taa-test-enviar">Ver mis ayudas</button>
    </form>
    <section id="taa-test-resultados" class="taa-test-resultados" aria-live="polite" hidden></section>
    <div id="taa-test-compartir" hidden>
      ${bloqueCompartirTest(url)}
    </div>
  </article>
  <script type="application/json" id="taa-test-datos">${json}</script>
</main>`;

  return pagina({
    head: cabeza({ titulo, descripcion, canonico: url, tipoOg: 'website', jsonld, imagen: ctx.og?.get('test') }),
    cuerpo, categorias, hayPrivacidad, scriptsExtra: SCRIPT_TEST + SCRIPT_COMPARTIR
  });
}

// ---------------------------------------------------------------------------
// Preguntas frecuentes de cada ficha (visibles + datos estructurados FAQPage).
// Se construyen con la misma información de la guía: no se inventa nada.
// ---------------------------------------------------------------------------
function preguntasFrecuentes(t, ahora) {
  const g = t.guia;
  if (!g) return [];
  const nombre = tituloBase(t.titulo);
  const faq = [];
  if (g.que_es) faq.push([`¿Qué es ${nombre}?`, recortar(g.que_es, 480)]);
  const req = listaDesdeTexto(g.requisitos);
  if (req.length) faq.push([`¿Quién puede pedir ${nombre}?`, recortar(req.slice(0, 5).map((x) => x.replace(/[.;:]\s*$/, '')).join('. ') + '.', 480)]);
  if (t.cuantia) faq.push([`¿Cuánto se cobra con ${nombre}?`, recortar(t.cuantia, 480)]);
  const ef = calcularEstado(t, ahora);
  const plazo = [ef.etiqueta + '.', g.plazos].filter(Boolean).join(' ');
  faq.push([`¿Cuál es el plazo para solicitar ${nombre}?`, recortar(plazo, 480)]);
  const { pasos, intro } = pasosDeTexto(g.como_solicitar);
  const como = pasos.length >= 2
    ? pasos.slice(0, 4).map((p, i) => `${i + 1}) ${p}`).join(' ')
    : (intro || (Array.isArray(g.como_solicitar) ? g.como_solicitar.join(' ') : g.como_solicitar));
  if (como) faq.push([`¿Cómo se solicita ${nombre}?`, recortar(como, 480)]);
  // En las preguntas frecuentes (y en su JSON-LD) no se muestran direcciones largas: el botón oficial ya está en la ficha
  const sinUrls = (r) => String(r)
    .replace(/(\b(?:en|a|desde|de)\s+)\(?https?:\/\/[^\s)]*[^\s).,;:]\)?/gi, '$1la web oficial')
    .replace(/\s*\(?\bhttps?:\/\/[^\s)]*[^\s).,;:]\)?/g, '')
    .replace(/\s*:\s*(?=[.;)]|$)/g, '')
    .replace(/:\s*\./g, '.')
    .replace(/\s+([.,;])/g, '$1')
    .trim();
  return faq.map(([p, r]) => [p, sinUrls(r)]).filter(([, r]) => r && r.length > 3);
}

function bloqueFaq(faq) {
  if (!faq.length) return '';
  return `<section class="taa-faq">
    <h2>Preguntas frecuentes</h2>
    ${faq.map(([q, r]) => `<details class="taa-faq-item"><summary>${esc(q)}</summary><p>${esc(r)}</p></details>`).join('\n    ')}
  </section>`;
}

// Botones para compartir una ficha (WhatsApp + copiar enlace).
// El enlace lleva utm_source=whatsapp para ver en Analytics cuántas visitas llegan así.
function bloqueCompartir(t, url, pregunta, intro = 'Mira esta ayuda, te puede interesar:') {
  const enlace = `${url}?utm_source=whatsapp&utm_medium=compartir`;
  const texto = `${intro} ${t.titulo}\n${enlace}`;
  return `<div class="taa-compartir">
      ${pregunta ? `<p class="taa-compartir-pregunta">${esc(pregunta)}</p>` : ''}
      <div class="taa-compartir-botones">
        <a class="taa-compartir-wa" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 11.5a8.4 8.4 0 01-12.3 7.5L3 21l2-5.5A8.4 8.4 0 1121 11.5z"/></svg>Compartir por WhatsApp</a>
        <button type="button" class="taa-compartir-copiar" data-url="${esc(url)}">Copiar enlace</button>
        ${pregunta ? '<button type="button" class="taa-compartir-imprimir" onclick="window.print()">Imprimir o guardar en PDF</button>' : ''}
      </div>
    </div>`;
}

// Pie que solo sale al imprimir: dirección de la ficha + código QR para volver a la web.
function pieImpresion(url, qr) {
  return `<div class="taa-solo-imprimir taa-imprimir-pie">
      ${qr ? `<div class="taa-imprimir-qr">${qr}</div>` : ''}
      <div>
        <p><strong>Guía completa y actualizada:</strong><br>${esc(url.replace(/^https?:\/\//, ''))}</p>
        <p>Escanea el código con la cámara del móvil para ver la guía, comprobar si ha cambiado algo y hacer el test «¿Qué ayudas me corresponden?».</p>
        <p class="taa-imprimir-aviso">${NOMBRE} es un servicio independiente, no vinculado a la Junta de Andalucía ni al SEPE. Comprueba siempre los datos en la web oficial.</p>
      </div>
    </div>`;
}

// Script del botón "Copiar enlace" (uno por página).
const SCRIPT_COMPARTIR = `<script>
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('.taa-compartir-copiar');
  if (!b) return;
  var hecho = function (txt) { var o = 'Copiar enlace'; b.textContent = txt; setTimeout(function () { b.textContent = o; }, 2500); };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(b.getAttribute('data-url')).then(function () { hecho('¡Enlace copiado!'); }, function () { hecho('Copia el enlace de la barra de arriba'); });
  } else { hecho('Copia el enlace de la barra de arriba'); }
});
var cerradas = [];
window.addEventListener('beforeprint', function () {
  cerradas = [].slice.call(document.querySelectorAll('details:not([open])'));
  cerradas.forEach(function (d) { d.open = true; });
});
window.addEventListener('afterprint', function () {
  cerradas.forEach(function (d) { d.open = false; });
  cerradas = [];
});
</script>`;

function paginaFicha(t, ctx) {
  const { ahora, categorias, hayPrivacidad, porCategoria } = ctx;
  const url = `${SITIO}/ayuda/${t.slug}/`;
  const oficial = enlaceSeguro(t.url_oficial);
  const operador = operadorDe(t.url_oficial);
  const seoManual = SEO_MANUAL[t.slug];
  const { h1: h1Auto } = titulosSEO(t, operador);
  const h1 = seoManual?.h1 ?? h1Auto; // el h1 mantiene el título completo
  const cat = ctx.categoriaDe(t);
  const tituloMigas = tituloBase(t.titulo); // migas de pan: título sin sufijo
  const title = seoManual?.title ?? tituloSeo(t.titulo);
  ctx.titulos?.push({ slug: t.slug, title });
  const descripcion = seoManual?.description ?? metaDescription(t.titulo, cat.nombre, t.guia, t.cuantia);
  const g = t.guia;

  const comprobado = fechaLarga(t.revisado_en || t.actualizado_en);
  const modificado = fechaISO(t.actualizado_en || t.revisado_en);

  const faq = preguntasFrecuentes(t, ahora);
  const requisitos = listaDesdeTexto(g?.requisitos);
  const fuentes = [oficial, ...t.fuentes_extra.map(enlaceSeguro)].filter(Boolean);
  const fuentesUnicas = [...new Set(fuentes)];

  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#articulo`,
        headline: title,
        description: descripcion,
        inLanguage: 'es',
        ...(fechaISO(t.created_at) ? { datePublished: fechaISO(t.created_at) } : {}),
        ...(modificado ? { dateModified: modificado } : {}),
        mainEntityOfPage: url,
        author: { '@type': 'Organization', name: NOMBRE, url: SITIO },
        publisher: { '@type': 'Organization', name: NOMBRE, url: SITIO, logo: { '@type': 'ImageObject', url: `${SITIO}/logo-taa.png` } },
        about: { '@id': `${url}#servicio` }
      },
      {
        '@type': 'GovernmentService',
        '@id': `${url}#servicio`,
        name: t.titulo,
        serviceType: cat.nombre,
        ...(operador ? {
          areaServed: { '@type': operador.tipo, name: operador.ambito },
          serviceOperator: { '@type': 'GovernmentOrganization', name: operador.nombre }
        } : {}),
        ...(oficial ? { url: oficial } : {})
      },
      ...(faq.length ? [{
        '@type': 'FAQPage',
        '@id': `${url}#preguntas`,
        mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } }))
      }] : []),
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITIO}/` },
          { '@type': 'ListItem', position: 2, name: cat.nombre, item: `${SITIO}/categoria/${cat.slug}/` },
          { '@type': 'ListItem', position: 3, name: tituloMigas, item: url }
        ]
      }
    ]
  };

  const relacionadas = (porCategoria.get(cat.slug) || []).filter((x) => x.slug !== t.slug).slice(0, 5);

  const etiquetas = [
    `<span class="taa-chip">${esc(cat.nombre)}</span>`,
    t.cuantia ? `<span class="taa-chip taa-chip--cuantia">${esc(t.cuantia)}</span>` : '',
    insigniaEstado(t, ahora),
    t.destacado ? '<span class="taa-chip taa-chip--destacado">Destacado</span>' : ''
  ].filter(Boolean).join('\n      ');

  let resumenHtml = '';
  if (t.slug.includes('familia-numerosa') || t.titulo.toLowerCase().includes('familia numerosa')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Cuándo renovar:</strong> En los 3 meses antes de que caduque.</li>
        <li style="margin-bottom: 0.5rem;"><strong>Papeles básicos:</strong> DNI de todos, Libro de Familia y Certificado de Empadronamiento.</li>
        <li><strong>Cómo pedir cita:</strong> Online con certificado digital o presencial en tu Delegación.</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://www.juntadeandalucia.es/servicios/sede/tramites/procedimientos/detalle/7.html" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Pedir Cita Previa en la Junta 🔗
        </a>
      </div>
    </div>`;
  } else if (t.slug.includes('tarjeta-sanitaria')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Primera vez:</strong> Presencial en tu Centro de Salud (con DNI, libro de familia y empadronamiento).</li>
        <li style="margin-bottom: 0.5rem;"><strong>Renovación o pérdida:</strong> Online con Cl@ve o certificado digital.</li>
        <li><strong>Tarjeta virtual:</strong> Descarga la app Salud Andalucía (solo si tienes Cl@ve).</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://www.juntadeandalucia.es/servicios/sede/tramites/procedimientos/detalle/7.html" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Ir al trámite oficial 🔗
        </a>
      </div>
    </div>`;
  } else if (t.slug.includes('exencion-impuesto-matriculacion')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Para qué sirve:</strong> Evitar pagar el Impuesto de Matriculación (o pagar menos) al comprar un coche.</li>
        <li style="margin-bottom: 0.5rem;"><strong>Cuándo pedirlo:</strong> Siempre ANTES de matricular el vehículo.</li>
        <li><strong>Quién lo tramita:</strong> Es de la Agencia Tributaria (Hacienda), no de la Junta.</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://sede.agenciatributaria.gob.es/Sede/procedimientoini/GZ17.shtml" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Ir a la Agencia Tributaria 🔗
        </a>
      </div>
    </div>`;
  } else if (t.slug.includes('subsidio-cotizacion-insuficiente')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Para quién es:</strong> Si has trabajado entre 3 meses (90 días) y menos de 1 año.</li>
        <li style="margin-bottom: 0.5rem;"><strong>Cuánto se cobra:</strong> Unos 570€ al mes los primeros 6 meses.</li>
        <li><strong>Plazo:</strong> Tienes 6 meses desde que te quedaste en paro para pedirlo.</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo/subsidio-cotizaciones-insuficientes-he-trabajado-menos-de-un-anyo.html" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Ir a la Web del SEPE 🔗
        </a>
      </div>
    </div>`;
  } else if (t.slug.includes('complemento-apoyo-empleo')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Para qué sirve:</strong> Para seguir cobrando el paro o el subsidio mientras trabajas.</li>
        <li style="margin-bottom: 0.5rem;"><strong>Cuándo pedirlo:</strong> En los 15 días hábiles siguientes a empezar el nuevo trabajo.</li>
        <li><strong>Cuánto se cobra:</strong> Tu sueldo + la parte proporcional de tu paro.</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://www.sepe.es/HomeSepe/es/prestaciones-desempleo/complemento-de-apoyo-empleo.html" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Ir a la Web del SEPE 🔗
        </a>
      </div>
    </div>`;
  } else if (t.slug.includes('bono-social-electrico')) {
    resumenHtml = `
    <div style="background: #ecfdf5; border-left: 4px solid #10b981; padding: 1.5rem; border-radius: 0.75rem; margin-top: 2rem; margin-bottom: 2rem; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
      <h2 style="margin-top: 0; color: #065f46; font-size: 1.25rem; display: flex; align-items: center; gap: 0.5rem;">⚡ Resumen rápido: Lo que necesitas saber</h2>
      <ul style="margin-bottom: 0; padding-left: 1.2rem; color: #064e3b;">
        <li style="margin-bottom: 0.5rem;"><strong>Cuánto descuentan:</strong> Hasta un 57,5% de la factura de la luz.</li>
        <li style="margin-bottom: 0.5rem;"><strong>Requisito clave:</strong> Tienes que estar en la tarifa regulada (PVPC), no en el mercado libre.</li>
        <li><strong>Quién lo pide:</strong> Familias numerosas, quien cobra el IMV, la pensión mínima o tiene rentas bajas.</li>
      </ul>
      <div style="margin-top: 1.2rem;">
        <a href="https://www.miteco.gob.es/es/energia/pobreza-energetica/pe-001.html" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; justify-content: center; background-color: #10b981; color: white; font-weight: bold; padding: 0.75rem 1.5rem; border-radius: 0.5rem; text-decoration: none; transition: background-color 0.2s;">
          Más información oficial 🔗
        </a>
      </div>
    </div>`;
  } else if (RESUMENES_RAPIDOS[t.slug]) {
    resumenHtml = resumenRapido(RESUMENES_RAPIDOS[t.slug]);
  }

  const secciones = g ? `
  <section>
    <h2>¿En qué consiste?</h2>
    <p>${enlazarUrls(g.que_es)}</p>
  </section>
  ${requisitos.length ? `<section>
    <h2>Requisitos principales</h2>
    <ul>${requisitos.map((r) => `<li>${enlazarUrls(r)}</li>`).join('')}</ul>
  </section>` : ''}
  <section>
    <h2>Plazos</h2>
    <p>${enlazarUrls(g.plazos || 'Consulta los plazos exactos en la web oficial.')}</p>
  </section>
  ${g.consejos || CONSEJOS_EXTRA[t.slug] ? `<section>
    <h2>💡 Consejos y avisos importantes</h2>
    ${bloqueConsejos(g.consejos, t.slug)}
  </section>` : ''}
  <section>
    <h2>Cómo solicitarlo paso a paso</h2>
    ${bloquePasos(g.como_solicitar)}
  </section>` : `
  <section>
    <h2>Información</h2>
    <p>Todavía no tenemos la guía de este trámite. Consulta los datos completos en la web oficial.</p>
  </section>`;

  const cuerpo = `<main class="taa-main">
  <nav class="taa-migas" aria-label="Migas de pan">
    <ol>
      <li><a href="/">Inicio</a></li>
      <li><a href="/categoria/${cat.slug}/">${esc(cat.nombre)}</a></li>
      <li aria-current="page">${esc(tituloMigas)}</li>
    </ol>
  </nav>
  <article class="taa-ficha">
    <header>
      <h1>${esc(h1)}</h1>
      <div class="taa-etiquetas">
      ${etiquetas}
      </div>
      ${bloqueCompartir(t, url)}
    </header>
    <div class="taa-aviso" role="note"><strong>Aviso importante:</strong> esta es una guía orientativa basada en fuentes públicas. Los requisitos o el método de solicitud pueden haber cambiado. Comprueba siempre los datos en la web oficial antes de presentar tu solicitud.</div>
    ${resumenHtml}
    ${secciones}
    ${bloqueFaq(faq)}
    ${oficial ? `<p class="taa-cta"><a class="taa-boton" href="${esc(oficial)}" target="_blank" rel="noopener noreferrer">Ver en la web oficial</a></p>` : ''}
    ${bloqueCompartir(t, url, '¿Conoces a alguien a quien le pueda servir? Pásaselo:')}
    ${pieImpresion(url, ctx.qr?.get(t.slug))}
    <footer class="taa-meta">
      ${comprobado ? `<p>Última comprobación con la fuente oficial: <time datetime="${esc(modificado || '')}">${esc(comprobado)}</time>.</p>` : ''}
      ${fuentesUnicas.length ? `<p>Fuentes: ${fuentesUnicas.map((f) => `<a href="${esc(f)}" target="_blank" rel="noopener noreferrer">${esc(new URL(f).hostname)}</a>`).join(', ')}.</p>` : ''}
      <p>${NOMBRE} es un servicio independiente: no tramitamos solicitudes ni estamos vinculados a la administración.</p>
    </footer>
  </article>
  ${relacionadas.length ? `<aside class="taa-relacionadas">
    <h2>Otras ayudas y trámites de ${esc(cat.nombre)}</h2>
    <ul>${relacionadas.map((x) => `<li><a href="/ayuda/${x.slug}/">${esc(x.titulo)}</a></li>`).join('')}</ul>
    <p><a href="/categoria/${cat.slug}/">Ver todas las de ${esc(cat.nombre)}</a></p>
  </aside>` : ''}
</main>`;

  return pagina({
    head: cabeza({ titulo: title, descripcion, canonico: url, tarjetaTw: 'summary_large_image', jsonld, imagen: ctx.og?.get(`ayuda-${t.slug}`) }),
    cuerpo, categorias, hayPrivacidad, scriptsExtra: scriptEstado() + SCRIPT_COMPARTIR
  });
}

function paginaCategoria(cat, lista, ctx) {
  const { ahora, categorias, hayPrivacidad } = ctx;
  const url = `${SITIO}/categoria/${cat.slug}/`;
  const info = INFO_CATEGORIAS[cat.slug] || {
    h1: `Ayudas y trámites de ${cat.nombre} en Andalucía`,
    intro: `Ayudas y trámites de ${cat.nombre} en Andalucía explicados de forma sencilla, con los requisitos, los plazos y los pasos para solicitarlos.`
  };
  const descripcion = recortar(`${info.intro} ${lista.length} fichas con requisitos, plazos y cómo solicitar.`, 158);

  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${url}#pagina`,
        name: info.h1,
        description: descripcion,
        inLanguage: 'es',
        url,
        isPartOf: { '@type': 'WebSite', name: NOMBRE, url: SITIO }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${SITIO}/` },
          { '@type': 'ListItem', position: 2, name: cat.nombre, item: url }
        ]
      }
    ]
  };

  const tarjetas = lista.map((t) => `<li class="taa-tarjeta">
      <h2><a href="/ayuda/${t.slug}/">${esc(t.titulo)}</a></h2>
      <div class="taa-etiquetas">${t.cuantia ? `<span class="taa-chip taa-chip--cuantia">${esc(t.cuantia)}</span>` : ''}${insigniaEstado(t, ahora)}</div>
      ${t.guia?.que_es ? `<p>${esc(recortar(t.guia.que_es, 170))}</p>` : ''}
      <p><a href="/ayuda/${t.slug}/">Ver requisitos y cómo solicitarla</a></p>
    </li>`).join('\n    ');

  const otras = categorias.filter((c) => c.slug !== cat.slug)
    .map((c) => `<a href="/categoria/${c.slug}/">${esc(c.nombre)}</a>`).join(' · ');

  const cuerpo = `<main class="taa-main">
  <nav class="taa-migas" aria-label="Migas de pan">
    <ol><li><a href="/">Inicio</a></li><li aria-current="page">${esc(cat.nombre)}</li></ol>
  </nav>
  <h1 class="taa-h1">${esc(info.h1)}</h1>
  <p class="taa-intro">${esc(info.intro)}</p>
  <ul class="taa-lista-tarjetas">
    ${tarjetas}
  </ul>
  <p class="taa-otras">Otras categorías: ${otras}</p>
</main>`;

  return pagina({
    head: cabeza({ titulo: `${info.h1} | ${NOMBRE}`.length <= 62 ? `${info.h1} | ${NOMBRE}` : info.h1, descripcion, canonico: url, tipoOg: 'website', jsonld }),
    cuerpo, categorias, hayPrivacidad, scriptsExtra: scriptEstado()
  });
}

function bloqueEnlacesHome(categorias, porCategoria) {
  const grupos = categorias.map((c) => {
    const lista = porCategoria.get(c.slug) || [];
    return `    <div>
      <h3><a href="/categoria/${c.slug}/">${esc(c.nombre)}</a></h3>
      <ul>${lista.map((t) => `<li><a href="/ayuda/${t.slug}/">${esc(t.titulo)}</a></li>`).join('')}</ul>
    </div>`;
  }).join('\n');
  return `<section class="taa-enlaces" aria-labelledby="taa-enlaces-titulo">
  <h2 id="taa-enlaces-titulo">Todas las ayudas y trámites</h2>
  <div class="taa-enlaces-rejilla">
${grupos}
  </div>
</section>`;
}

async function actualizarHome(bloque) {
  const ruta = path.join(PUBLIC, 'index.html');
  const html = await fs.readFile(ruta, 'utf8');
  const re = /<!-- TAA:ENLACES -->[\s\S]*?<!-- \/TAA:ENLACES -->/;
  if (!re.test(html)) return false;
  const nuevo = html.replace(re, () => `<!-- TAA:ENLACES -->\n${bloque}\n<!-- /TAA:ENLACES -->`);
  if (nuevo !== html) await fs.writeFile(ruta, nuevo, 'utf8');
  return true;
}

// Guías escritas a mano (public/guia-*.html): el generador les añade, entre marcadores
// <!-- TAA:... -->, los botones de compartir (arriba y abajo), el pie de impresión con QR,
// las redes sociales del pie y el script de "Copiar enlace". El resto de la guía no se toca.
async function actualizarGuias(advertencias) {
  const QR = cargarQR();
  const hechas = [];
  for (const f of PAGINAS_GUIAS) {
    const ruta = path.join(PUBLIC, f);
    const html = await fs.readFile(ruta, 'utf8').catch(() => null);
    if (!html) continue;
    const url = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] || `${SITIO}/${f}`;
    const titulo = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] || '').replace(/<[^>]+>/g, '').trim();
    const intro = 'Mira esta guía, te puede servir:';
    const qr = QR ? await qrSvg(QR, `${url}?utm_source=impreso&utm_medium=qr`) : '';
    const bloques = [
      // [marcador, contenido, ancla donde se inserta la primera vez, ¿antes o después de la ancla?]
      // Arriba: después del párrafo de introducción (o del título, si no lo hay)
      ['COMPARTIR-ARRIBA', bloqueCompartir({ titulo }, url, null, intro),
        /<p class="taa-intro">[\s\S]*?<\/p>/.test(html) ? /<p class="taa-intro">[\s\S]*?<\/p>/ : /<\/h1>/, 'despues'],
      ['COMPARTIR-ABAJO', bloqueCompartir({ titulo }, url, '¿Conoces a alguien a quien le pueda servir? Pásaselo:', intro) + '\n' + pieImpresion(url, qr), /<\/article>/, 'antes'],
      ['REDES', REDES, /<footer class="taa-pie">/, 'despues'],
      ['SCRIPT', SCRIPT_COMPARTIR, /<\/body>/, 'antes']
    ];
    let nuevo = html;
    for (const [marca, contenido, ancla, donde] of bloques) {
      const envuelto = `<!-- TAA:${marca} -->\n${contenido}\n<!-- /TAA:${marca} -->`;
      const re = new RegExp(`<!-- TAA:${marca} -->[\\s\\S]*?<!-- /TAA:${marca} -->`);
      if (re.test(nuevo)) {
        nuevo = nuevo.replace(re, () => envuelto);
      } else if (ancla.test(nuevo)) {
        nuevo = nuevo.replace(ancla, (m) => (donde === 'antes' ? `${envuelto}\n${m}` : `${m}\n${envuelto}`));
      } else {
        advertencias.push(`Guía ${f}: no encuentro dónde poner ${marca}.`);
      }
    }
    if (nuevo !== html) { await fs.writeFile(ruta, nuevo, 'utf8'); hechas.push(f); }
  }
  if (hechas.length) console.log(`Guías actualizadas: ${hechas.join(', ')}`);
  if (!QR) advertencias.push('Guías: sin el paquete "qrcode" se imprimen sin QR.');
}

function generarSitemap(entradas) {
  const filas = entradas.map((e) => `  <url>
    <loc>${esc(e.loc)}</loc>${e.lastmod ? `\n    <lastmod>${e.lastmod}</lastmod>` : ''}
  </url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${filas}
</urlset>
`;
}

// ---------------------------------------------------------------------------
// Principal
// ---------------------------------------------------------------------------
async function main() {
  const crudos = await cargarTramites();
  if (!Array.isArray(crudos)) throw new Error('La respuesta no es una lista de trámites.');

  const ahora = new Date();
  const advertencias = [];
  const vistos = new Set();
  const tramites = [];

  for (const r of crudos.map(normalizarRegistro)) {
    if (!r.titulo || !r.slug) { advertencias.push(`Fila sin título o slug (id ${r.id ?? '?'}): omitida.`); continue; }
    if (!SLUG_VALIDO.test(r.slug)) { advertencias.push(`Slug no válido "${r.slug}": omitido.`); continue; }
    if (typeof r.guia_html !== 'string' || !r.guia_html.trim()) { advertencias.push(`"${r.slug}" sin guia_html: omitido.`); continue; }
    if (vistos.has(r.slug)) { advertencias.push(`Slug repetido "${r.slug}": omitido.`); continue; }
    vistos.add(r.slug);
    if (!r.guia?.que_es) advertencias.push(`"${r.slug}" no tiene guía (página con poco contenido).`);
    if (!enlaceSeguro(r.url_oficial)) advertencias.push(`"${r.slug}": sin botón oficial (${motivoEnlaceNoValido(r.url_oficial)}).`);
    tramites.push(r);
  }

  // Seguridad: si Supabase no devuelve nada, NO borramos las páginas que ya existan.
  if (tramites.length === 0) throw new Error('No hay trámites publicados. No se toca nada.');

  // Categorías y listas ordenadas (abiertas primero, luego destacadas, luego A-Z)
  const catMap = new Map();
  const categoriaDe = (t) => {
    const nombre = String(t.categoria || 'Ayudas').trim() || 'Ayudas';
    const slug = slugDe(nombre) || 'ayudas';
    return { slug, nombre };
  };
  const porCategoria = new Map();
  const ordenar = (a, b) =>
    (ORDEN_ESTADO[calcularEstado(a, ahora).estado] ?? 9) - (ORDEN_ESTADO[calcularEstado(b, ahora).estado] ?? 9) ||
    Number(Boolean(b.destacado)) - Number(Boolean(a.destacado)) ||
    a.titulo.localeCompare(b.titulo, 'es');

  for (const t of tramites) {
    const c = categoriaDe(t);
    if (!catMap.has(c.slug)) catMap.set(c.slug, c);
    if (!porCategoria.has(c.slug)) porCategoria.set(c.slug, []);
    porCategoria.get(c.slug).push(t);
  }
  for (const lista of porCategoria.values()) lista.sort(ordenar);

  const categorias = [...catMap.values()].sort((a, b) => {
    const ia = ORDEN_CATEGORIAS.indexOf(a.slug), ib = ORDEN_CATEGORIAS.indexOf(b.slug);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.nombre.localeCompare(b.nombre, 'es');
  });

  const hayPrivacidad = await existe(path.join(PUBLIC, 'privacidad.html'));
  const ctx = { ahora, categorias, hayPrivacidad, porCategoria, categoriaDe, titulos: [] };

  // Imágenes de vista previa para compartir (solo se rehacen las que cambian)
  const itemsOg = tramites.map((t) => ({
    nombre: `ayuda-${t.slug}`,
    etiqueta: categoriaDe(t).nombre,
    titulo: tituloBase(t.titulo),
    chips: [calcularEstado(t, ahora).etiqueta, t.cuantia ? recortar(t.cuantia, 60) : null]
  }));
  itemsOg.push({ nombre: 'test', etiqueta: 'Test gratis y anónimo', titulo: '¿A qué ayudas tienes derecho? Descúbrelo en 1 minuto', chips: ['Junta de Andalucía y SEPE', '6 preguntas'] });
  ctx.qr = await generarQRs(tramites, advertencias);
  ctx.og = process.argv.includes('--sin-imagenes') ? new Map() : await generarImagenesOg(itemsOg, advertencias);

  // Todo se genera EN MEMORIA primero; solo si va bien se borra lo anterior y se escribe.
  const archivos = [];
  for (const t of tramites) archivos.push([`ayuda/${t.slug}/index.html`, paginaFicha(t, ctx)]);
  for (const c of categorias) archivos.push([`categoria/${c.slug}/index.html`, paginaCategoria(c, porCategoria.get(c.slug), ctx)]);
  archivos.push([`${RUTA_TEST}/index.html`, paginaTest(tramites, ctx)]);
  const conPerfil = tramites.filter((t) => t.perfil).length;
  if (conPerfil < tramites.length) advertencias.push(`Test: ${tramites.length - conPerfil} fichas sin perfil (no salen en el test). Ejecuta: cd engine && node src/etiquetar-perfiles.js`);

  // Seguridad: si van a desaparecer fichas que hoy están en la web, no se toca nada
  // salvo que se pida expresamente con --permitir-bajas (ej: al retirar una ficha a propósito).
  const actuales = await fs.readdir(path.join(PUBLIC, 'ayuda'), { withFileTypes: true })
    .then((xs) => xs.filter((x) => x.isDirectory()).map((x) => x.name))
    .catch(() => []);
  const nuevas = new Set(tramites.map((t) => t.slug));
  const desaparecen = actuales.filter((s) => !nuevas.has(s));
  if (desaparecen.length && !process.argv.includes('--permitir-bajas')) {
    throw new Error(
      `Se borrarían ${desaparecen.length} fichas que están publicadas: ${desaparecen.join(', ')}. ` +
      'No se ha tocado nada. Revisa en Supabase que tengan publicado=true y guia_html, ' +
      'o vuelve a lanzar con --permitir-bajas si de verdad quieres retirarlas.'
    );
  }

  // Solo se borran las carpetas que el generador recrea. public/legal/ NO se toca nunca.
  await fs.rm(path.join(PUBLIC, 'ayuda'), { recursive: true, force: true });
  await fs.rm(path.join(PUBLIC, 'categoria'), { recursive: true, force: true });
  for (const [ruta, html] of archivos) await escribir(ruta, html);

  // Sitemap
  const ultima = (lista) => lista.map((t) => fechaISO(t.actualizado_en || t.revisado_en)).filter(Boolean).sort().pop();
  const entradas = [{ loc: `${SITIO}/`, lastmod: ultima(tramites) }];
  entradas.push({ loc: `${SITIO}/${RUTA_TEST}/`, lastmod: ultima(tramites) });
  for (const c of categorias) entradas.push({ loc: `${SITIO}/categoria/${c.slug}/`, lastmod: ultima(porCategoria.get(c.slug)) });
  for (const t of tramites) entradas.push({ loc: `${SITIO}/ayuda/${t.slug}/`, lastmod: fechaISO(t.actualizado_en || t.revisado_en) });
  if (hayPrivacidad) entradas.push({ loc: `${SITIO}/privacidad.html`, lastmod: null });
  for (const f of PAGINAS_GUIAS) {
    if (await existe(path.join(PUBLIC, f))) {
      entradas.push({ loc: `${SITIO}/${f}`, lastmod: FECHA_GUIAS });
    } else {
      advertencias.push(`Falta public/${f}: no se añade al sitemap.`);
    }
  }
  for (const p of PAGINAS_LEGALES) {
    // Aviso legal, privacidad y cookies llevan noindex: no deben salir en Google ni en el sitemap.
    if (p !== 'quienes-somos') continue;
    if (await existe(path.join(PUBLIC, 'legal', p, 'index.html'))) {
      entradas.push({ loc: `${SITIO}/legal/${p}/`, lastmod: null });
    } else {
      advertencias.push(`Falta public/legal/${p}/index.html: no se añade al sitemap.`);
    }
  }
  await escribir('sitemap.xml', generarSitemap(entradas));

  // Enlaces rastreables en la home
  const homeOk = await actualizarHome(bloqueEnlacesHome(categorias, porCategoria));
  await actualizarGuias(advertencias);

  // robots.txt
  const robots = path.join(PUBLIC, 'robots.txt');
  if (await existe(robots)) {
    const txt = await fs.readFile(robots, 'utf8');
    if (!/^\s*sitemap:/im.test(txt)) advertencias.push(`public/robots.txt no tiene la línea "Sitemap: ${SITIO}/sitemap.xml".`);
  } else {
    advertencias.push('No existe public/robots.txt.');
  }

  console.log(`\nListo: ${tramites.length} fichas, ${categorias.length} categorías, ${entradas.length} URLs en el sitemap.`);
  console.log('\nTítulos generados (<title>):');
  for (const x of ctx.titulos) console.log(` - ${x.slug} (${x.title.length}): ${x.title}`);
  console.log(homeOk
    ? 'Home: bloque de enlaces actualizado.'
    : 'Home: NO se actualizó. Añade en public/index.html (antes del <footer>) estas dos líneas:\n   <!-- TAA:ENLACES -->\n   <!-- /TAA:ENLACES -->');
  if (advertencias.length) {
    console.log('\nAdvertencias:');
    advertencias.forEach((a) => console.log(' - ' + a));
  }
}

main().catch((e) => {
  console.error('\nError: ' + e.message);
  process.exit(1);
});
