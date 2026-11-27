// Inserta (o actualiza) como fichas normales las 6 ayudas de los vídeos de TikTok.
// Uso (desde la carpeta engine):  node src/insertar-guias-videos.js
// Se puede ejecutar varias veces: si la ficha ya existe, actualiza su contenido.
import { supabase } from './lib/db.js';
import { guiaAHtml } from './lib/html.js';

const FICHAS = [
  {
    slug: 'renta-minima-insercion-social-andalucia',
    titulo: 'Renta Mínima de Inserción Social en Andalucía (RMISA)',
    categoria: 'Ayudas',
    cuantia: '733,60 € al mes de referencia para una persona sola (más según los miembros de la familia)',
    url_oficial: 'https://www.juntadeandalucia.es/export/drupaljda//Requisitos_Personas_titulares_beneficiarias.pdf',
    guia: {
      que_es: 'Es una prestación mensual de la Junta de Andalucía para familias sin ingresos suficientes. Es la puerta que queda si te han denegado el Ingreso Mínimo Vital. En 2026 la cuantía de referencia es de 733,60 € al mes para una persona sola, 953,68 € para 2 personas, 1.173,76 € para 3, 1.393,84 € para 4 y 1.613,92 € para 5 o más. A esa cifra se le restan los ingresos que ya tenga la familia.',
      requisitos: [
        'Tener la resolución que deniega el Ingreso Mínimo Vital del mismo año en que pides la Renta Mínima (salvo situaciones de urgencia o emergencia social). Una denegación del año anterior no sirve.',
        'Llevar al menos un año empadronado en Andalucía (hay excepciones).',
        'Tener la persona titular entre 25 y 64 años (hay excepciones, por ejemplo personas de 65 o más años con menores a su cargo).',
        'Estar inscrito como demandante de empleo en el SAE (también los mayores de 16 años de la unidad familiar, salvo excepciones).',
        'Que los ingresos de la unidad familiar sean inferiores a la cuantía que os correspondería.'
      ],
      documentacion: [
        'DNI o NIE de todas las personas de la unidad familiar.',
        'Resolución denegatoria del Ingreso Mínimo Vital.',
        'Certificado de empadronamiento histórico y colectivo.',
        'Justificantes de ingresos y de la inscripción en el SAE.'
      ],
      plazos: 'Se puede pedir todo el año: no hay convocatoria con fecha de cierre. Se empieza a cobrar desde el día 1 del mes siguiente a la fecha en que entra la solicitud.',
      como_solicitar: [
        'Pide cita en los servicios sociales comunitarios de tu ayuntamiento: te orientan, revisan tu caso y te ayudan con la solicitud y el plan de inclusión.',
        'Reúne la documentación, sobre todo la denegación del Ingreso Mínimo Vital de este año.',
        'Presenta la solicitud a través de los servicios sociales o en la sede electrónica de la Junta de Andalucía.',
        'Mientras la cobres, mantén la inscripción en el SAE y participa en el plan de inclusión acordado.'
      ],
      consejos: 'Si aún no has pedido el Ingreso Mínimo Vital, pídelo primero: sin su denegación de este año no se puede tramitar la Renta Mínima. La cifra de 733,60 € es la referencia para una persona sola: lo que cobras es la diferencia entre esa cifra y los ingresos que ya tengáis. Guía del Ingreso Mínimo Vital: [Ingreso Mínimo Vital](/ayuda/ingreso-minimo-vital/).'
    }
  },
  {
    slug: 'dependencia-equivale-discapacidad',
    titulo: 'Dependencia reconocida = discapacidad: lo que cambia con la Ley 4/2026',
    categoria: 'Ayudas',
    cuantia: 'Grado I = 33 % de discapacidad; grados II y III = 65 %',
    url_oficial: 'https://boe.es/boe/dias/2026/10/03/pdfs/BOE-A-2026-20528.pdf',
    guia: {
      que_es: 'Con la Ley 4/2026, de 1 de octubre (BOE del 3 de octubre de 2026), las personas con grado de dependencia reconocido se consideran también personas con discapacidad: el grado I equivale a un 33 % y los grados II y III a un 65 %. No hace falta pedirlo aparte. Ojo: no vale para Hacienda.',
      requisitos: [
        'Tener la situación de dependencia reconocida oficialmente con una resolución.',
        'Grado I de dependencia (moderada): se considera un 33 % de discapacidad.',
        'Grados II y III (severa y gran dependencia): se considera un 65 % de discapacidad.'
      ],
      documentacion: ['Resolución de reconocimiento del grado de dependencia.'],
      plazos: 'La ley entró en vigor a los 20 días de su publicación en el BOE (3 de octubre de 2026). No hay plazo para pedirlo porque no se solicita aparte.',
      como_solicitar: [
        'Busca la resolución de dependencia y comprueba el grado reconocido.',
        'Cuando un organismo te pida acreditar la discapacidad (para una ayuda, un descuento, etc.), pregunta si acepta la resolución de dependencia.',
        'Para Hacienda, o si crees que el grado real de discapacidad es mayor, pide la valoración y el certificado de discapacidad en los Centros de Valoración y Orientación de la Junta de Andalucía.'
      ],
      consejos: 'Esta equivalencia no se aplica en el IRPF: para las deducciones fiscales por discapacidad sigue haciendo falta el certificado de discapacidad. La ley es reciente, así que comprueba en cada trámite cómo la está aplicando la Junta. Si cuidas de un familiar dependiente, mira también el [convenio especial de cuidadores](/ayuda/convenio-especial-cuidadores-no-profesionales/).'
    }
  },
  {
    slug: 'deduccion-maternidad-100-euros',
    titulo: 'Deducción por maternidad: 100 € al mes por hijo menor de 3 años (también si cobrabas el paro)',
    categoria: 'Ayudas',
    cuantia: 'Hasta 1.200 € al año por hijo menor de 3 años (100 € al mes con abono anticipado)',
    url_oficial: 'https://sede.agenciatributaria.gob.es/Sede/Ayuda/25Presentacion/100/8_8_2_1.html',
    guia: {
      que_es: 'Es una deducción de Hacienda de hasta 1.200 € al año por cada hijo menor de 3 años, que se puede cobrar por adelantado a razón de 100 € al mes. No es solo para madres que trabajan: también tienes derecho si cuando nació tu hijo cobrabas el paro o un subsidio.',
      requisitos: [
        'Tener hijos menores de 3 años con derecho al mínimo por descendientes.',
        'En el momento del nacimiento, cobrar la prestación por desempleo o un subsidio; o bien, en el nacimiento o después, estar dada de alta en la Seguridad Social o en una mutualidad con un mínimo de 30 días cotizados.',
        'No se aplica en los meses en que algún progenitor cobre el complemento de ayuda para la infancia del Ingreso Mínimo Vital.'
      ],
      documentacion: [],
      plazos: 'No hay convocatoria: el abono anticipado se puede pedir en cualquier momento, y si no lo pides, la deducción se aplica en la declaración de la Renta del año. Se calcula de forma proporcional a los meses en que cumples los requisitos.',
      como_solicitar: [
        'Comprueba que cumples uno de los requisitos: paro o subsidio al nacer tu hijo, o 30 días cotizados.',
        'Para cobrarla cada mes, pide el abono anticipado con el modelo 140 en la sede electrónica de la Agencia Tributaria (con Cl@ve, certificado o DNI electrónico).',
        'Si no pides el abono anticipado, aplícatela en la declaración de la Renta.'
      ],
      consejos: 'No llega sola: si quieres cobrarla cada mes, hay que pedir el abono anticipado. Puede aumentar por gastos de guardería o centro de educación infantil autorizado. En casos concretos (fallecimiento de la madre o custodia exclusiva del padre) la puede pedir el padre.'
    }
  },
  {
    slug: 'convenio-especial-cuidadores-no-profesionales',
    titulo: 'Convenio especial de cuidadores no profesionales: cotiza gratis si cuidas de un familiar dependiente',
    categoria: 'Ayudas',
    cuantia: '0 €: la cuota la paga el Imserso',
    url_oficial: 'https://portal.seg-social.gob.es/wps/portal/importass/importass/Colectivos/convenios+especiales/guia',
    guia: {
      que_es: 'Si has dejado de trabajar (o trabajas menos) para cuidar de un familiar en situación de dependencia, puedes firmar un convenio especial con la Seguridad Social para seguir cotizando. La cuota no la pagas tú: la abona el Imserso. Cuenta para tu jubilación y para la incapacidad permanente.',
      requisitos: [
        'Tu familiar tiene la dependencia reconocida y una prestación económica para cuidados en el entorno familiar.',
        'Figuras como persona cuidadora en su resolución o en su Programa Individual de Atención (PIA).',
        'Eres su cónyuge o familiar cercano (hasta tercer grado), o persona de su entorno en los casos previstos.',
        'Si trabajas a la vez, puede ser compatible cuando la base por la que cotizas es inferior a la del convenio: en ese caso cubre la diferencia.'
      ],
      documentacion: ['Resolución de dependencia en la que figures como persona cuidadora.'],
      plazos: 'No hay convocatoria: se puede pedir en cualquier momento mientras se cumplan los requisitos. Se extingue si tu familiar fallece o deja de recibir la prestación por cuidados.',
      como_solicitar: [
        'Ten a mano la resolución de dependencia en la que aparezcas como persona cuidadora.',
        'Presenta en la Tesorería General de la Seguridad Social el modelo TA.0040 (solicitud de alta en convenio especial de cuidadores no profesionales), en persona o por internet en el portal Importass (con Cl@ve o certificado digital).',
        'Cuando te lo concedan, comprueba en tu vida laboral que aparece ese periodo cotizado.'
      ],
      consejos: 'No se activa solo: aunque tengas reconocida la prestación por cuidados, el convenio hay que pedirlo. Si tu familiar aún no tiene la dependencia reconocida, primero hay que conseguir esa resolución.'
    }
  },
  {
    slug: 'complemento-brecha-genero-pension',
    titulo: 'Complemento de la pensión por hijos: 36,90 € al mes por hijo',
    categoria: 'Ayudas',
    cuantia: '36,90 € al mes por hijo (hasta 4 hijos), en 14 pagas',
    url_oficial: 'https://revista.seg-social.es/-/guia-complemento-reducir-brecha-genero',
    guia: {
      que_es: 'Es un extra fijo que se suma a las pensiones contributivas de jubilación, incapacidad permanente o viudedad reconocidas a partir del 4 de febrero de 2021, por cada hijo. En 2026 son 36,90 € brutos al mes por hijo, hasta 4 hijos (147,60 €), en 14 pagas.',
      requisitos: [
        'Cobrar una pensión contributiva de jubilación (salvo la parcial), incapacidad permanente o viudedad reconocida a partir del 4 de febrero de 2021.',
        'Haber tenido uno o más hijos (biológicos o adoptados).',
        'Por cada hijo lo cobra solo uno de los dos progenitores. Las madres lo tienen con carácter general; los padres tienen que cumplir requisitos adicionales relacionados con el perjuicio en su carrera de cotización tras el nacimiento.'
      ],
      documentacion: [],
      plazos: 'Se pide junto con la solicitud de la pensión o más tarde: no hay convocatoria. Las pensiones anteriores a febrero de 2021 tenían el antiguo complemento por maternidad, incompatible con este.',
      como_solicitar: [
        'Mira el detalle de tu pensión: el complemento aparece como una línea aparte.',
        'Si no aparece y crees que te corresponde, solicítalo en la sede electrónica de la Seguridad Social (con Cl@ve, certificado digital o DNI electrónico) o con el formulario de solicitud del complemento.',
        'Si vas a pedir ahora la pensión, marca el complemento en la misma solicitud.'
      ],
      consejos: 'Revisa la nómina de tu pensión: si no ves el complemento, pregunta a la Seguridad Social. El máximo son 4 hijos. La cuantía se actualiza cada año.'
    }
  },
  {
    slug: 'pension-viudedad',
    titulo: 'Pensión de viudedad: requisitos, cuánto se cobra y el plazo de 3 meses',
    categoria: 'Ayudas',
    cuantia: '52 % de la base reguladora (60 % o 70 % en algunos casos)',
    url_oficial: 'https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/inclusion/paginas/2026/solicitar-pension-viudedad.aspx',
    guia: {
      que_es: 'Es la pensión de la Seguridad Social para el cónyuge o la pareja de hecho de una persona fallecida (y, con requisitos, personas divorciadas o separadas). Por norma es el 52 % de la base reguladora de la persona fallecida. Se puede pedir en cualquier momento, pero solo se paga con un máximo de 3 meses hacia atrás desde la solicitud.',
      requisitos: [
        'Ser el cónyuge de la persona fallecida, o su pareja de hecho si cumple los requisitos de inscripción y convivencia.',
        'Personas divorciadas, separadas o con matrimonio nulo: con requisitos propios (por ejemplo, no haberse vuelto a casar ni formar pareja de hecho; en general, se exige pensión compensatoria).',
        'La persona fallecida tenía que cumplir requisitos de cotización (salvo, por ejemplo, en caso de accidente).',
        'El porcentaje sube al 60 % con 65 años o más, sin otra pensión pública y con ingresos bajo un límite; y al 70 % con cargas familiares, si la pensión es la principal fuente de ingresos y las rentas no superan un límite.'
      ],
      documentacion: [
        'DNI o NIE.',
        'Certificado de defunción.',
        'Libro de familia o certificado de matrimonio (o acreditación de la pareja de hecho).'
      ],
      plazos: 'No hay plazo para pedirla, pero solo se paga con un máximo de 3 meses hacia atrás desde la fecha de solicitud: si la pides más tarde, lo anterior se pierde.',
      como_solicitar: [
        'Reúne los documentos: DNI, certificado de defunción y libro de familia o certificado de matrimonio.',
        'Preséntala en la sede electrónica de la Seguridad Social o con cita previa en un Centro de Atención e Información de la Seguridad Social (CAISS).',
        'Si hay hijos, pide a la vez la pensión de orfandad: se pueden solicitar juntas.'
      ],
      consejos: 'No dejes pasar más de 3 meses desde el fallecimiento. En general es compatible con trabajar. Existen cuantías mínimas que se actualizan cada año según la edad y las cargas familiares.'
    }
  }
];

async function main() {
  for (const f of FICHAS) {
    const fila = {
      ...f,
      estado: 'Abierto',
      fecha_apertura: 'No especificada',
      fecha_cierre: 'No especificada',
      destacado: true,
      publicado: true,
      origen: 'manual',
      guia_html: guiaAHtml(f.guia),
      actualizado_en: new Date().toISOString()
    };
    const { error } = await supabase.from('tramites').upsert(fila, { onConflict: 'slug' });
    console.log(error ? `❌ ${f.slug}: ${error.message}` : `✅ ${f.slug}`);
  }
}

main();
