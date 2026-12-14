-- Коли востаннє запускали «Перевірити на дублікати» саме для цього автора
-- (кнопка на сторінці автора) — показується у вкладці «Автори».
ALTER TABLE artists ADD COLUMN IF NOT EXISTS last_dup_check DATETIME NULL;
