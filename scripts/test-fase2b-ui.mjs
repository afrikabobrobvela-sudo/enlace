// Interfaz de la fase 2B: cálculo con categorías, calificación final, rúbricas y equipos.
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const elements = new Map();
const element = (selector) => {
  if (!elements.has(selector)) {
    elements.set(selector, {
      innerHTML: '', textContent: '', value: '', style: {}, dataset: {},
      classList: { add() {}, remove() {}, toggle() {} },
      addEventListener() {}, querySelector: () => null, focus() {},
    });
  }
  return elements.get(selector);
};
const downloads = [];
const context = vm.createContext({
  document: {
    querySelector: element, querySelectorAll: () => [], getElementById: (id) => element('#' + id),
    addEventListener() {}, head: { append() {} }, body: { classList: { add() {}, remove() {}, toggle() {} } },
  },
  window: { addEventListener() {}, scrollY: 0, scrollTo() {} },
  localStorage: { getItem: () => null, setItem() {} },
  crypto: globalThis.crypto, structuredClone, console, setTimeout, clearTimeout, confirm: () => true, downloads,
});
const load = (file, transform = (s) => s) => vm.runInContext(transform(readFileSync('src/public/' + file, 'utf8')), context);
for (const file of ['fecha.js', 'richtext.js', 'trash.js', 'reactivos.js', 'evaluaciones.js', 'banco.js', 'oficina.js', 'resultados.js', 'd2l.js', 'importar.js', 'foros.js', 'condiciones.js', 'importaciones.js', 'secciones.js', 'especial.js', 'foto.js', 'pendientes.js', 'calendario.js', 'navegacion.js', 'movil.js', 'registro.js', 'workspace.js', 'preview.js', 'attendance.js', 'teams.js', 'grading.js', 'rubrics.js']) load(file);
load('app.js', (s) => s.replace('\ninit();', '\n'));
const run = (code) => vm.runInContext(code, context);
let checks = 0;
const check = (...args) => {
  assert(...args);
  checks++;
};
const close = (a, b) => Math.abs(a - b) < 1e-9;

// ---- Cálculo con categorías ----
run(`
  var past = '2026-09-01T12:00:00Z', future = '2099-01-01T12:00:00Z';
  var T = (id, category, points, due = '', visible = true) => ({ id, data: { title: id, category, points, due, visible } });
  var tasks = [T('ex1', 'E', 2), T('ex2', 'E', 1), T('ta1', 'T', 1), T('ta2', 'T', 1, past), T('oculta', 'T', 1, past, false), T('suelta', null, 1)];
  var grades = new Map([['ex1', 8], ['ex2', 5], ['ta1', 10], ['suelta', 0]]);
  var settings = {
    scheme: 'categories',
    categories: [{ id: 'E', name: 'Exámenes', weight: 60, source: 'tasks' }, { id: 'T', name: 'Tareas', weight: 30, source: 'tasks' }, { id: 'A', name: 'Asistencia', weight: 10, source: 'attendance' }],
    final: { decimals: 0, rounding: 'down', passing: 6, failingAs: null, missingAsZero: true },
  };
`);
let result = run('computeGrade({ tasks, grades, settings, attendancePercent: 90 })');
check(close(result.categories[0].value, 7), 'Exámenes por puntos: (8×2 + 5×1) / 3 = 7');
check(close(result.categories[1].value, 10) && close(result.categories[2].value, 9), 'Tareas 10; asistencia 90 % = 9');
check(close(result.value, 8.1), 'Parcial: 7×0.6 + 10×0.3 + 9×0.1 = 8.1 (la actividad sin categoría no cuenta)');
check(close(run('computeGrade({ tasks, grades, settings, attendancePercent: null }).value'), 7.2), 'Sin asistencia, su 10 % no se redistribuye: 7×60 % + 10×30 % = 7.2');
result = run("computeGrade({ tasks, grades, settings, attendancePercent: 90, categoryGrades: new Map([['E', 6.25]]) })");
check(close(result.categories[0].value, 6.25) && close(result.value, 7.65), 'La captura manual sustituye el cálculo automático del rubro');
result = run('computeGrade({ tasks, grades, settings, attendancePercent: 90, final: true })');
check(close(result.categories[1].value, 5), 'Final: la tarea vencida sin calificar vale 0; la oculta no cuenta');
check(close(result.value, 6.6), 'Final: 7×0.6 + 5×0.3 + 9×0.1 = 6.6');
check(close(run("computeGrade({ tasks, grades, settings: { ...settings, final: { ...settings.final, missingAsZero: false } }, attendancePercent: 90, final: true }).value"), 8.1));
check(close(run("computeGrade({ tasks, grades, settings, attendancePercent: 90, final: true, submitted: (t) => t.id === 'ta2' }).categories[1].value"), 10), 'Final: lo entregado y aún sin calificar no cuenta como 0 (12.114)');
// 12.60: la calificación máxima del rubro escala su cálculo automático (como el examen en línea): 2.5 de 8 = 3.125,
// con tope 10; la captura manual ya está sobre 10 y no se vuelve a escalar; la asistencia no se toca.
run(`var curveSettings = (max) => ({ scheme: 'categories', final: settings.final, categories: [{ id: 'X', name: 'Exámenes', weight: 100, source: 'tasks', maxScore: max }] });
  var curveQuiz = [{ id: 'q', data: { grade: { category: 'X', points: 10 } } }];`);
result = run("computeGrade({ tasks: [], grades: new Map(), settings: curveSettings(8), quizzes: curveQuiz, quizGrades: new Map([['q', 2.5]]) })");
check(close(result.value, 3.125) && close(result.categories[0].automaticValue, 3.125) && close(result.categories[0].rawAutomatic, 2.5), 'Máximo 8: el examen en línea con 2.5 vale 3.125 (12.60)');
check(close(run("computeGrade({ tasks: [], grades: new Map(), settings: curveSettings(8), quizzes: curveQuiz, quizGrades: new Map([['q', 9]]) }).value"), 10), 'Con el máximo, el rubro no pasa de 10');
check(close(run("computeGrade({ tasks: [], grades: new Map(), settings: curveSettings(10), quizzes: curveQuiz, quizGrades: new Map([['q', 2.5]]) }).value"), 2.5), 'Con máximo 10 no cambia nada');
check(close(run("computeGrade({ tasks: [], grades: new Map(), settings: curveSettings(8), quizzes: curveQuiz, quizGrades: new Map([['q', 2.5]]), categoryGrades: new Map([['X', 6.25]]) }).value"), 6.25), 'La captura manual (ya sobre 10) no se vuelve a escalar');
check(close(run("computeGrade({ tasks, grades, settings: { ...settings, categories: settings.categories.map((c) => ({ ...c, maxScore: 8 })) }, attendancePercent: 90 }).categories[2].value"), 9), 'La asistencia no usa la calificación máxima');
// Pesos por actividad (como antes de la fase 2B): simple, o ponderado si todas tienen peso.
run(`var plain = [T('a'), T('b'), T('c')]; var g2 = new Map([['a', 10], ['b', 6], ['c', null]]); var tasksMode = { ...settings, scheme: 'tasks' };`);
check(close(run('computeGrade({ tasks: plain, grades: g2, settings: tasksMode }).value'), 8), 'Promedio simple de lo calificado');
check(close(run('computeGrade({ tasks: plain, grades: g2, settings: tasksMode, weights: { a: 25, b: 75, c: 0 } }).value'), 7), 'Ponderado: (10×25 + 6×75) / 100');
check(run('computeGrade({ tasks: plain, grades: new Map(), settings: tasksMode }).value') === null);

// ---- Redondeo y calificación final ----
const rules = { decimals: 0, rounding: 'down', passing: 6, failingAs: null };
check(run(`finalGradeHint({ scheme: 'categories', categories: [{ id: 'a', term: 'p1', weight: 100 }, { id: 'b', term: 'p2', weight: 100 }], terms: [{ id: 'p1', name: 'Parcial 1', weight: 50 }, { id: 'p2', name: 'Parcial 2', weight: 50 }] })`) === 'Promedio de Parcial 1 y Parcial 2', 'La final dice que es el promedio de los parciales');
check(run(`finalGradeHint({ scheme: 'categories', categories: [{ id: 'a', term: 'p1', weight: 100 }, { id: 'b', term: 'p2', weight: 100 }], terms: [{ id: 'p1', name: 'Parcial 1', weight: 40 }, { id: 'p2', name: 'Parcial 2', weight: 60 }] })`) === 'Ponderado: Parcial 1 40 % y Parcial 2 60 %', 'Con pesos distintos, la final los muestra');
check(JSON.stringify(run(`finalGrade(5.9, ${JSON.stringify(rules)})`)) === '{"value":5,"passed":false}', 'Reprobatoria: 5.9 → 5');
check(JSON.stringify(run(`finalGrade(4.9, ${JSON.stringify(rules)})`)) === '{"value":4,"passed":false}', 'Reprobatoria: 4.9 → 4');
check(JSON.stringify(run(`finalGrade(6.56, ${JSON.stringify(rules)})`)) === '{"value":7,"passed":true}', 'Aprobatoria arriba de .55: 6.56 → 7');
check(JSON.stringify(run(`finalGrade(6.55, ${JSON.stringify(rules)})`)) === '{"value":6,"passed":true}', 'Aprobatoria hasta .55: 6.55 → 6');
check(JSON.stringify(run(`finalGrade(6.6, ${JSON.stringify(rules)})`)) === '{"value":7,"passed":true}', 'Aprobatoria 6.6 → 7');
check(JSON.stringify(run(`finalGrade(9.8, ${JSON.stringify(rules)})`)) === '{"value":10,"passed":true}', 'Aprobatoria 9.8 → 10');
check(JSON.stringify(run(`finalGrade(9.6, ${JSON.stringify(rules)})`)) === '{"value":10,"passed":true}' && JSON.stringify(run(`finalGrade(10, ${JSON.stringify(rules)})`)) === '{"value":10,"passed":true}', 'La final nunca supera 10');
check(run(`finalGrade(null, ${JSON.stringify(rules)})`) === null);

// ---- Curso de prueba: rúbrica, equipos y categorías ----
run(`
  var reviewPreview = [];
  mountInlinePreview = (target, id) => reviewPreview.push(id);
  me = { id: 'teacher', name: 'Docente', role: 'teacher' };
  var rubric = { id: 'r1', kind: 'rubric', revision: 1, data: { title: 'Reporte', shared: false,
    levels: [{ name: 'Excelente', points: 4 }, { name: 'Bien', points: 3 }, { name: 'Suficiente', points: 2 }, { name: 'Insuficiente', points: 0 }],
    criteria: [{ name: 'Planteamiento', descriptors: ['Claro'] }, { name: 'Datos', descriptors: [] }, { name: 'Conclusiones', descriptors: [] }] } };
  current = {
    course: { id: 'c', name: 'Física I', group_name: '101' }, canTeach: true, canDelete: true,
    members: [
      { id: 'm-ana', user_id: 'u-ana', name: 'Ana', role: 'student', matricula: '1' },
      { id: 'm-luis', user_id: 'u-luis', name: 'Luis <b>', role: 'student', matricula: '2' },
      { id: 'm-sofia', user_id: 'u-sofia', name: 'Sofía', role: 'student', matricula: '3' },
    ],
    files: [],
    records: [
      { id: 'e1', kind: 'task', data: { title: 'Examen', visible: true, category: 'E', points: 1, due: '' } },
      { id: 'p1', kind: 'task', data: { title: 'Práctica', visible: true, category: 'T', points: 1, rubric: 'r1', groupCategory: 'Laboratorio', due: '' } },
      rubric,
      { id: 'g1', kind: 'group', data: { title: 'Equipo 1', category: 'Laboratorio', members: ['m-ana', 'm-luis'] } },
      { id: 's1', kind: 'submission', revision: 1, data: { task: 'p1', member: 'm-ana', submitted: '2026-09-20T10:00:00Z', body: 'Reporte', fileIds: [], grade: null, published: true } },
      { id: 's2', kind: 'submission', revision: 1, data: { task: 'e1', member: 'm-sofia', submitted: '', manual: true, grade: 4, published: true } },
      { id: 'grading:c', kind: 'grading', revision: 3, data: { scheme: 'categories',
        categories: [{ id: 'E', name: 'Exámenes', weight: 50, source: 'tasks' }, { id: 'T', name: 'Prácticas', weight: 50, source: 'tasks' }],
        final: { decimals: 0, rounding: 'down', passing: 6, failingAs: null, missingAsZero: false } } },
    ],
  };
  section = 'review'; detail = 'p1'; reviewMember = 'm-ana';
  renderReview();
`);
let page = run("$('#main').innerHTML");
check(page.includes('<legend>Rúbrica: Reporte</legend>') && (page.match(/data-rubric-score=/g) || []).length === 12, 'Rúbrica con 3 criterios × 4 niveles');
check(page.includes('<small>Claro</small>'), 'Se muestra la descripción del nivel');
check(page.includes('name="team" checked') && page.includes('Aplicar a todo el equipo (Equipo 1: Ana, Luis &lt;b&gt;)'), 'Opción de equipo, con nombres escapados');
check(run('collectRubric()') === undefined, 'Sin niveles elegidos se califica sin rúbrica');
run('rubricGrading.scores = [0, 1, null]');
assert.throws(() => run('collectRubric()'), /cada criterio/);
checks++;
run("rubricGrading.scores = [0, 1, 2]; rubricGrading.comments = ['', 'Faltan unidades', ''];");
check(run('rubricTotalText()') === '9 de 12 puntos: 7.5 de 10');
check(JSON.stringify(run('collectRubric()')) === '{"scores":[0,1,2],"comments":["","Faltan unidades",""]}');
// Al volver a abrir, se recuperan los niveles elegidos (si la rúbrica no cambió).
run(`current.records[4].data.rubricScores = { title: 'Reporte', scores: [3, 3, 1], items: [{ comment: 'a' }, { comment: '' }, { comment: 'c' }], total: 3, max: 12 }; renderReview();`);
check(JSON.stringify(run('rubricGrading.scores')) === '[3,3,1]' && run('rubricGrading.comments[2]') === 'c');
run(`current.records[4].data.rubricScores.title = 'Otra rúbrica'; renderReview();`);
check(JSON.stringify(run('rubricGrading.scores')) === '[null,null,null]', 'Si la rúbrica cambió, no se reutilizan niveles viejos');
run(`reviewMember = 'm-sofia'; renderReview();`);
check(!run("$('#main').innerHTML").includes('name="team"'), 'Sofía no tiene equipo: no aparece la opción');

// ---- Tabla de calificaciones: final y categorías ----
let categoryCell = run("categoryGradeCellHtml({ id: 'E', name: 'Exámenes', weight: 50, source: 'tasks', automaticValue: 4 }, current.members[2], 4)");
check(categoryCell.includes('class="category-grade-input"') && categoryCell.includes('value="4"') && categoryCell.includes('data-cg-auto="4"') && categoryCell.includes('placeholder="4.00"') && !categoryCell.includes('Doble clic'), 'Los rubros muestran una casilla editable directa con el cálculo automático dentro (12.113)');
run("current.records.push({ id: 'cg', kind: 'category-grade', revision: 1, data: { category: 'E', member: 'm-sofia', grade: 6.6 } })");
categoryCell = run("categoryGradeCellHtml({ id: 'E', name: 'Exámenes', weight: 50, source: 'tasks', automaticValue: 4 }, current.members[2], 6.6)");
check(categoryCell.includes('manual-grade-tag') && categoryCell.includes('value="6.6"') && categoryCell.includes('automático: 4.00'), 'La celda distingue una captura manual y conserva la referencia automática');
run("current.records.pop()");
// 12.60: con máximo 8, la casilla muestra los puntos (2.50 de 8) y en grande lo que vale sobre 10 (3.13).
run("current.records.find((r) => r.kind === 'grading').data.categories[0].maxScore = 8");
categoryCell = run("categoryGradeCellHtml({ id: 'E', name: 'Exámenes', weight: 50, source: 'tasks', automaticValue: 3.125, rawAutomatic: 2.5 }, current.members[2], 3.125)");
check(categoryCell.includes('placeholder="2.50"') && categoryCell.includes('value="2.5"') && categoryCell.includes('class="gb-scaled"') && categoryCell.includes('3.13 <small>/10</small>') && categoryCell.includes('Automático: 2.50 de 8') && categoryCell.includes('max="8"'), 'Con calificación máxima, el automático se ve en puntos y su valor sobre 10 en grande (12.60)');
run("delete current.records.find((r) => r.kind === 'grading').data.categories[0].maxScore");
run(`section = 'grades'; gradeTab = 'entry'; renderGrades();`);
page = run("$('#main').innerHTML");
check(run(`(() => {
  const task = { id: 'x', data: { due: '2000-01-01T00:00' } }, m = { id: 'nadie' };
  const hue = (g) => Number(/hsl\\((\\d+)/.exec(gradeHeatAttr(task, m, { data: { grade: g } }))[1]);
  const missing = gradeHeatAttr(task, m, null), later = gradeHeatAttr({ id: 'y', data: { due: '2999-01-01T00:00' } }, m, null);
  return hue(10) > hue(7) && hue(7) > hue(5) && hue(5) > hue(0) && hue(0) < 10 && missing.includes('missing') && later === '';
})()`), 'Casillas del libro: verde en 10 que baja hacia rojo; rojo si no se entregó y venció');
check(run(`(() => { const n = gradebookStudents().map((m) => m.name); return n.length > 1 && n.join('|') === [...n].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' })).join('|'); })()`), 'Libro de calificaciones en orden alfabético');
check(page.includes('<th class="final-col" rowspan="2">Calificación final<div class="muted">Promedio ponderado de los rubros</div></th>') && /data-gb-toggle="[^"]+"[^>]*>⊟ Exámenes<\/button><span class="muted"> · 50 %/.test(page) && page.includes('Exámenes<div class="muted">50 %</div><button type="button" class="table-link" data-cg-max="E"'), 'Columna final, rubros en el resumen con su calificación máxima y bloques de actividades (12.60)');
check((page.match(/class="category-grade-input"/g) || []).length === 6, 'El libro completo muestra una casilla directa por alumno en cada rubro editable');
{ const head = page.slice(page.indexOf('<thead>'), page.indexOf('</thead>')), row2 = head.slice(head.indexOf('</tr><tr>')), at = (x) => head.indexOf(x);
  check(at('>Asistencia<') > 0 && at('>Asistencia<') < at('>Rubros<') && at('>Rubros<') < at('Calificación final') && at('Calificación final') < at('⊟ Prácticas') && at('⊟ Prácticas') < at('⊟ Exámenes'), 'Resumen al inicio (asistencia, rubros, final) y después los bloques de actividades (12.60)');
  check(row2.indexOf('Prácticas<div class="muted">50 %') < row2.indexOf('Exámenes<div class="muted">50 %') && row2.indexOf('Exámenes<div class="muted">50 %') < row2.indexOf('>Práctica<') && row2.indexOf('>Práctica<') < row2.indexOf('>Examen<') && !head.includes('Subtotal'), 'Los exámenes van al final del resumen y de los bloques; cada actividad en el bloque de su rubro'); }
check(/class="final-grade grade-low category-grade-cell[^"]*"[^>]*>\s*<input class="override-input"[^>]*value="2" placeholder="2"[^>]*data-ov-auto="2" data-ov-target="final"/.test(page), 'Sofía: Exámenes 4×50 % y Prácticas vacío → la final queda en 2');
check(page.includes('Promedio parcial por categorías'));
// 12.112: capturas manuales que sustituyen un cálculo (evaluación, parcial, final).
{
  const ov = run(`(() => {
    const before = current.records.length;
    const d = current.records.find((r) => r.kind === 'grading').data;
    const saved = JSON.stringify(d);
    d.terms = [{ id: 'p1', name: 'Parcial 1', weight: 50 }, { id: 'p2', name: 'Parcial 2', weight: 50 }];
    d.categories[0].term = 'p1'; d.categories[1].term = 'p2'; d.categories[0].weight = 100; d.categories[1].weight = 100;
    current.records.push(
      { id: 'qx', kind: 'quiz', revision: 1, data: { title: 'Parcial en línea', visible: true, questions: [], grade: { category: 'E', points: 10, policy: 'best' } } },
      { id: 'atx', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'qx', attempt: 1, score: 3 } },
      { id: 'o1', kind: 'grade-override', revision: 1, data: { target: 'quiz', ref: 'qx', member: 'm-sofia', grade: 9 } },
    );
    const qx = current.records.find((r) => r.id === 'qx');
    const out = { quiz: quizScore(qx, 'm-sofia'), auto: quizAutoScore(qx, 'm-sofia') };
    current.records.push({ id: 'o2', kind: 'grade-override', revision: 1, data: { target: 'term', ref: 'p1', member: 'm-sofia', grade: 4 } }, { id: 'o3', kind: 'grade-override', revision: 1, data: { target: 'term', ref: 'p2', member: 'm-sofia', grade: 6 } });
    const fr = studentGrade('m-sofia', { final: true });
    out.terms = fr.terms.map((t) => t.value).join();
    out.final = courseFinalGrade(fr, { passing: 6 }).value;
    current.records.push({ id: 'o4', kind: 'grade-override', revision: 1, data: { target: 'final', ref: '', member: 'm-sofia', grade: 7 } });
    out.finalManual = courseFinalGrade(studentGrade('m-sofia', { final: true }), { passing: 6 }).value;
    renderGrades();
    const pg = $('#main').innerHTML;
    out.cells = ['data-ov-target="quiz"', 'data-ov-target="term"', 'data-ov-target="final"'].every((x) => pg.includes(x)) && pg.includes('Parcial en línea');
    current.records.splice(before);
    Object.assign(d, JSON.parse(saved));
    if (!JSON.parse(saved).terms) delete d.terms;
    return out;
  })()`);
  check(ov.quiz === 9 && ov.auto === 3, 'La evaluación capturada a mano sustituye su calificación (12.112)');
  check(ov.terms === '4,6' && ov.final === 5, 'Los parciales capturados a mano entran a la final: 4 y 6 → 5 (12.112)');
  check(ov.finalManual === 7, 'La final capturada a mano manda (12.112)');
  check(ov.cells, 'El libro tiene casillas editables de evaluación, parcial y final (12.112)');
}
// 12.114: con «lo no entregado cuenta 0», los rubros del libro muestran lo mismo que entra al parcial y a la final.
{
  const r = run(`(() => {
    const before = current.records.length;
    const d = current.records.find((r) => r.kind === 'grading').data;
    const saved = JSON.stringify(d);
    d.final.missingAsZero = true;
    current.records.push({ id: 'vencida', kind: 'task', revision: 1, data: { title: 'Vencida', visible: true, due: '2000-01-01T00:00', category: 'E', points: 1 } });
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    renderGrades();
    const html = $('#main').innerHTML;
    const at = html.indexOf('data-cg-category="E" data-cg-member="m-sofia"'), head = html.slice(0, at), from = head.lastIndexOf('data-cg-auto="') + 14;
    const m = at > 0 ? [null, head.slice(from, head.indexOf('"', from))] : null;
    const counted = studentGrade('m-sofia', { final: true }).categories.find((c) => c.id === 'E').value;
    const plain = studentGrade('m-sofia').categories.find((c) => c.id === 'E').value;
    current.records.splice(before);
    Object.assign(d, JSON.parse(saved));
    renderGrades();
    return { shown: m ? m[1] : null, counted, plain };
  })()`);
  check(r.shown !== null && Number(r.shown) === Number(Number(r.counted).toFixed(2)) && r.counted < r.plain, 'Los rubros del libro muestran la vencida sin entregar como 0, igual que el parcial (12.114)');
}
// 12.115: el borrador y la actividad oculta no cuentan (el alumno no los recibe); así su promedio y el del libro coinciden.
{
  const r = run(`(() => {
    const before = current.records.length;
    const base = studentGrade('m-sofia').categories.find((c) => c.id === 'E').value;
    current.records.push(
      { id: 'b1', kind: 'task', revision: 1, data: { title: 'Borrador', visible: true, category: 'E', points: 1 } },
      { id: 'sb1', kind: 'submission', revision: 1, data: { task: 'b1', member: 'm-sofia', grade: 10, published: false, manual: true } },
      { id: 'b2', kind: 'task', revision: 1, data: { title: 'Oculta', visible: false, category: 'E', points: 1 } },
      { id: 'sb2', kind: 'submission', revision: 1, data: { task: 'b2', member: 'm-sofia', grade: 10, published: true, manual: true } },
    );
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    const withDrafts = studentGrade('m-sofia').categories.find((c) => c.id === 'E').value;
    current.records.find((x) => x.id === 'sb1').data.published = true;
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    const published = studentGrade('m-sofia').categories.find((c) => c.id === 'E').value;
    current.records.splice(before);
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    return { base, withDrafts, published };
  })()`);
  check(r.withDrafts === r.base && r.published > r.base, 'El borrador y la actividad oculta no cuentan; al publicarse, sí (12.115)');
}
// 12.117: examen ordinario en su columna junto a la final y la condición «calificación final menor que…».
{
  const r = run(`(() => {
    const before = current.records.length;
    current.records.push(
      { id: 'ord', kind: 'quiz', revision: 1, data: { title: 'Ordinario Física', visible: true, questions: [], grade: { ordinary: true, policy: 'best' } } },
      { id: 'ordat', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'ord', attempt: 1, score: 7.5 } },
    );
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    const finalBefore = studentGrade('m-sofia', { final: true }).value;
    renderGrades();
    const html = $('#main').innerHTML;
    const head = html.slice(html.indexOf('<thead>'), html.indexOf('</thead>'));
    const out = {
      counted: countedQuizzes().some((q) => q.id === 'ord'),
      header: head.indexOf('Calificación final') < head.indexOf('>Ordinario<') && head.includes('Ordinario Física'),
      cell: /data-ov-auto="7.5" data-ov-target="quiz" data-ov-ref="ord" data-ov-member="m-sofia"/.test(html),
      finalSame: finalBefore,
      failing: failingMembers(6),
      sofiaFinal: finalGradeOf('m-sofia'),
      item: finalConditionItem(6),
      text: conditionItemText({ type: 'final_below', value: 6, members: ['a', 'b'], at: '2026-12-01T12:00:00Z' }),
    };
    current.records.splice(before);
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    out.finalAfter = studentGrade('m-sofia', { final: true }).value;
    renderGrades();
    return JSON.parse(JSON.stringify(out));
  })()`);
  check(!r.counted && r.header && r.cell, 'El ordinario no suma y tiene su columna (editable) junto a la calificación final (12.117)');
  check(r.finalSame === r.finalAfter, 'El ordinario no cambia la calificación final');
  check(r.sofiaFinal < 6 && r.failing.includes('m-sofia') && r.item.type === 'final_below' && r.item.members.includes('m-sofia') && r.item.target === '', 'La condición guarda quiénes tienen final menor que 6');
  check(r.text.startsWith('Su calificación final es menor que 6') && r.text.includes(': 2)'), 'Texto de la condición con la lista');
}
// 12.118: una recuperación ya presentada sigue contando aunque se oculte o el alumno salga de la lista de reprobados.
{
  const r = run(`(() => {
    const before = current.records.length;
    current.records.push(
      { id: 'p2', kind: 'quiz', revision: 1, data: { title: 'Examen parcial 2', visible: true, questions: [], grade: { category: 'E', points: 10, policy: 'best' } } },
      { id: 'rec', kind: 'quiz', revision: 1, data: { title: 'Recuperación', visible: true, questions: [], grade: { replaces: 'p2' } } },
      { id: 'a1', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'p2', attempt: 1, score: 3 } },
      { id: 'a2', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'rec', attempt: 1, score: 9 } },
    );
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    const cat = () => studentGrade('m-sofia').categories.find((c) => c.id === 'E').value;
    const visibleBoth = cat();
    current.records.find((x) => x.id === 'rec').data.visible = false;
    const recHidden = cat();
    current.records.find((x) => x.id === 'p2').data.visible = false;
    const bothHidden = cat();
    const kept = finalListFor(6, 'rec', ['m-sofia', 'm-nadie']);
    current.records.splice(before);
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    return { visibleBoth, recHidden, bothHidden, kept, alone: cat() };
  })()`);
  check(r.visibleBoth === r.recHidden && r.recHidden === r.bothHidden && r.visibleBoth > r.alone, 'Ocultar el examen o su recuperación no quita la mejor calificación (12.118)');
  check(r.kept.includes('m-sofia') && !r.kept.includes('m-nadie'), 'Quien ya presentó no sale de la lista de reprobados al actualizarla (12.118)');
}
// 12.113: la casilla trae el cálculo dentro; dejarlo igual no crea una captura manual, cambiarlo sí.
{
  const r = await run(`(async () => {
    const calls = [], real = request;
    request = async (path, body) => { if (!path.startsWith('/api/grades/')) return real(path, body); calls.push(path); return { id: 'nuevo', kind: 'grade-override', revision: 1, data: { ...body } }; };
    const fake = (value, auto) => ({ value, dataset: { ovTarget: 'final', ovRef: '', ovMember: 'm-sofia', ovAuto: auto, cgCategory: 'E', cgMember: 'm-sofia', cgAuto: auto }, classList: { add() {}, remove() {} }, focus() {} });
    await saveOverrideInput(fake('6', '6'));
    await saveCategoryGradeInput(fake('4', '4'));
    const same = calls.length;
    await saveOverrideInput(fake('8', '6'));
    await saveCategoryGradeInput(fake('5', '4'));
    request = real;
    current.records = current.records.filter((x) => x.id !== 'nuevo' && x.id !== 'category-grade:E:m-sofia');
    return { same, after: calls.join() };
  })()`);
  check(r.same === 0 && r.after === '/api/grades/override,/api/grades/category', 'Dejar el cálculo tal cual no guarda nada; cambiar el número lo captura a mano (12.113)');
}
// 12.109: segunda oportunidad: en la original cuenta la mejor de las dos; la segunda no cuenta aparte.
{
  const sc = run(`(() => {
    const before = current.records.length;
    current.records.push(
      { id: 'qa', kind: 'quiz', revision: 1, data: { title: 'Parcial', visible: true, questions: [], grade: { category: 'E', points: 10, policy: 'best' } } },
      { id: 'qb', kind: 'quiz', revision: 1, data: { title: 'Segunda oportunidad', visible: true, questions: [], grade: { replaces: 'qa' } } },
      { id: 'at1', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'qa', attempt: 1, score: 4 } },
      { id: 'at2', kind: 'attempt', author: 'u-sofia', revision: 1, data: { quiz: 'qb', attempt: 1, score: 8.5 } },
    );
    if (typeof indexed === 'function') try { indexed(true); } catch {}
    const qa = current.records.find((r) => r.id === 'qa');
    const out = { best: quizScore(qa, 'm-sofia'), counted: countedQuizzes().map((q) => q.id).join() };
    current.records.find((r) => r.id === 'at2').data.score = 3;
    out.keeps = quizScore(qa, 'm-sofia');
    current.records.splice(before);
    return out;
  })()`);
  check(sc.best === 8.5 && sc.keeps === 4 && !sc.counted.includes('qb') && sc.counted.includes('qa'), 'Segunda oportunidad: cuenta la mejor de las dos y no cuenta aparte (12.109)');
}
// 12.102: con parciales, cada parcial tiene su columna con su calificación entera y la final promedia esas enteras.
{
  const gr = JSON.parse(run("JSON.stringify(current.records.find((r) => r.kind === 'grading').data)"));
  run(`(() => { const d = current.records.find((r) => r.kind === 'grading').data; d.terms = [{ id: 'p1', name: 'Parcial 1', weight: 50 }, { id: 'p2', name: 'Parcial 2', weight: 50 }]; d.categories[0].term = 'p1'; d.categories[1].term = 'p2'; d.categories[0].weight = 100; d.categories[1].weight = 100; })()`);
  run(`renderGrades();`);
  const pg = run("$('#main').innerHTML");
  check(pg.includes('Calificación<div class="muted">Parcial 1</div>') && pg.includes('Calificación<div class="muted">Parcial 2</div>') && pg.includes('con la calificación entera de cada parcial') && !pg.includes('Promedio actual'), 'Con parciales: una columna por parcial y la final sin el promedio actual encimado (12.102)');
  check(run(`(() => { const r = { terms: [{ id: 'p1', weight: 50, value: 8.4 }, { id: 'p2', weight: 50, value: 10 }], categories: [{ term: 'p1' }, { term: 'p2' }] }; return courseFinalGrade(r, { passing: 6 }).value; })()`) === 9 && run(`courseFinalGrade({ terms: [{ id: 'p1', weight: 50, value: 8.4 }, { id: 'p2', weight: 50, value: 9 }], categories: [{ term: 'p1' }, { term: 'p2' }] }, { passing: 6 }).value`) === 8, 'La final promedia las calificaciones enteras de los parciales (8.4 → 8; 8 y 9 → 8.5 → 8; 8 y 10 → 9)');
  check(run(`courseFinalGrade({ terms: [{ id: 'p1', weight: 50, value: 4.9 }, { id: 'p2', weight: 50, value: 6 }], categories: [{ term: 'p1' }, { term: 'p2' }] }, { passing: 6 }).value`) === 5, '4 y 6 → 5 (12.111)');
  check(run(`courseFinalGrade({ terms: [{ id: 'p1', weight: 40, value: 4.4 }, { id: 'p2', weight: 40, value: 6.3 }], categories: [{ term: 'p1' }, { term: 'p2' }, { id: 'lab', term: '', weight: 20, value: 5 }] }, { passing: 6 }).value`) === 5, 'Con un rubro de toda la materia, los parciales también entran con su calificación entera (12.111)');
  run(`(() => { const d = current.records.find((r) => r.kind === 'grading').data; Object.assign(d, ${JSON.stringify(gr)}); d.terms = ${JSON.stringify(gr.terms ?? null)}; if (d.terms === null) delete d.terms; })()`);
  run(`(() => { const d = current.records.find((r) => r.kind === 'grading').data; d.categories = ${JSON.stringify(gr.categories)}; })()`);
}
run("download = (name, text) => downloads.push(text); exportGrades();");
const csv = downloads[0].replace(/^\uFEFF/, '').split('\r\n');
check(csv[0].includes('"Calificación final","Exámenes (50 %)","Prácticas (50 %)"'), 'La exportación incluye final y categorías');
check(csv.find((row) => row.includes('Sofía')).includes('"2.00","2","4.00",""'), 'Sofía: promedio y final 2; Exámenes 4.00×50 % y Prácticas vacía');
await run(`
  request = async (path, body) => ({ id: 'cg-direct', kind: 'category-grade', revision: 1, data: { category: body.category, member: body.member, grade: body.grade } });
  saveCategoryGradeInput({ dataset: { cgCategory: 'E', cgMember: 'm-sofia' }, value: '8.25', classList: { add() {}, remove() {} }, focus() {} });
`);
check(run("categoryGradeOf('m-sofia', 'E')?.data.grade") === 8.25, 'Escribir directamente en la casilla guarda la calificación manual del rubro');

// ---- Calificación directa y masiva dentro de una tarea ----
const taskRoster = run(`
  var originalQuerySelector = document.querySelector;
  var originalQuerySelectorAll = document.querySelectorAll;
  var originalGetElementById = document.getElementById;
  var taskRows = current.members.filter((member) => member.role === 'student').map((member) => ({
    dataset: {}, hidden: false, textContent: member.name,
    cells: [{ innerHTML: '', textContent: '' }, { innerHTML: '', textContent: '' }, { innerHTML: '', textContent: '' }, { innerHTML: '', textContent: '' }],
  }));
  var taskWrap = {
    toolbar: '',
    querySelectorAll: (selector) => selector === 'tbody tr' ? taskRows : [],
    insertAdjacentHTML(_position, html) { this.toolbar = html; },
  };
  var taskSearch = { value: '' };
  var taskFilter = { value: 'all' };
  var taskBulk = { disabled: false };
  var taskCount = { textContent: '' };
  document.querySelector = (selector) => selector === '#main .table-wrap' ? taskWrap
    : selector === '[data-task-roster-search]' ? taskSearch
    : selector === '[data-task-roster-filter]' ? taskFilter
    : selector === '[data-action="bulk-grade-visible"]' ? taskBulk
    : originalQuerySelector(selector);
  document.querySelectorAll = (selector) => selector === '[data-task-submission-row]' ? taskRows : originalQuerySelectorAll(selector);
  document.getElementById = (id) => id === 'taskRosterCount' ? taskCount : originalGetElementById(id);
  enhanceTaskGradeRoster(find('p1'), records('submission').filter((submission) => submission.data.task === 'p1'));
  var initial = {
    toolbar: taskWrap.toolbar,
    rows: taskRows.map((row) => ({ dataset: { ...row.dataset }, grade: row.cells[2].innerHTML, status: row.cells[1].textContent })),
    count: taskCount.textContent,
  };
  taskFilter.value = 'submitted';
  filterTaskGradeRoster();
  var submittedHidden = taskRows.map((row) => row.hidden);
  var submittedCount = taskCount.textContent;
  taskFilter.value = 'missing';
  filterTaskGradeRoster();
  var missingHidden = taskRows.map((row) => row.hidden);
  var missingCount = taskCount.textContent;
  taskFilter.value = 'all';
  taskSearch.value = 'sofía';
  filterTaskGradeRoster();
  var searchHidden = taskRows.map((row) => row.hidden);
  var searchCount = taskCount.textContent;
  document.querySelector = originalQuerySelector;
  document.querySelectorAll = originalQuerySelectorAll;
  document.getElementById = originalGetElementById;
  ({ initial, submittedHidden, submittedCount, missingHidden, missingCount, searchHidden, searchCount });
`);
check(taskRoster.initial.toolbar.includes('Sí entregaron') && taskRoster.initial.toolbar.includes('No entregaron') && taskRoster.initial.toolbar.includes('Aplicar calificación a los mostrados'), 'La tarea ofrece filtros de entrega y calificación masiva');
check(taskRoster.initial.rows.every((row) => row.grade.includes('task-grade-input')), 'Cada alumno tiene captura directa de calificación dentro de la tarea');
check(taskRoster.initial.rows[0].dataset.submitted === 'yes' && taskRoster.initial.rows[0].status === 'Entregado', 'Una entrega real se identifica como entregada');
check(taskRoster.initial.rows[1].dataset.submitted === 'no' && taskRoster.initial.rows[1].status === 'Sin entrega', 'Un alumno sin envío se identifica como no entregado');
check(JSON.stringify(taskRoster.submittedHidden) === '[false,true,true]' && taskRoster.submittedCount === '1 alumno mostrado', 'El filtro Sí entregaron deja solo las entregas reales');
check(JSON.stringify(taskRoster.missingHidden) === '[true,false,false]' && taskRoster.missingCount === '2 alumnos mostrados', 'El filtro No entregaron deja solo los alumnos pendientes');
check(JSON.stringify(taskRoster.searchHidden) === '[true,true,false]' && taskRoster.searchCount === '1 alumno mostrado', 'La búsqueda por alumno se combina con los filtros');
const bulkGradeRequest = await run(`(async () => {
  var bulkOriginalQuerySelectorAll = document.querySelectorAll;
  var bulkOriginalModal = modal;
  var bulkOriginalRequest = request;
  taskRows.forEach((row, index) => row.hidden = index === 0);
  document.querySelectorAll = (selector) => selector === '[data-task-submission-row]' ? taskRows : bulkOriginalQuerySelectorAll(selector);
  var sentBulkRequest = null;
  var bulkSubmitPromise = null;
  modal = (_title, _html, submit) => {
    bulkSubmitPromise = submit(new Map([['grade', '8.5'], ['publish', 'on']]));
  };
  request = async (path, body) => {
    sentBulkRequest = { path, body };
    return { grades: body.activities[0].grades.length };
  };
  bulkGradeVisibleModal('p1');
  await bulkSubmitPromise;
  document.querySelectorAll = bulkOriginalQuerySelectorAll;
  modal = bulkOriginalModal;
  request = bulkOriginalRequest;
  return sentBulkRequest;
})()`);
check(bulkGradeRequest.path === '/api/grades/import' && bulkGradeRequest.body.activities[0].grades.length === 2, 'La calificación masiva utiliza únicamente los alumnos mostrados');
check(bulkGradeRequest.body.activities[0].grades.every((item) => item.grade === 8.5) && bulkGradeRequest.body.publish === true, 'La calificación y publicación elegidas se aplican a todo el filtro');

// ---- El alumno ve su equipo ----
run(`me = { id: 'u-luis', role: 'student' };`);
check(run("teamBannerHtml(current.records[1])").includes('<strong>Equipo 1</strong> (Ana, Luis &lt;b&gt;)'));
run(`me = { id: 'u-sofia', role: 'student' };`);
check(run("teamBannerHtml(current.records[1])").includes('todavía no tienes equipo en "Laboratorio"'));

console.log(`PASS: ${checks} verificaciones de interfaz — categorías con puntos y asistencia, reglas de la calificación final, rúbrica, equipos y exportación.`);
