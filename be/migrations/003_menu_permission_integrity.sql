-- Keep menu permission codes in sync with the permission registry.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_menus_permission_code'
          AND conrelid = 'public.menus'::regclass
    ) THEN
        ALTER TABLE public.menus
            ADD CONSTRAINT fk_menus_permission_code
            FOREIGN KEY (permission_code)
            REFERENCES public.permissions (code)
            ON UPDATE CASCADE
            ON DELETE RESTRICT;
    END IF;
END;
$$;

COMMIT;
