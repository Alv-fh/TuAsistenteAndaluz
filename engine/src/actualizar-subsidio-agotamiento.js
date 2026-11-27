// Completa la ficha del subsidio por agotamiento con cuantías, duración y plazo (2026).
// Uso (desde la carpeta engine):  node src/actualizar-subsidio-agotamiento.js
import { supabase } from './lib/db.js';
import { guiaAHtml } from './lib/html.js';

const SLUG = 'subsidio-desempleo-agotamiento-prestacion';

const guia = {
  que_es: 'Es una ayuda del SEPE para quien se ha quedado en paro y ya ha gastado todo su paro normal (la prestación contributiva). Si cumples los requisitos, sigues cobrando una ayuda mensual mientras buscas trabajo. En 2026 se cobran 570 € al mes los primeros 6 meses, 540 € del mes 7 al 12 y 480 € a partir del mes 13 (el 95 %, 90 % y 80 % del IPREM, que es de 600 €). Con responsabilidades familiares (por ejemplo, hijos a cargo) puede durar hasta 30 meses.',
  requisitos: [
    'Estar en paro total, o trabajando a tiempo parcial. Si tienes varios trabajos a tiempo parcial, la suma de todas las jornadas debe ser menos que una jornada completa.',
    'Haber agotado el paro (prestación contributiva) el 1 de noviembre de 2024 o después de esa fecha.',
    'Firmar el acuerdo de actividad, que es el compromiso de buscar trabajo activamente y participar en las acciones que te proponga el servicio de empleo.',
    'No tener derecho a cobrar ya la prestación contributiva por desempleo ni estar en una situación incompatible con el subsidio (la hoja informativa del SEPE recoge cuáles son).',
    'Si has trabajado, por cuenta propia o ajena, después de la fecha en que se originó el derecho al subsidio, tu último trabajo debe haber terminado de forma involuntaria (si eras autónomo) o con situación legal de desempleo (si eras asalariado).',
    'Firmar una declaración responsable con todas las rentas e ingresos del mes natural anterior, tuyos y, en su caso, de los demás miembros de tu unidad familiar.',
    'Cumplir el requisito de carencia de rentas (que tus ingresos propios no superen el 75 % del salario mínimo, sin contar pagas extra) y/o acreditar responsabilidades familiares (tener a cargo cónyuge, hijos u otros familiares cuando la renta de la familia por persona no supera ese mismo límite).',
    'Si tenías menos de 45 años al agotar el paro y este duró menos de 360 días, es obligatorio acreditar responsabilidades familiares. Si eres menor de 45 años y sin cargas familiares, tu paro agotado debe haber durado 360 días o más.',
    'Estar inscrito como demandante de empleo cuando se resuelva tu solicitud.',
    'Los requisitos de rentas y responsabilidades familiares deben cumplirse el día de la solicitud, y también en las prórrogas o reanudaciones del subsidio.'
  ],
  documentacion: [],
  plazos: 'Pídelo en los 15 días hábiles siguientes al día en que se agota el paro: así empiezas a cobrar desde el día siguiente, sin perder nada. Si lo pides más tarde, se cobra desde la fecha de la solicitud y pierdes esos días. Ya no hay "mes de espera". Duración: con responsabilidades familiares, hasta 30 meses si agotaste un paro de 180 días o más, y 24 meses si fue de 120 días; sin responsabilidades familiares y con 45 años o más, 6 meses. Si en el mes anterior a la solicitud no cumples ni la carencia de rentas ni las responsabilidades familiares, tienes seis meses desde que se agotó el paro para acreditar que cumples alguno de los dos.',
  como_solicitar: [
    'Antes de empezar, reúne tus datos y los de tu unidad familiar: ingresos del mes anterior y documentos que acrediten tus responsabilidades familiares, si las tienes.',
    'Si quieres hacerlo por internet, ten preparada tu identificación electrónica (Cl@ve, certificado digital o DNI electrónico).',
    'Descarga el impreso oficial de solicitud del subsidio por desempleo (PDF) y la hoja informativa en la web del SEPE: https://www.sepe.es/HomeSepe/prestaciones-desempleo/subsidio-desempleo/subsidio-agotamiento-prestacion-contributiva.html',
    'Rellena el impreso e incluye la declaración responsable con todas las rentas e ingresos del mes natural anterior, tuyos y de tu unidad familiar.',
    'Preséntalo dentro de los 15 días hábiles siguientes al agotamiento del paro: online en el apartado "Realiza tu trámite" de la página del SEPE, o en tu oficina de prestaciones con cita previa.',
    'Firma el acuerdo de actividad y mantén activa tu inscripción como demandante de empleo.',
    'Si más adelante necesitas ampliar el subsidio, usa el impreso "Solicitud ampliación del subsidio por desempleo" de la misma página.'
  ],
  consejos: 'No dejes pasar los 15 días hábiles: cada día de retraso es un día menos de cobro. Los requisitos de rentas y de responsabilidades familiares se miran el día que solicitas, así que revisa bien tus ingresos y los de tu familia antes de presentar. Si podrías tener derecho al [subsidio para mayores de 52 años](/ayuda/subsidio-mayores-52/), cobrarías ese en lugar de este. Si tienes dudas, llama al teléfono de atención a la ciudadanía del SEPE.'
};

async function main() {
  const { error } = await supabase.from('tramites').update({
    guia,
    guia_html: guiaAHtml(guia),
    cuantia: '570 € al mes los 6 primeros meses, 540 € del 7.º al 12.º y 480 € después (2026)',
    actualizado_en: new Date().toISOString()
  }).eq('slug', SLUG);
  console.log(error ? `❌ ${SLUG}: ${error.message}` : `✅ ${SLUG} actualizado`);
  if (error) process.exit(1);
}

main();
