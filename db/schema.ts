// Esquema de la base de datos (Cloudflare D1 / SQLite), descrito con Drizzle.
// Las migraciones SQL de drizzle/ son las que realmente se aplican; este archivo las documenta
// y permite generar migraciones futuras. Revisa siempre el SQL que proponga `drizzle-kit generate`.
import { sql } from 'drizzle-orm';
import { check, index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// ---- Personas y acceso ----

export const users = sqliteTable(
  'aula_users',
  {
    id: text('id').primaryKey(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull().default('student'),
    // Subirlo invalida todas las sesiones abiertas de esa persona.
    sessionVersion: integer('session_version').notNull().default(1),
    // Migración 0008: academia y unidad académica del docente (registro de docentes).
    academyId: text('academy_id').references(() => academies.id),
    unitId: text('unit_id').references(() => units.id),
    // Migración 0009: versión del aviso de privacidad aceptada y cuándo.
    privacyVersion: text('privacy_version'),
    privacyAcceptedAt: text('privacy_accepted_at'),
    // Migración 0013: última vez que la persona revisó sus avisos (los avisos se calculan, no se guardan).
    noticesSeenAt: text('notices_seen_at'),
    // Migración 0017: acceso suspendido por la administración (NULL = activo). Se conservan cursos y datos.
    suspendedAt: text('suspended_at'),
    suspendedBy: text('suspended_by'),
    suspendedReason: text('suspended_reason'),
    // Migración 0024: foto de perfil (objeto en R2, pequeño y ya reducido en el navegador) y cuándo se cambió.
    photo: text('photo'),
    photoUpdated: text('photo_updated'),
    // Migración 0026: resumen diario de avisos por correo (1 = sí; se apaga en «Mi perfil») y hasta cuándo se envió.
    emailDigest: integer('email_digest').notNull().default(1),
    digestSentAt: text('digest_sent_at'),
  },
  (t) => [uniqueIndex('aula_users_email').on(t.email)],
);

/**
 * Migración 0019: seguimiento del contenido. Una fila por alumno y material: cuándo lo abrió por primera vez y
 * cuándo lo marcó como completado (NULL = no). Los materiales siguen en aula_records.
 */
export const progress = sqliteTable(
  'aula_progress',
  {
    member: text('member').notNull(),
    record: text('record').notNull(),
    course: text('course').notNull(),
    openedAt: text('opened_at'),
    completedAt: text('completed_at'),
    // Migración 0043 (12.71): la mejor calificación (0 a 10) de la actividad H5P del material y cuándo se obtuvo.
    score: real('score'),
    scoreAt: text('score_at'),
  },
  (t) => [primaryKey({ columns: [t.member, t.record] }), index('aula_progress_course').on(t.course)],
);

/**
 * Migración 0018: avisos leídos uno por uno. Un aviso está leído si es anterior a aula_users.notices_seen_at
 * ("marcar todo como leído", que además vacía esta tabla para esa persona) o si su clave está aquí.
 * La clave incluye la fecha del aviso (tipo:id:fecha): si el elemento cambia, vuelve a aparecer como nuevo.
 */
export const noticeReads = sqliteTable(
  'aula_notice_reads',
  {
    userId: text('user_id').notNull(),
    item: text('item').notNull(),
    readAt: text('read_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.item] })],
);

/**
 * Migración 0017: registro de acciones delicadas de la administración y del personal docente
 * (consultar lo que ve un alumno concreto, suspender o reactivar un acceso, transferir un curso).
 */
export const audit = sqliteTable(
  'aula_audit',
  {
    id: text('id').primaryKey(),
    actor: text('actor').notNull(), // aula_users.id de quien lo hizo
    action: text('action').notNull(), // ver_alumno | suspender | reactivar | transferir_curso
    targetUser: text('target_user'),
    course: text('course'),
    detail: text('detail').notNull().default(''),
    created: text('created').notNull(),
  },
  (t) => [index('aula_audit_target').on(t.targetUser, t.created), index('aula_audit_created').on(t.created)],
);

/** Lista de docentes y administración. Es la fuente de verdad de los roles. */
export const teachers = sqliteTable(
  'aula_teachers',
  {
    email: text('email').primaryKey(),
    name: text('name').notNull(),
    role: text('role').notNull().default('teacher'),
    addedBy: text('added_by'),
    addedAt: text('added_at'),
  },
  () => [check('aula_teachers_role_check', sql`role IN ('teacher','admin')`)],
);

/** Cuentas externas (Google, correo) vinculadas a cada usuario. */
export const identities = sqliteTable(
  'aula_identities',
  {
    provider: text('provider').notNull(),
    subject: text('subject').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    email: text('email').notNull(),
    created: text('created').notNull(),
    lastLogin: text('last_login').notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.subject] }), index('aula_identities_user').on(t.userId)],
);

/**
 * Cada inicio de sesión (un navegador o dispositivo). La cookie lleva su id: cerrar sesión la revoca
 * en el servidor, así que una cookie copiada deja de servir aunque no haya vencido.
 */
export const logins = sqliteTable(
  'aula_logins',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    created: text('created').notNull(),
    expires: text('expires').notNull(),
    revokedAt: text('revoked_at'),
  },
  (t) => [index('aula_logins_user').on(t.userId)],
);

/** Enlaces de acceso por correo (solo se guarda el hash del token). */
export const loginTokens = sqliteTable(
  'aula_login_tokens',
  {
    tokenHash: text('token_hash').primaryKey(),
    email: text('email').notNull(),
    returnTo: text('return_to').notNull().default('/'),
    created: text('created').notNull(),
    expires: text('expires').notNull(),
    usedAt: text('used_at'),
  },
  (t) => [index('aula_login_tokens_email').on(t.email, t.created)],
);

// ---- Cursos e inscripciones ----

export const courses = sqliteTable(
  'aula_courses',
  {
    id: text('id').primaryKey(),
    owner: text('owner').notNull(),
    name: text('name').notNull(),
    groupName: text('group_name').notNull(),
    intro: text('intro').notNull().default(''),
    created: text('created').notNull(),
    // Migración 0008: academia y unidad de quien creó el curso (para clasificar y hacer reportes).
    academyId: text('academy_id').references(() => academies.id),
    unitId: text('unit_id').references(() => units.id),
    // Migración 0010: periodo (por ejemplo "Otoño 2026") y archivo (solo lectura).
    period: text('period').notNull().default(''),
    archivedAt: text('archived_at'),
    // Migración 0033: un curso oculto conserva todo, pero no aparece ni se abre para sus alumnos.
    studentVisible: integer('student_visible').notNull().default(1),
    // Migración 0030: portada propia (llave de R2 `portadas/<curso>/<uuid>.<ext>`, su fecha de cambio) y color (1 a 6; 0 = automático).
    cover: text('cover'),
    coverUpdated: text('cover_updated'),
    theme: integer('theme').notNull().default(0),
    // Migración 0039 (12.67): configuración de constancias en JSON ('' = sin constancias; ver src/server/constancias.js).
    certificate: text('certificate').notNull().default(''),
    // Migración 0040 (12.68): código para unirse ('' = sin código; índice único parcial). Nunca sale en las respuestas del curso.
    joinCode: text('join_code').notNull().default(''),
  },
  (t) => [index('aula_courses_owner').on(t.owner)],
);

// ---- Registro de docentes: catálogo de academias y unidades, y solicitudes (migración 0008) ----

/** Academias (por ejemplo, Física, Matemáticas). Se desactivan en lugar de borrarse. */
export const academies = sqliteTable(
  'aula_academies',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    active: integer('active').notNull().default(1),
    created: text('created').notNull(),
  },
  (t) => [uniqueIndex('aula_academies_name').on(t.name), check('aula_academies_active_check', sql`active IN (0, 1)`)],
);

/** Unidades académicas (preparatorias, facultades o sedes del complejo regional). */
export const units = sqliteTable(
  'aula_units',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    active: integer('active').notNull().default(1),
    created: text('created').notNull(),
  },
  (t) => [uniqueIndex('aula_units_name').on(t.name), check('aula_units_active_check', sql`active IN (0, 1)`)],
);

/** Solicitudes para ser docente: la administración las aprueba o rechaza. */
export const teacherRequests = sqliteTable(
  'aula_teacher_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id),
    email: text('email').notNull(),
    name: text('name').notNull(),
    academyId: text('academy_id')
      .notNull()
      .references(() => academies.id),
    unitId: text('unit_id')
      .notNull()
      .references(() => units.id),
    subjects: text('subjects').notNull().default(''),
    message: text('message').notNull().default(''),
    status: text('status').notNull().default('pending'),
    reason: text('reason').notNull().default(''),
    created: text('created').notNull(),
    decidedBy: text('decided_by'),
    decidedAt: text('decided_at'),
  },
  (t) => [
    index('aula_teacher_requests_status').on(t.status, t.created),
    // Una sola solicitud pendiente por persona.
    uniqueIndex('aula_teacher_requests_pending').on(t.userId).where(sql`status = 'pending'`),
    check('aula_teacher_requests_status_check', sql`status IN ('pending', 'approved', 'rejected')`),
  ],
);

export const deletedCourses = sqliteTable('aula_deleted_courses', {
  course: text('course').primaryKey(),
  deletedBy: text('deleted_by').notNull(),
  deletedAt: text('deleted_at').notNull(),
});

export const members = sqliteTable(
  'aula_members',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    email: text('email').notNull(),
    userId: text('user_id'),
    name: text('name').notNull(),
    matricula: text('matricula').notNull().default(''),
    role: text('role').notNull().default('student'),
    // Migración 0023: sección del alumno dentro del curso (id de aula_sections; '' = sin sección).
    section: text('section').notNull().default(''),
  },
  (t) => [uniqueIndex('aula_members_course_email').on(t.course, t.email), index('aula_members_user').on(t.userId)],
);

// ---- Contenido libre (unidades, materiales, avisos, foros, publicaciones, equipos, evaluaciones) ----

export const records = sqliteTable(
  'aula_records',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    kind: text('kind').notNull(),
    author: text('author').notNull(),
    data: text('data').notNull(),
    revision: integer('revision').notNull().default(1),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
    // Papelera: un elemento eliminado conserva sus datos y puede restaurarse (NULL = activo).
    deletedAt: text('deleted_at'),
    deletedBy: text('deleted_by'),
  },
  (t) => [index('aula_records_course_kind').on(t.course, t.kind)],
);

export const files = sqliteTable(
  'aula_files',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    owner: text('owner').notNull(),
    scope: text('scope').notNull(),
    name: text('name').notNull(),
    size: integer('size').notNull(),
    mime: text('mime').notNull(),
    created: text('created').notNull(),
    // Migración 0010: objeto en R2. NULL = el id del archivo. Los cursos copiados comparten el objeto original.
    r2Key: text('r2_key'),
  },
  (t) => [index('aula_files_course').on(t.course)],
);

// ---- Actividades y calificaciones (normalizadas desde la versión 9) ----

export const tasks = sqliteTable(
  'aula_tasks',
  {
    id: text('id').primaryKey(),
    course: text('course')
      .notNull()
      .references(() => courses.id),
    author: text('author').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull().default(''),
    visible: integer('visible').notNull().default(1),
    submissionMode: text('submission_mode').notNull().default('both'),
    maxFiles: integer('max_files').notNull().default(5),
    extensions: text('extensions').notNull().default('[]'), // arreglo JSON, p. ej. ["pdf","docx"]
    fileIds: text('file_ids').notNull().default('[]'), // arreglo JSON de aula_files.id
    allowResubmit: integer('allow_resubmit').notNull().default(1),
    due: text('due').notNull().default(''),
    startAt: text('start_at').notNull().default(''),
    endAt: text('end_at').notNull().default(''),
    weight: real('weight'), // porcentaje en la calificación final; NULL = sin ponderar
    // Migración 0005.
    category: text('category').references(() => gradeCategories.id, { onDelete: 'set null' }),
    points: real('points').notNull().default(1), // valor dentro de su categoría
    // Migración 0037 (12.51): sobre cuánto se captura la calificación en el libro (se guarda sobre 10).
    maxScore: real('max_score').notNull().default(10),
    rubric: text('rubric').references(() => rubrics.id, { onDelete: 'set null' }),
    groupCategory: text('group_category').notNull().default(''), // '' = entrega individual
    // Migración 0025: secciones a las que va dirigida (JSON con ids de aula_sections; '' o '[]' = todas).
    sections: text('sections').notNull().default(''),
    // Migración 0028: 1 = solo la ven los alumnos con acceso especial (una fila en aula_extensions).
    specialOnly: integer('special_only').notNull().default(0),
    // 12.82: 1 = sus entregas se revisan con el detector de similitud (en el navegador del docente).
    similarity: integer('similarity').notNull().default(0),
    // Migración 0029: la actividad califica la participación en un foro (id del foro en aula_records; NULL = no).
    forum: text('forum'),
    // Migración 0029: condiciones de liberación (JSON { mode: 'all'|'any', items: [{ type, target, value }] }; '' = ninguna).
    conditions: text('conditions').notNull().default(''),
    // Papelera (migración 0007): la actividad eliminada conserva entregas y calificaciones.
    deletedAt: text('deleted_at'),
    deletedBy: text('deleted_by'),
    revision: integer('revision').notNull().default(1),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [
    index('aula_tasks_course').on(t.course),
    check('aula_tasks_visible_check', sql`visible IN (0, 1)`),
    check('aula_tasks_mode_check', sql`submission_mode IN ('files', 'text', 'both')`),
    check('aula_tasks_max_files_check', sql`max_files BETWEEN 1 AND 5`),
    check('aula_tasks_extensions_check', sql`json_valid(extensions)`),
    check('aula_tasks_file_ids_check', sql`json_valid(file_ids)`),
    check('aula_tasks_resubmit_check', sql`allow_resubmit IN (0, 1)`),
    check('aula_tasks_weight_check', sql`weight IS NULL OR (weight >= 0 AND weight <= 100)`),
    check('aula_tasks_points_check', sql`points > 0 AND points <= 1000`),
  ],
);

/** Una fila por curso con ponderaciones guardadas; `revision` protege contra ediciones simultáneas. */
export const gradeSettings = sqliteTable(
  'aula_grade_settings',
  {
    course: text('course')
      .primaryKey()
      .references(() => courses.id),
    revision: integer('revision').notNull().default(1),
    updated: text('updated').notNull(),
    updatedBy: text('updated_by').notNull(),
    // Migración 0005: cómo se calcula y reglas de la calificación final.
    scheme: text('scheme').notNull().default('tasks'), // tasks | categories
    finalDecimals: integer('final_decimals').notNull().default(1),
    finalRounding: text('final_rounding').notNull().default('half_up'), // half_up | down
    passingGrade: real('passing_grade').notNull().default(6),
    failingAs: real('failing_as'), // p. ej. 5; NULL = la calculada
    missingAsZero: integer('missing_as_zero').notNull().default(0),
    // Migración 0031: parciales (JSON [{ id, name, weight }]; '' = sin parciales). Su peso es sobre la calificación final.
    terms: text('terms').notNull().default(''),
    // Migración 0035: orden de las columnas del libro (JSON con ids de actividades; '' = por fecha de creación).
    columnOrder: text('column_order').notNull().default(''),
  },
  () => [
    check('aula_grade_settings_scheme_check', sql`scheme IN ('tasks', 'categories')`),
    check('aula_grade_settings_decimals_check', sql`final_decimals IN (0, 1, 2)`),
    check('aula_grade_settings_rounding_check', sql`final_rounding IN ('half_up', 'down')`),
    check('aula_grade_settings_passing_check', sql`passing_grade BETWEEN 0 AND 10`),
    check('aula_grade_settings_failing_check', sql`failing_as IS NULL OR failing_as BETWEEN 0 AND 10`),
    check('aula_grade_settings_missing_check', sql`missing_as_zero IN (0, 1)`),
  ],
);

// Categorías con pesos (migración 0005).
export const gradeCategories = sqliteTable(
  'aula_grade_categories',
  {
    id: text('id').primaryKey(),
    course: text('course')
      .notNull()
      .references(() => courses.id),
    name: text('name').notNull(),
    weight: real('weight').notNull(),
    source: text('source').notNull().default('tasks'), // tasks | attendance
    position: integer('position').notNull().default(0),
    // Migración 0031: parcial al que pertenece (id dentro de aula_grade_settings.terms; '' = toda la materia).
    // Dentro de un parcial, su peso es sobre ese parcial.
    term: text('term').notNull().default(''),
    // Migración 0031: 'manual' (cada elemento pesa según su valor) o 'equal' (todos pesan igual).
    distribution: text('distribution').notNull().default('manual'),
    // Migración 0031: calificaciones más bajas / más altas que no cuentan (por alumno).
    dropLow: integer('drop_low').notNull().default(0),
    dropHigh: integer('drop_high').notNull().default(0),
    // Migración 0038 (12.56): sobre cuánto se captura el subtotal del rubro (se guarda sobre 10).
    maxScore: real('max_score').notNull().default(10),
    updated: text('updated').notNull(),
  },
  (t) => [
    index('aula_grade_categories_course').on(t.course),
    check('aula_grade_categories_weight_check', sql`weight >= 0 AND weight <= 100`),
    check('aula_grade_categories_source_check', sql`source IN ('tasks', 'attendance')`),
  ],
);

// Rúbricas de cada docente; shared = 1 las pone en el banco de la Academia (migración 0005).
export const rubrics = sqliteTable(
  'aula_rubrics',
  {
    id: text('id').primaryKey(),
    owner: text('owner')
      .notNull()
      .references(() => users.id),
    title: text('title').notNull(),
    definition: text('definition').notNull(), // { levels: [{ name, points }], criteria: [{ name, descriptors }] }
    shared: integer('shared').notNull().default(0),
    revision: integer('revision').notNull().default(1),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [
    index('aula_rubrics_owner').on(t.owner),
    check('aula_rubrics_definition_check', sql`json_valid(definition)`),
    check('aula_rubrics_shared_check', sql`shared IN (0, 1)`),
  ],
);

/** Entrega de un alumno y su calificación (o calificación manual sin entrega). */
export const submissions = sqliteTable(
  'aula_submissions',
  {
    id: text('id').primaryKey(),
    course: text('course')
      .notNull()
      .references(() => courses.id),
    task: text('task')
      .notNull()
      .references(() => tasks.id),
    member: text('member')
      .notNull()
      .references(() => members.id),
    author: text('author').notNull(),
    body: text('body').notNull().default(''),
    fileIds: text('file_ids').notNull().default('[]'),
    submitted: text('submitted').notNull().default(''),
    late: integer('late').notNull().default(0),
    manual: integer('manual').notNull().default(0),
    grade: real('grade'), // escala 0 a 10; NULL = sin calificar
    feedback: text('feedback').notNull().default(''),
    // 0 = borrador que el alumno aún no ve (fase 1). Las calificaciones anteriores quedaron en 1.
    published: integer('published').notNull().default(1),
    // Copia de la evaluación con rúbrica tal como se calificó (migración 0005).
    rubricScores: text('rubric_scores'),
    gradedBy: text('graded_by'),
    gradedAt: text('graded_at'),
    revision: integer('revision').notNull().default(1),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [
    uniqueIndex('aula_submissions_task_member').on(t.task, t.member),
    index('aula_submissions_course').on(t.course),
    check('aula_submissions_file_ids_check', sql`json_valid(file_ids)`),
    check('aula_submissions_late_check', sql`late IN (0, 1)`),
    check('aula_submissions_manual_check', sql`manual IN (0, 1)`),
    check('aula_submissions_grade_check', sql`grade IS NULL OR (grade >= 0 AND grade <= 10)`),
    check('aula_submissions_published_check', sql`published IN (0, 1)`),
    check('aula_submissions_rubric_check', sql`rubric_scores IS NULL OR json_valid(rubric_scores)`),
  ],
);

// ---- Asistencia (migración 0003) ---------------------------------------------------------------

export const attendanceSettings = sqliteTable(
  'aula_attendance_settings',
  {
    course: text('course').primaryKey().references(() => courses.id),
    minPercent: real('min_percent').notNull().default(80),
    // Cuántos retardos equivalen a una falta (0 = el retardo cuenta como asistencia).
    latesPerAbsence: integer('lates_per_absence').notNull().default(0),
    // 'present': la falta justificada cuenta como asistencia; 'excluded': no se toma en cuenta.
    excusedCounts: text('excused_counts').notNull().default('present'),
    updated: text('updated').notNull(),
  },
  () => [
    check('aula_attendance_settings_min_check', sql`min_percent BETWEEN 0 AND 100`),
    check('aula_attendance_settings_lates_check', sql`lates_per_absence BETWEEN 0 AND 10`),
    check('aula_attendance_settings_excused_check', sql`excused_counts IN ('present', 'excluded')`),
  ],
);

export const classSessions = sqliteTable(
  'aula_sessions',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull().references(() => courses.id),
    date: text('date').notNull(), // AAAA-MM-DD
    startTime: text('start_time').notNull().default(''), // HH:MM o vacío
    topic: text('topic').notNull().default(''),
    createdBy: text('created_by').notNull(),
    created: text('created').notNull(),
    // Registro con QR (migración 0004). El código solo existe mientras el registro está abierto.
    checkinCode: text('checkin_code'),
    checkinSecret: text('checkin_secret'),
    checkinPin: text('checkin_pin').notNull().default(''),
    checkinStarted: text('checkin_started'),
    checkinUntil: text('checkin_until'),
    checkinLateMinutes: integer('checkin_late_minutes').notNull().default(0),
    // Migración 0015: registro con código escrito en el pizarrón. 'qr' o 'code' (se valida en el servidor:
    // un CHECK nuevo obligaría a reconstruir la tabla y pondría en riesgo la asistencia guardada).
    checkinMode: text('checkin_mode').notNull().default('qr'),
    // Ubicación del salón (del teléfono del docente) solo mientras el registro está abierto; se borra al cerrarlo.
    checkinLat: real('checkin_lat'),
    checkinLng: real('checkin_lng'),
    checkinAccuracy: real('checkin_accuracy'),
    // Radio permitido en metros (0 = no se revisa la ubicación) y si se rechaza (1) o solo se marca para revisar (0).
    checkinRadius: integer('checkin_radius').notNull().default(0),
    checkinStrict: integer('checkin_strict').notNull().default(0),
    // Red desde la que el docente abrió el registro (prefijo de IP), como indicio adicional.
    checkinNetwork: text('checkin_network'),
    // Migración 0023: sesión de una sección ('' = de todo el curso). Dos secciones pueden tener clase a la misma hora.
    section: text('section').notNull().default(''),
  },
  (t) => [
    uniqueIndex('aula_sessions_course_date_time_section').on(t.course, t.date, t.startTime, t.section),
    uniqueIndex('aula_sessions_checkin_code').on(t.checkinCode).where(sql`checkin_code IS NOT NULL`),
    // 12.119: pases de lista por completar (tarea de cada 5 minutos).
    index('aula_sessions_open_checkin').on(t.checkinUntil).where(sql`checkin_secret IS NOT NULL`),
    check('aula_sessions_late_check', sql`checkin_late_minutes BETWEEN 0 AND 240`),
    check('aula_sessions_date_check', sql`date GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'`),
    check('aula_sessions_time_check', sql`start_time = '' OR start_time GLOB '[0-2][0-9]:[0-5][0-9]'`),
  ],
);

export const attendance = sqliteTable(
  'aula_attendance',
  {
    session: text('session')
      .notNull()
      .references(() => classSessions.id, { onDelete: 'cascade' }),
    member: text('member')
      .notNull()
      .references(() => members.id),
    status: text('status').notNull(), // present | late | absent | excused
    note: text('note').notNull().default(''),
    updatedBy: text('updated_by').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.session, t.member] }),
    index('aula_attendance_member').on(t.member),
    check('aula_attendance_status_check', sql`status IN ('present', 'late', 'absent', 'excused')`),
  ],
);

/** Intento de evaluación (uno por alumno). La evaluación en sí vive en aula_records. */
// Cada registro con QR: teléfono usado, PIN fallidos y momento del registro (migración 0004).
export const checkins = sqliteTable(
  'aula_checkins',
  {
    session: text('session')
      .notNull()
      .references(() => classSessions.id, { onDelete: 'cascade' }),
    member: text('member')
      .notNull()
      .references(() => members.id),
    device: text('device').notNull(),
    failures: integer('failures').notNull().default(0),
    checkedIn: text('checked_in'),
    // Migración 0015: solo la distancia al salón (nunca las coordenadas del alumno), la precisión y si coincidió la red.
    distance: integer('distance'),
    accuracy: integer('accuracy'),
    sameNetwork: integer('same_network'),
    // Motivo por el que el registro quedó "por revisar" ('' si no hay nada que revisar) y quién lo confirmó.
    flag: text('flag').notNull().default(''),
    reviewedBy: text('reviewed_by'),
  },
  (t) => [
    primaryKey({ columns: [t.session, t.member] }),
    // Un teléfono solo puede registrar a un alumno por sesión.
    uniqueIndex('aula_checkins_device').on(t.session, t.device).where(sql`checked_in IS NOT NULL`),
    check('aula_checkins_failures_check', sql`failures >= 0`),
  ],
);

export const attempts = sqliteTable(
  'aula_attempts',
  {
    id: text('id').primaryKey(),
    course: text('course')
      .notNull()
      .references(() => courses.id),
    quiz: text('quiz')
      .notNull()
      .references(() => records.id),
    userId: text('user_id').notNull(),
    name: text('name').notNull(),
    answers: text('answers').notNull(),
    correct: integer('correct').notNull(),
    total: integer('total').notNull(),
    score: real('score').notNull(),
    created: text('created').notNull(),
    // Migración 0012: número de intento (varios intentos) y detalle por pregunta (valores y si fue correcta).
    attempt: integer('attempt').notNull().default(1),
    details: text('details'),
    // Migración 0016 (modo examen): resumen de salidas de la pantalla, ubicación y eventos del intento.
    integrity: text('integrity'),
  },
  (t) => [
    uniqueIndex('aula_attempts_quiz_user_attempt').on(t.quiz, t.userId, t.attempt),
    index('aula_attempts_course').on(t.course),
    check('aula_attempts_answers_check', sql`json_valid(answers)`),
    check('aula_attempts_total_check', sql`total > 0`),
    check('aula_attempts_score_check', sql`score >= 0 AND score <= 10`),
  ],
);

/** Migración 0011: prórroga de una actividad para un alumno (nueva fecha de vencimiento y de cierre). */
export const extensions = sqliteTable(
  'aula_extensions',
  {
    task: text('task')
      .notNull()
      .references(() => tasks.id),
    member: text('member')
      .notNull()
      .references(() => members.id),
    due: text('due').notNull().default(''),
    endAt: text('end_at').notNull().default(''),
    reason: text('reason').notNull().default(''),
    createdBy: text('created_by').notNull(),
    created: text('created').notNull(),
    // Migración 0028 (acceso especial): desde cuándo puede entregar ese alumno ('' = la fecha general).
    startAt: text('start_at').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.task, t.member] })],
);

/** Migración 0012: inicio de cada intento de evaluación (para el tiempo límite; no se reinicia al recargar). */
export const attemptStarts = sqliteTable(
  'aula_attempt_starts',
  {
    quiz: text('quiz').notNull(),
    userId: text('user_id').notNull(),
    attempt: integer('attempt').notNull(),
    started: text('started').notNull(),
    // Migración 0016 (modo examen): respuestas guardadas mientras se contesta, pregunta actual (sin regresar),
    // salidas de la pantalla y motivo "por revisar" de la ubicación (solo la distancia, nunca coordenadas).
    progress: text('progress'),
    position: integer('position').notNull().default(0),
    events: text('events').notNull().default('[]'),
    flag: text('flag').notNull().default(''),
    distance: integer('distance'),
    // Migración 0020 (bloqueo al salir): desde cuándo está fuera de la página, si quedó bloqueado, el código que el
    // docente ve en su monitor para dejarlo continuar, códigos equivocados y cuántas veces se bloqueó.
    awaySince: text('away_since'),
    lockedAt: text('locked_at'),
    unlockCode: text('unlock_code'),
    unlockFailures: integer('unlock_failures').notNull().default(0),
    locks: integer('locks').notNull().default(0),
    // Migración 0021: sesión (dispositivo) donde se está contestando. Entrar desde otra sesión bloquea el intento.
    sessionId: text('session_id'),
    // Migración 0049 (12.91): última vez que el servidor supo del intento (guardado o latido). Un silencio largo es
    // pérdida de conexión (modo avión) y se ve en el monitor.
    lastSeen: text('last_seen'),
  },
  // El índice por usuario permite saber en cada solicitud, sin recorrer la tabla, si la persona tiene un examen abierto.
  (t) => [primaryKey({ columns: [t.quiz, t.userId, t.attempt] }), index('aula_attempt_starts_user').on(t.userId, t.started)],
);

/** Migración 0016: contraseñas equivocadas al empezar un examen (a las 10 se bloquea hasta que el docente lo libere). */
export const examTries = sqliteTable(
  'aula_exam_tries',
  {
    quiz: text('quiz').notNull(),
    userId: text('user_id').notNull(),
    failures: integer('failures').notNull().default(0),
    // Migración 0032: fallos del último minuto (máximo 5 por minuto, además del bloqueo a los 10).
    recent: integer('recent').notNull().default(0),
    lastFailure: text('last_failure').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.quiz, t.userId] })],
);

/** Migración 0014: historial de calificaciones (quién cambió qué y cuándo, con el valor anterior). */
export const gradeHistory = sqliteTable(
  'aula_grade_history',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    task: text('task').notNull(),
    member: text('member').notNull(),
    oldGrade: real('old_grade'),
    newGrade: real('new_grade'),
    oldPublished: integer('old_published'),
    newPublished: integer('new_published'),
    feedbackChanged: integer('feedback_changed').notNull().default(0),
    reason: text('reason').notNull(),
    changedBy: text('changed_by').notNull(),
    changedAt: text('changed_at').notNull(),
  },
  (t) => [index('aula_grade_history_lookup').on(t.course, t.task, t.member)],
);

/**
 * Migración 0022: banco de preguntas. Cada docente guarda preguntas (con la misma forma que en una evaluación) por
 * tema, para reutilizarlas en cualquier curso y semestre; `shared` las muestra a los docentes de su misma academia.
 * Una evaluación guarda su propia copia: cambiar o borrar una pregunta del banco no altera evaluaciones ni intentos.
 * `fingerprint` (SHA-256 de la pregunta sin imagen) evita guardar dos veces la misma pregunta.
 */
export const questionBank = sqliteTable(
  'aula_question_bank',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id),
    topic: text('topic').notNull().default(''),
    question: text('question').notNull(),
    fingerprint: text('fingerprint').notNull(),
    shared: integer('shared').notNull().default(0),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [index('aula_question_bank_owner').on(t.ownerId, t.topic), index('aula_question_bank_fingerprint').on(t.ownerId, t.fingerprint), index('aula_question_bank_shared').on(t.shared, t.ownerId)],
);

/**
 * Migración 0023: secciones de un curso (por ejemplo 5AV, 5BV y 5CV de Física I): un solo curso con el mismo
 * contenido, y alumnos, asistencia, calificaciones y fechas que se filtran o ajustan por sección.
 */
export const sections = sqliteTable(
  'aula_sections',
  {
    id: text('id').primaryKey(),
    course: text('course')
      .notNull()
      .references(() => courses.id),
    name: text('name').notNull(),
    position: integer('position').notNull().default(0),
    created: text('created').notNull(),
    // Migración 0045 (12.74): código para unirse a esta sección ('' = sin código; índice único parcial). Nunca sale al alumno.
    joinCode: text('join_code').notNull().default(''),
  },
  (t) => [uniqueIndex('aula_sections_course_name').on(t.course, t.name)],
);

/**
 * Migración 0023: fechas de una actividad o evaluación para una sección (cada grupo presenta a su hora).
 * Actividades: inicio, vencimiento y cierre. Evaluaciones: `start_at` = se abre, `end_at` = se cierra.
 * Vacío = la fecha general. Una prórroga individual sigue mandando sobre la de la sección.
 */
export const sectionDates = sqliteTable(
  'aula_section_dates',
  {
    item: text('item').notNull(),
    section: text('section')
      .notNull()
      .references(() => sections.id),
    course: text('course').notNull(),
    startAt: text('start_at').notNull().default(''),
    due: text('due').notNull().default(''),
    endAt: text('end_at').notNull().default(''),
    updated: text('updated').notNull(),
    // Migración 0027: código para empezar la evaluación en esa sección (lo dicta el docente; nunca llega al alumno).
    code: text('code').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.item, t.section] }), index('aula_section_dates_course').on(t.course)],
);

/** Migración 0026: correos enviados por día (para no pasar el límite diario de Gmail) y la última corrida del resumen. */
export const mailLog = sqliteTable('aula_mail_log', {
  day: text('day').primaryKey(), // AAAA-MM-DD (UTC)
  sent: integer('sent').notNull().default(0),
  lastRun: text('last_run'),
  lastError: text('last_error'),
});

/**
 * Migración 0027 (también): historial de inicios de sesión (aula_logins solo conserva las sesiones vigentes; esta tabla guarda
 * cada inicio para siempre) y los ingresos de cada persona a cada curso (una visita nueva tras 30 min sin actividad).
 */
export const loginLog = sqliteTable(
  'aula_login_log',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    at: text('at').notNull(),
  },
  (t) => [index('aula_login_log_user').on(t.userId, t.at)],
);

export const courseAccess = sqliteTable(
  'aula_course_access',
  {
    course: text('course').notNull(),
    userId: text('user_id').notNull(),
    visits: integer('visits').notNull().default(1),
    firstAt: text('first_at').notNull(),
    lastAt: text('last_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.course, t.userId] })],
);

/**
 * Migración 0028: acceso especial en evaluaciones (como en actividades, aula_extensions): para un alumno, otro horario
 * ('' = el de su sección o el general), minutos extra en el tiempo límite e intentos adicionales.
 */
export const quizAccess = sqliteTable(
  'aula_quiz_access',
  {
    quiz: text('quiz')
      .notNull()
      .references(() => records.id),
    member: text('member')
      .notNull()
      .references(() => members.id),
    course: text('course').notNull(),
    startAt: text('start_at').notNull().default(''),
    endAt: text('end_at').notNull().default(''),
    extraMinutes: integer('extra_minutes').notNull().default(0),
    extraAttempts: integer('extra_attempts').notNull().default(0),
    reason: text('reason').notNull().default(''),
    createdBy: text('created_by').notNull(),
    created: text('created').notNull(),
  },
  (t) => [primaryKey({ columns: [t.quiz, t.member] }), index('aula_quiz_access_course').on(t.course)],
);

/**
 * Migración 0029: foros (12.23). Por persona y foro o hilo: si lo sigue (avisos de publicaciones nuevas) y cuándo lo
 * leyó por última vez (para marcar lo nuevo).
 */
export const forumState = sqliteTable(
  'aula_forum_state',
  {
    userId: text('user_id').notNull(),
    course: text('course').notNull(),
    item: text('item').notNull(), // id del foro o de la publicación que abre el hilo
    follow: integer('follow').notNull().default(0),
    readAt: text('read_at').notNull().default(''),
  },
  (t) => [primaryKey({ columns: [t.userId, t.item] }), index('aula_forum_state_course').on(t.course, t.userId)],
);

/**
 * Migración 0036 (12.30): total de bytes de la plataforma, una sola fila (ver storageTotal() en src/server/api.js).
 * La misma migración, escrita a mano como la 0034, agrega índices para leer menos filas de D1: entregas por calificar y
 * recientes por curso (parciales), inscripción por (user_id, course) y archivos por (course, owner).
 */
export const storage = sqliteTable(
  'aula_storage',
  {
    id: integer('id').primaryKey(),
    bytes: integer('bytes').notNull(),
    countedAt: text('counted_at').notNull(),
  },
  () => [check('aula_storage_id_check', sql`id = 1`)],
);

/**
 * Migración 0039 (12.67): constancias emitidas. El folio (id) aparece en el PDF y en su código QR, que lleva a la página
 * pública /constancia/<folio>. Copia nombre, curso, horas y firmante al emitirla: no cambia si después se edita el curso.
 * Sin llaves foráneas a propósito: la verificación debe seguir funcionando aunque se elimine el curso.
 */
export const certificates = sqliteTable(
  'aula_certificates',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    memberId: text('member_id').notNull(),
    userId: text('user_id'),
    name: text('name').notNull(),
    courseName: text('course_name').notNull(),
    hours: real('hours'),
    grade: real('grade'),
    signer: text('signer').notNull().default(''),
    issuedAt: text('issued_at').notNull(),
    issuedBy: text('issued_by').notNull(),
    revokedAt: text('revoked_at'),
  },
  (t) => [uniqueIndex('aula_certificates_member').on(t.course, t.memberId)],
);

/**
 * Migración 0041 (12.69): anotaciones del docente sobre un archivo de entrega (PDF o imagen). `data` guarda, por página,
 * trazos de pluma, recuadros resaltados y comentarios numerados, en coordenadas relativas al ancho de la página
 * (ver src/server/anotaciones.js). El alumno las ve cuando la calificación de esa entrega está publicada.
 */
export const annotations = sqliteTable(
  'aula_annotations',
  {
    fileId: text('file_id').primaryKey(),
    course: text('course').notNull(),
    data: text('data').notNull(),
    updated: text('updated').notNull(),
    updatedBy: text('updated_by').notNull(),
  },
  (t) => [index('aula_annotations_course').on(t.course)],
);

/**
 * Migración 0042 (12.70): mensajes directos. Una conversación por inscripción (`member`) entre el alumno y quienes
 * enseñan en el curso; `from_teacher` dice quién escribió. `aula_message_threads` guarda hasta cuándo leyó cada lado.
 */
export const messages = sqliteTable(
  'aula_messages',
  {
    id: text('id').primaryKey(),
    course: text('course').notNull(),
    member: text('member').notNull(),
    fromTeacher: integer('from_teacher').notNull(),
    author: text('author').notNull(),
    authorName: text('author_name').notNull(),
    body: text('body').notNull(),
    created: text('created').notNull(),
  },
  (t) => [index('aula_messages_member').on(t.member, t.created), index('aula_messages_course').on(t.course, t.created)],
);

export const messageThreads = sqliteTable('aula_message_threads', {
  member: text('member').primaryKey(),
  course: text('course').notNull(),
  studentReadAt: text('student_read_at').notNull().default(''),
  teacherReadAt: text('teacher_read_at').notNull().default(''),
});

/**
 * Migración 0044 (12.72): notificaciones Web Push. `aula_push_subscriptions` (una por navegador, ligada a la sesión
 * `sid` de aula_logins con la que se activó), `aula_push_queue` (avisos por enviar, uno por navegador) y
 * `aula_push_meta` (llave VAPID cifrada con SESSION_SECRET y el día de los últimos recordatorios).
 */
export const pushSubscriptions = sqliteTable(
  'aula_push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    sid: text('sid').notNull(),
    endpoint: text('endpoint').notNull(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    origin: text('origin').notNull(),
    created: text('created').notNull(),
    updated: text('updated').notNull(),
  },
  (t) => [uniqueIndex('aula_push_subscriptions_endpoint').on(t.endpoint), index('aula_push_subscriptions_user').on(t.userId)],
);

export const pushQueue = sqliteTable('aula_push_queue', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  endpoint: text('endpoint').notNull(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  origin: text('origin').notNull(),
  payload: text('payload').notNull(),
  expires: text('expires').notNull(),
  created: text('created').notNull(),
});

export const pushMeta = sqliteTable('aula_push_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * Migración 0047 (12.84): informes de similitud guardados. El docente compara las entregas de una actividad en su
 * navegador (src/public/similitud.js) y guarda una fila por entrega: porcentaje total e idéntico, fuentes (`summary`) y
 * los bloques coincidentes por fuente (`data`). `version` es la huella del contenido entregado (si cambia, está desactualizado).
 */
export const similarityReports = sqliteTable(
  'aula_similarity',
  {
    submission: text('submission').primaryKey(),
    course: text('course').notNull(),
    task: text('task').notNull(),
    version: text('version').notNull(),
    total: real('total').notNull(),
    literal: real('literal').notNull(),
    summary: text('summary').notNull(),
    data: text('data').notNull(),
    analyzedAt: text('analyzed_at').notNull(),
    analyzedBy: text('analyzed_by').notNull(),
  },
  (t) => [index('aula_similarity_task').on(t.course, t.task)],
);

/**
 * Migración 0048 (12.88): registro de errores. Una fila por error inesperado del servidor (`api`), de una tarea
 * programada (`tarea`) o del navegador (`cliente`), con el número que ve la persona; `alerta` marca el último aviso por
 * correo. Se guardan 30 días (src/server/errores.js).
 */
export const errorLog = sqliteTable(
  'aula_errors',
  {
    id: text('id').primaryKey(),
    at: text('at').notNull(),
    kind: text('kind').notNull(),
    status: integer('status').notNull().default(500),
    route: text('route').notNull().default(''),
    message: text('message').notNull().default(''),
    userId: text('user_id').notNull().default(''),
    detail: text('detail').notNull().default(''),
  },
  (t) => [index('aula_errors_at').on(t.at)],
);
