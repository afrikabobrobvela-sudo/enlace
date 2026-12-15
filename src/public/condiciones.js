/* Condiciones de liberación (12.23): en el editor de unidades, materiales, foros, evaluaciones y actividades, quien
 * enseña elige qué debe hacer el alumno antes de ver el elemento (completar o abrir un material, entregar o aprobar
 * una actividad, contestar o aprobar una evaluación). El servidor decide qué ve cada alumno; aquí solo se editan y se
 * describen. `save()` (app.js) lee el editor abierto por su cuenta, como el selector de secciones. */

const CONDITION_LABELS = {
  material_done: 'Completó el material',
  material_opened: 'Abrió el material',
  task_submitted: 'Entregó la actividad',
  task_grade: 'Sacó al menos … en la actividad',
  quiz_done: 'Contestó la evaluación',
  quiz_score: 'Sacó al menos … en la evaluación',
  final_below: 'Su calificación final es menor que …',
};
const CONDITION_TARGET = { material_done: 'material', material_opened: 'material', task_submitted: 'task', task_grade: 'task', quiz_done: 'quiz', quiz_score: 'quiz', final_below: null };
const CONDITION_VALUE = ['task_grade', 'quiz_score', 'final_below'];
const CONDITION_OPTION = {
  task_grade: 'Calificación mínima en la actividad',
  quiz_score: 'Calificación mínima en la evaluación',
  final_below: 'Calificación final menor que… (reprobados, para el ordinario)',
};

/* 12.117: «calificación final menor que…». La final se calcula aquí (como en el libro), así que al guardar se anota
 * la lista de alumnos que la cumplen (`members`, con la fecha `at`); el servidor solo revisa la pertenencia. Si las
 * calificaciones cambian después, la página de la evaluación ofrece actualizar la lista. */
function finalGradeOf(memberId) {
  if (typeof studentGrade !== 'function' || typeof courseFinalGrade !== 'function') return null;
  return courseFinalGrade(studentGrade(memberId, { final: true }), gradingSettings().final)?.value ?? null;
}
function failingMembers(below) {
  return (current?.members || []).filter((m) => m.role === 'student').filter((m) => {
    const value = finalGradeOf(m.id);
    return value !== null && value < below;
  }).map((m) => m.id);
}
/** ¿Ya presentó la evaluación (o entregó la actividad) `id`? Quien ya lo hizo no sale de la lista (12.118). */
function alreadyTook(id, memberId) {
  if (!id) return false;
  const m = current?.members.find((x) => x.id === memberId);
  const author = m ? m.user_id || `demo:${m.id}` : null;
  return (current?.records || []).some(
    (r) => (r.kind === 'attempt' && r.data.quiz === id && r.author === author) || (r.kind === 'submission' && r.data.task === id && r.data.member === memberId && r.data.submitted),
  );
}
/** La lista de «calificación final menor que…»: quienes reprueban hoy y, de la lista anterior, quienes ya la presentaron
 * (al mejorar con la recuperación su final sube; si salieran de la lista, dejaría de contarles lo que sacaron). */
function finalListFor(value, id = '', before = []) {
  return [...new Set([...failingMembers(value), ...before.filter((m) => alreadyTook(id, m))])];
}
const finalConditionItem = (value, id = '', before = []) => ({ type: 'final_below', target: '', value, members: finalListFor(value, id, before), at: new Date().toISOString() });
const sameMembers = (a = [], b = []) => a.length === b.length && [...a].sort().join() === [...b].sort().join();

function conditionTargets(type, selfId) {
  return records(CONDITION_TARGET[type])
    .filter((r) => r.id !== selfId)
    .map((r) => ({ id: r.id, title: r.data.title }));
}

function conditionRowHtml(item, selfId) {
  const type = item.type || 'material_done';
  if (type === 'final_below') {
    const value = item.value ?? gradingSettings().final.passing ?? 6;
    const count = failingMembers(value).length;
    return `<div class="cond-row">
    <select data-cond-type aria-label="Condición">${Object.entries(CONDITION_LABELS)
      .map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${esc(CONDITION_OPTION[k] || v)}</option>`)
      .join('')}</select>
    <label class="cond-value">menor que<input data-cond-value type="number" min="0.1" max="10" step="0.1" value="${esc(value)}" aria-label="Calificación final (0 a 10)"></label>
    <button type="button" class="danger-link" data-cond-remove aria-label="Quitar condición">×</button>
    <small class="muted cond-final-note">Con las calificaciones de hoy: ${count} ${count === 1 ? 'alumno' : 'alumnos'}. La lista se guarda al guardar; si las calificaciones cambian, actualízala desde la página de la evaluación.</small></div>`;
  }
  const targets = conditionTargets(type, selfId);
  return `<div class="cond-row">
    <select data-cond-type aria-label="Condición">${Object.entries(CONDITION_LABELS)
      .map(([k, v]) => `<option value="${k}" ${k === type ? 'selected' : ''}>${esc(CONDITION_OPTION[k] || v)}</option>`)
      .join('')}</select>
    <select data-cond-target aria-label="Elemento" required>${targets.length ? '' : '<option value="">No hay elementos de este tipo</option>'}${targets
      .map((t) => `<option value="${esc(t.id)}" ${t.id === item.target ? 'selected' : ''}>${esc(t.title)}</option>`)
      .join('')}${item.target && !targets.some((t) => t.id === item.target) ? '<option value="" selected>(elemento eliminado: elige otro)</option>' : ''}</select>
    ${CONDITION_VALUE.includes(type) ? `<label class="cond-value">mínimo<input data-cond-value type="number" min="0" max="10" step="0.1" value="${esc(item.value ?? 6)}" aria-label="Calificación mínima (0 a 10)"></label>` : ''}
    <button type="button" class="danger-link" data-cond-remove aria-label="Quitar condición">×</button></div>`;
}

/** Editor de condiciones (para cualquier editor de elemento). */
function conditionsEditorHtml(old) {
  const c = old?.data.conditions;
  const items = c?.items || [];
  return `<details class="quiz-settings conditions-editor" data-conditions data-self="${esc(old?.id || '')}" ${items.length ? 'open' : ''}><summary>Condiciones de liberación${items.length ? ` (${items.length})` : ' (opcional)'}</summary>
    <p class="muted">Los alumnos lo verán solo cuando cumplan las condiciones. Si no pones ninguna, lo ven como siempre (con su visibilidad, fecha y sección).</p>
    <label>Se muestra cuando se cumplen<select data-cond-mode><option value="all">todas las condiciones</option><option value="any" ${c?.mode === 'any' ? 'selected' : ''}>cualquiera de ellas</option></select></label>
    <div class="cond-rows">${items.map((x) => conditionRowHtml(x, old?.id)).join('')}</div>
    <button type="button" class="text-btn" data-cond-add>＋ Agregar condición</button></details>`;
}

/** Condiciones escritas en un editor (null si no hay). */
function readConditions(root = document.querySelector('#modal[open] [data-conditions], #taskEditor [data-conditions]')) {
  if (!root) return undefined;
  const items = [...root.querySelectorAll('.cond-row')].map((row) => {
    const type = row.querySelector('[data-cond-type]').value;
    if (type === 'final_below') {
      const self = root.dataset.self || '';
      const before = (find(self)?.data.conditions?.items || []).find((x) => x.type === 'final_below')?.members || [];
      return finalConditionItem(Number(row.querySelector('[data-cond-value]')?.value || 6), self, before);
    }
    const item = { type, target: row.querySelector('[data-cond-target]').value };
    if (CONDITION_VALUE.includes(type)) item.value = Number(row.querySelector('[data-cond-value]')?.value || 0);
    return item;
  });
  if (!items.length) return null;
  if (items.some((x) => !x.target && x.type !== 'final_below')) throw new Error('Elige el elemento de cada condición de liberación (o quítala).');
  return { mode: root.querySelector('[data-cond-mode]').value === 'any' ? 'any' : 'all', items };
}

/** Descripción para quien enseña: «Completó “Lectura 1” y sacó al menos 6 en “Tarea 2”». */
function conditionsSummary(r) {
  const c = r?.data?.conditions;
  if (!c?.items?.length) return '';
  const parts = c.items.map((x) => {
    if (x.type === 'final_below') return conditionItemText(x);
    const title = find(x.target)?.data.title;
    const name = title ? `«${title}»` : '(elemento eliminado)';
    return `${CONDITION_VALUE.includes(x.type) ? CONDITION_LABELS[x.type].replace('…', String(x.value)) : CONDITION_LABELS[x.type]} ${name}`;
  });
  return `${c.mode === 'any' ? 'Cuando cumpla cualquiera: ' : 'Cuando cumpla: '}${parts.join(c.mode === 'any' ? ' o ' : '; ')}`;
}

/** Etiqueta «Con condiciones» (solo quien enseña), con el detalle al pasar el cursor. */
function conditionsTag(r) {
  if (!teaches() || !r?.data?.conditions?.items?.length) return '';
  const broken = r.data.conditions.items.some((x) => x.type !== 'final_below' && !find(x.target));
  return ` <span class="role-pill conditions-pill ${broken ? 'is-broken' : ''}" title="${esc(conditionsSummary(r))}">${broken ? '⚠ Condición rota' : '🔒 Con condiciones'}</span>`;
}

document.addEventListener('click', (e) => {
  const editor = e.target.closest('[data-conditions]');
  if (!editor) return;
  if (e.target.closest('[data-cond-add]')) {
    const rows = editor.querySelector('.cond-rows');
    if (rows.children.length >= 10) return toast('Pon como máximo 10 condiciones.');
    const type = records('material').length ? 'material_done' : records('task').length ? 'task_submitted' : 'quiz_done';
    rows.insertAdjacentHTML('beforeend', conditionRowHtml({ type }, editor.dataset.self));
    dirty = true;
  }
  if (e.target.closest('[data-cond-remove]')) {
    e.target.closest('.cond-row').remove();
    dirty = true;
  }
});
document.addEventListener('change', (e) => {
  if (!e.target.matches('[data-conditions] [data-cond-type]')) return;
  const row = e.target.closest('.cond-row');
  const editor = e.target.closest('[data-conditions]');
  row.outerHTML = conditionRowHtml({ type: e.target.value }, editor.dataset.self);
});

/* ---- Quién cumple las condiciones (12.94) ---------------------------------------------------------------------
 * En la página de una evaluación (o actividad) con condiciones, quien enseña ve cada condición y qué alumnos la
 * cumplen. Misma regla que el servidor (`studentFacts()`/`conditionsMet()` en src/server/condiciones.js): una
 * calificación publicada que capturó quien enseña cuenta como entrega. */

function conditionFactsFor(member) {
  const facts = { member: member.id, opened: new Set(), completed: new Set(), submitted: new Set(), grades: new Map(), scores: new Map() };
  for (const p of current?.progress || []) {
    if (p.member !== member.id) continue;
    if (p.opened_at) facts.opened.add(p.record);
    if (p.completed_at) facts.completed.add(p.record);
  }
  const author = member.user_id || `demo:${member.id}`;
  for (const r of current?.records || []) {
    if (r.kind === 'submission' && r.data.member === member.id) {
      const graded = r.data.published !== false && typeof r.data.grade === 'number';
      if (r.data.submitted || (r.data.manual && graded)) facts.submitted.add(r.data.task);
      if (graded) facts.grades.set(r.data.task, Math.max(facts.grades.get(r.data.task) ?? -1, r.data.grade));
    }
    if (r.kind === 'attempt' && r.author === author && typeof r.data.score === 'number') facts.scores.set(r.data.quiz, Math.max(facts.scores.get(r.data.quiz) ?? -1, r.data.score));
  }
  return facts;
}

function conditionItemMet(x, facts) {
  switch (x.type) {
    case 'material_done':
      return facts.completed.has(x.target);
    case 'material_opened':
      return facts.opened.has(x.target);
    case 'task_submitted':
      return facts.submitted.has(x.target);
    case 'task_grade':
      return (facts.grades.get(x.target) ?? -1) >= x.value;
    case 'quiz_done':
      return facts.scores.has(x.target);
    case 'quiz_score':
      return (facts.scores.get(x.target) ?? -1) >= x.value;
    case 'final_below':
      return Array.isArray(x.members) && x.members.includes(facts.member);
  }
  return false;
}

function conditionItemText(x) {
  if (x.type === 'final_below') {
    const when = x.at ? new Date(x.at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }) : '';
    return `Su calificación final es menor que ${x.value}${when ? ` (lista del ${when}: ${x.members?.length ?? 0})` : ''}`;
  }
  const title = find(x.target)?.data.title;
  return `${CONDITION_VALUE.includes(x.type) ? CONDITION_LABELS[x.type].replace('…', String(x.value)) : CONDITION_LABELS[x.type]} ${title ? `«${title}»` : '(elemento eliminado)'}`;
}

/** Panel para quien enseña: las condiciones del elemento y quién las cumple (alumnos de la vista y de su sección). */
function conditionsStatusHtml(r) {
  const c = r?.data?.conditions;
  if (!teaches() || !c?.items?.length) return '';
  const members = (typeof studentsInView === 'function' ? studentsInView() : current.members.filter((m) => m.role === 'student')).filter((m) =>
    typeof itemApplies === 'function' ? itemApplies(r, m) : true,
  );
  const rows = members.map((m) => {
    const facts = conditionFactsFor(m);
    const missing = c.items.filter((x) => !conditionItemMet(x, facts));
    const ok = c.mode === 'any' ? missing.length < c.items.length : !missing.length;
    return { m, ok, missing };
  });
  const blocked = rows.filter((x) => !x.ok);
  const okRows = rows.filter((x) => x.ok);
  const studentItem = (x) => `<li><b>${esc(x.m.name)}</b>${x.ok ? '' : `<span class="table-subtext">Le falta: ${esc(x.missing.map(conditionItemText).join(c.mode === 'any' ? ' (o) ' : '; '))}</span>`}</li>`;
  const kind = r.kind === 'quiz' ? 'presentar' : 'verlo';
  // 12.117: la lista de reprobados se fijó al guardar; si hoy no coincide con el libro, se ofrece actualizarla.
  const stale = c.items.some((x) => x.type === 'final_below' && !sameMembers(x.members, finalListFor(x.value, r.id, x.members)));
  const refresh = c.items.some((x) => x.type === 'final_below')
    ? `<p class="${stale ? 'cond-status-alert' : 'muted'}">${stale ? 'Las calificaciones finales cambiaron desde que se guardó la lista de reprobados.' : 'La lista de reprobados coincide con el libro.'} <button type="button" class="text-btn" data-cond-refresh="${esc(r.id)}">Actualizar con las calificaciones de hoy</button></p>`
    : '';
  return `<details class="cond-status ${blocked.length ? 'has-blocked' : ''}" ${blocked.length ? 'open' : ''}>
    <summary><span>Condiciones para ${kind}</span> <b>${okRows.length} de ${rows.length}</b> ${rows.length === 1 ? 'alumno las cumple' : 'alumnos las cumplen'}${blocked.length ? ` · <span class="cond-status-alert">${blocked.length} sin acceso</span>` : ''}</summary>
    <ul class="cond-status-rules">${c.items.map((x) => `<li>${esc(conditionItemText(x))}</li>`).join('')}</ul>${refresh}
    <p class="muted">${c.mode === 'any' ? 'Basta con cumplir una.' : 'Debe cumplir todas.'} Quien no las cumple no ve ${r.kind === 'quiz' ? 'la evaluación' : 'el elemento'}. Si un alumno entregó en papel o no tiene teléfono, captura y <b>publica</b> su calificación en esa actividad: cuenta como entregada.</p>
    ${blocked.length ? `<h3>No las cumplen (${blocked.length})</h3><ul class="cond-status-list">${blocked.map(studentItem).join('')}</ul>` : '<p class="real-status">Todos los alumnos cumplen las condiciones.</p>'}
    ${okRows.length && blocked.length ? `<details class="cond-status-ok"><summary>Sí las cumplen (${okRows.length})</summary><ul class="cond-status-list">${okRows.map(studentItem).join('')}</ul></details>` : ''}
  </details>`;
}

/** Actualiza la lista de «calificación final menor que…» con el libro de hoy (12.117). */
async function refreshFinalCondition(id) {
  const r = find(id);
  const c = r?.data?.conditions;
  if (!c?.items?.length) return;
  const items = c.items.map((x) => (x.type === 'final_below' ? finalConditionItem(x.value, r.id, x.members) : x));
  const kind = r.kind === 'task' ? null : r.kind;
  if (!kind) return toast('Actualiza la lista desde el editor de la actividad (Guardar).');
  const saved = await request('/api/record', { course: current.course.id, kind, id: r.id, revision: r.revision, data: { ...r.data, conditions: { mode: c.mode, items } } });
  const i = current.records.findIndex((x) => x.id === saved.id);
  if (i >= 0) current.records[i] = saved;
  toast(`Lista actualizada: ${items.find((x) => x.type === 'final_below').members.length} alumnos con calificación final menor que ${items.find((x) => x.type === 'final_below').value}.`);
  render();
}
document.addEventListener('click', (e) => {
  const button = e.target.closest?.('[data-cond-refresh]');
  if (!button) return;
  button.disabled = true;
  refreshFinalCondition(button.dataset.condRefresh).catch((error) => {
    button.disabled = false;
    toast(error.status === 409 ? 'La evaluación cambió. Recarga la página.' : error.message);
  });
});
