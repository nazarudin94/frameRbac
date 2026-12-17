-- Keep menu permission codes in sync with the permission registry.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_menus_permission_code'
          AND conrelid = 'menus'::regclass
    ) THEN
        ALTER TABLE menus
            ADD CONSTRAINT fk_menus_permission_code
            FOREIGN KEY (permission_code)
            REFERENCES permissions (code)
            ON UPDATE CASCADE
            ON DELETE RESTRICT;
    END IF;
END;
$$;

COMMIT;
