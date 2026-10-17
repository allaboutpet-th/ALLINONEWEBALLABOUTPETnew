-- Give managers view access to system_settings (export/import tabs)
INSERT INTO role_permissions (role_id, module_id, access_level)
VALUES ('6e9e5b6e-3360-4117-b583-3cfbd3204a37', '7bf83e1b-4481-48ed-8805-ee7d1e6223f8', 'view')
ON CONFLICT (role_id, module_id) DO UPDATE SET access_level = EXCLUDED.access_level;
