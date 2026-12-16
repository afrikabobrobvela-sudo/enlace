-- Enlace 12.119 · Índice para los pases de lista por completar. Solo agrega un índice (sin tocar datos).
-- La tarea de cada 5 minutos busca las clases con registro abierto y vencido (checkin_secret no nulo). Sin este
-- índice revisaba todas las clases de todos los cursos, 288 veces al día, y agotaba el límite diario de lecturas de D1.
CREATE INDEX IF NOT EXISTS `aula_sessions_open_checkin` ON `aula_sessions` (`checkin_until`) WHERE `checkin_secret` IS NOT NULL;
