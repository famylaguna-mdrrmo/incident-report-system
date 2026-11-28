-- Run in Supabase SQL Editor after db/schema.sql.
GRANT SELECT ON TABLE public.incidents TO anon;
GRANT INSERT, DELETE ON TABLE public.incidents TO anon;
GRANT SELECT ON TABLE public.system_master_data TO anon;
GRANT INSERT, DELETE ON TABLE public.system_master_data TO anon;

GRANT SELECT ON public.incidents TO anon;
GRANT SELECT ON public.system_master_data TO anon;

ALTER TABLE public.incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.system_master_data ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_incidents" ON public.incidents;
CREATE POLICY "public_read_incidents"
ON public.incidents FOR SELECT
TO anon
USING (true);

DROP POLICY IF EXISTS "public_read_master_data" ON public.system_master_data;
CREATE POLICY "public_read_master_data"
ON public.system_master_data FOR SELECT
TO anon
USING (true);

-- Desktop application write access through the public publishable key.
-- Run these policies only when the publishable key is used for authorized control apps.
DROP POLICY IF EXISTS "desktop_insert_incidents" ON public.incidents;
CREATE POLICY "desktop_insert_incidents"
ON public.incidents FOR INSERT
TO anon
WITH CHECK (true);

DROP POLICY IF EXISTS "desktop_delete_incidents" ON public.incidents;
CREATE POLICY "desktop_delete_incidents"
ON public.incidents FOR DELETE
TO anon
USING (true);

DROP POLICY IF EXISTS "desktop_insert_master_data" ON public.system_master_data;
CREATE POLICY "desktop_insert_master_data"
ON public.system_master_data FOR INSERT
TO anon
WITH CHECK (true);

DROP POLICY IF EXISTS "desktop_delete_master_data" ON public.system_master_data;
CREATE POLICY "desktop_delete_master_data"
ON public.system_master_data FOR DELETE
TO anon
USING (true);
