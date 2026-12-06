-- Apply and COMMIT before 044: PostgreSQL enum additions need a committed transaction.
ALTER TYPE user_role ADD VALUE IF NOT EXISTS 'editor_in_chief';
ALTER TYPE article_status ADD VALUE IF NOT EXISTS 'approved';
