-- Demonstration only; never seed production. ROLLBACK preserves the database.
BEGIN;
INSERT INTO users(id,email,full_name,role) VALUES(gen_random_uuid(),'hard-delete-example@example.invalid','Deletion example','author');
DELETE FROM users WHERE email='hard-delete-example@example.invalid';
ROLLBACK;
