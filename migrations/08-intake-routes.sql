-- 08-intake-routes.sql | KCC Mailroom Tracker
-- Permanent installation: same migration body as COMPLETION_TEST_PASSED.
-- Run the entire file as ONE statement, with database-owner privileges.
-- Prefer staging first; take an approved backup before production installation.
-- No sample records, no backfill, no automatic forwarding rules enabled.
-- Any SQL error aborts the entire statement. Do not rerun after success.
DO $install_intake_routes$
BEGIN
  PERFORM set_config('lock_timeout','5s',true);
  IF to_regclass('public.intake_routes') IS NOT NULL OR to_regclass('public.intake_requests') IS NOT NULL THEN
    RAISE EXCEPTION 'INSTALL_STOPPED: intake tables already exist; inspect before retrying';
  END IF;
CREATE TABLE public.intake_routes (
  form_id uuid PRIMARY KEY REFERENCES public.form_configurations(id) ON DELETE CASCADE,
  filter_key text,
  match_value text,
  label_key text,
  CHECK ((filter_key IS NULL AND match_value IS NULL) OR
         (filter_key IS NOT NULL AND btrim(filter_key) <> '' AND
          match_value IS NOT NULL AND btrim(match_value) <> '')),
  CHECK (label_key IS NULL OR btrim(label_key) <> '')
);

CREATE TABLE public.intake_requests (
  request_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  form_id uuid NOT NULL REFERENCES public.intake_routes(form_id) ON DELETE CASCADE,
  source_submission_id uuid NOT NULL UNIQUE,
  source_table text NOT NULL CHECK (source_table IN ('form_submissions','universal_submission_records')),
  form_name text NOT NULL,
  display_text text CHECK (char_length(display_text) <= 100),
  queued_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX intake_requests_form_idx ON public.intake_requests(form_id);
ALTER TABLE public.intake_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.intake_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.intake_routes, public.intake_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.intake_routes TO authenticated;
CREATE POLICY intake_routes_manager ON public.intake_routes FOR ALL TO authenticated
  USING (coalesce(public.is_manager(),false))
  WITH CHECK (coalesce(public.is_manager(),false));

-- Validate rule against the published custom form, not arbitrary client input.
CREATE FUNCTION public.validate_intake_route() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c jsonb;
BEGIN
  SELECT published_config INTO c FROM public.form_configurations
  WHERE id = NEW.form_id AND left(form_key,7) = 'custom_';
  IF c IS NULL OR c->>'enabled' IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'Select an enabled, published custom form';
  END IF;
  IF NEW.filter_key IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(c->'sections') s
    CROSS JOIN LATERAL jsonb_array_elements(s.value->'fields') f
    WHERE s.value->>'visible' = 'true' AND f.value->>'visible' = 'true'
      AND f.value->>'field_key' = NEW.filter_key
      AND f.value->>'field_type' IN ('text','dropdown','radio','barcode','qr_code','boolean','checkbox')
  ) THEN RAISE EXCEPTION 'Invalid filter field'; END IF;
  IF NEW.label_key IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(c->'sections') s
    CROSS JOIN LATERAL jsonb_array_elements(s.value->'fields') f
    WHERE s.value->>'visible' = 'true' AND f.value->>'visible' = 'true'
      AND f.value->>'field_key' = NEW.label_key
      AND f.value->>'field_type' IN ('text','dropdown','radio','barcode','qr_code')
  ) THEN RAISE EXCEPTION 'Invalid queue label field'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER validate_intake_route_before_write BEFORE INSERT OR UPDATE ON public.intake_routes
FOR EACH ROW EXECUTE FUNCTION public.validate_intake_route();

-- Both submission engines feed the same queue; old records are not backfilled.
CREATE FUNCTION public.enqueue_intake_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.intake_routes%ROWTYPE; v_name text; v jsonb; d jsonb;
BEGIN
  IF left(NEW.form_key,7) <> 'custom_' THEN RETURN NEW; END IF;
  SELECT * INTO r FROM public.intake_routes WHERE form_id = NEW.form_id FOR KEY SHARE;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_record_links WHERE submission_id = NEW.submission_id) THEN RETURN NEW; END IF;
  IF r.filter_key IS NOT NULL THEN
    v := NEW.field_values->r.filter_key;
    -- A stale/hidden field must not forward a report.
    IF NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(NEW.configuration_snapshot->'sections') s
      CROSS JOIN LATERAL jsonb_array_elements(s.value->'fields') f
      WHERE s.value->>'visible' = 'true' AND f.value->>'visible' = 'true'
        AND f.value->>'field_key' = r.filter_key
        AND f.value->>'field_type' IN ('text','dropdown','radio','barcode','qr_code','boolean','checkbox')
    ) OR coalesce(jsonb_typeof(v),'null') NOT IN ('string','boolean')
      OR lower(btrim(v #>> '{}', E' \t\n\r\f' || chr(11))) IS DISTINCT FROM lower(btrim(r.match_value, E' \t\n\r\f' || chr(11)))
    THEN RETURN NEW; END IF;
  END IF;
  IF r.label_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(NEW.configuration_snapshot->'sections') s
    CROSS JOIN LATERAL jsonb_array_elements(s.value->'fields') f
    WHERE s.value->>'visible' = 'true' AND f.value->>'visible' = 'true'
      AND f.value->>'field_key' = r.label_key
      AND f.value->>'field_type' IN ('text','dropdown','radio','barcode','qr_code')
  ) THEN d := NEW.field_values->r.label_key; END IF;
  SELECT form_name INTO v_name FROM public.form_configurations WHERE id = NEW.form_id;
  INSERT INTO public.intake_requests(form_id,source_submission_id,source_table,form_name,display_text)
  VALUES (NEW.form_id, NEW.submission_id, TG_TABLE_NAME, v_name,
    CASE WHEN jsonb_typeof(d) = 'string' THEN left(d #>> '{}',100) ELSE NULL END)
  ON CONFLICT (source_submission_id) DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER enqueue_legacy_intake AFTER INSERT ON public.form_submissions
FOR EACH ROW EXECUTE FUNCTION public.enqueue_intake_request();
CREATE TRIGGER enqueue_universal_intake AFTER INSERT ON public.universal_submission_records
FOR EACH ROW EXECUTE FUNCTION public.enqueue_intake_request();

CREATE FUNCTION public.remove_source_intake_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.intake_requests WHERE source_submission_id = OLD.submission_id AND source_table = TG_TABLE_NAME;
  RETURN OLD;
END $$;
CREATE TRIGGER remove_legacy_intake_request AFTER DELETE ON public.form_submissions
FOR EACH ROW EXECUTE FUNCTION public.remove_source_intake_request();
CREATE TRIGGER remove_universal_intake_request AFTER DELETE ON public.universal_submission_records
FOR EACH ROW EXECUTE FUNCTION public.remove_source_intake_request();

-- A manual manager link also removes the waiting entry.
CREATE FUNCTION public.remove_linked_intake_request() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.intake_requests WHERE source_submission_id = NEW.submission_id;
  RETURN NEW;
END $$;
CREATE TRIGGER remove_linked_intake_request AFTER INSERT OR UPDATE ON public.workspace_record_links
FOR EACH ROW EXECUTE FUNCTION public.remove_linked_intake_request();

-- The unauthenticated employee UI receives only the four fields it expects.
CREATE FUNCTION public.list_intake_requests()
RETURNS TABLE(request_id uuid, form_name text, display_text text, queued_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT q.request_id, q.form_name, q.display_text, q.queued_at
  FROM public.intake_requests q
  WHERE NOT EXISTS (SELECT 1 FROM public.workspace_record_links l WHERE l.submission_id = q.source_submission_id)
  ORDER BY q.queued_at, q.request_id;
$$;

-- Private helper: lock original source first (same order as manager linking),
-- then lock and recheck the waiting entry before an intake write.
CREATE FUNCTION public.lock_intake_request(p_request uuid) RETURNS public.intake_requests
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE q public.intake_requests%ROWTYPE;
BEGIN
  SELECT * INTO q FROM public.intake_requests WHERE request_id = p_request;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report is no longer waiting for intake'; END IF;
  IF q.source_table = 'form_submissions' THEN
    PERFORM 1 FROM public.form_submissions WHERE submission_id = q.source_submission_id AND form_id = q.form_id AND left(form_key,7) = 'custom_' FOR UPDATE;
  ELSE
    PERFORM 1 FROM public.universal_submission_records WHERE submission_id = q.source_submission_id AND form_id = q.form_id AND left(form_key,7) = 'custom_' AND package_id IS NULL AND delivery_id IS NULL AND external_pickup_id IS NULL FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Original report is unavailable'; END IF;
  SELECT * INTO q FROM public.intake_requests WHERE request_id = p_request FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Report is no longer waiting for intake'; END IF;
  IF EXISTS (SELECT 1 FROM public.workspace_record_links WHERE submission_id = q.source_submission_id) THEN
    RAISE EXCEPTION 'Report already linked';
  END IF;
  RETURN q;
END $$;

-- Legacy wrapper: reuse the current intake RPC with the exact frontend arguments.
CREATE FUNCTION public.complete_intake_request(p_request uuid,p_payload jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE q public.intake_requests%ROWTYPE; pkg uuid;
BEGIN
  IF NOT coalesce(public.can_submit_form('intake'),false) THEN RAISE EXCEPTION 'Unauthorized intake'; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR jsonb_typeof(p_payload->'p_photo_urls') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p_payload->'p_custom_values') IS DISTINCT FROM 'object'
    OR p_payload->>'p_existing_package_id' IS NOT NULL
  THEN RAISE EXCEPTION 'Invalid forwarded intake payload'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_payload->'p_photo_urls') x WHERE jsonb_typeof(x.value) <> 'string') THEN
    RAISE EXCEPTION 'Invalid photos'; END IF;
  q := public.lock_intake_request(p_request);
  pkg := public.submit_package_intake_flex(
    p_payload->>'p_tracking_number', p_payload->>'p_recipient_name',
    p_payload->>'p_recipient_email', p_payload->>'p_carrier',
    p_payload->>'p_carrier_type', p_payload->>'p_building', p_payload->>'p_room_number',
    (p_payload->>'p_staff_id')::uuid, p_payload->>'p_notes',
    ARRAY(SELECT jsonb_array_elements_text(p_payload->'p_photo_urls')),
    (p_payload->>'p_configuration_version')::integer,
    (p_payload->>'p_submission_id')::uuid, p_payload->'p_custom_values', NULL::uuid
  );
  IF pkg IS NULL THEN RAISE EXCEPTION 'Intake did not return a package'; END IF;
  INSERT INTO public.workspace_record_links(submission_id,package_id) VALUES(q.source_submission_id,pkg);
  -- The link trigger removes the queue entry; failures roll back the package too.
  RETURN pkg;
END $$;

-- Universal candidate remains manager-only, as in the installed RPC.
CREATE FUNCTION public.complete_universal_intake_request(p_request uuid,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE q public.intake_requests%ROWTYPE; result jsonb; pkg uuid;
BEGIN
  IF NOT coalesce(public.is_manager(),false) THEN RAISE EXCEPTION 'Manager access required'; END IF;
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR p_payload->>'p_form_key' IS DISTINCT FROM 'intake'
    OR p_payload->'p_operation' IS DISTINCT FROM '{}'::jsonb
    OR jsonb_typeof(p_payload->'p_values') IS DISTINCT FROM 'object'
  THEN RAISE EXCEPTION 'Invalid universal intake payload'; END IF;
  q := public.lock_intake_request(p_request);
  result := public.submit_universal_form('intake',(p_payload->>'p_configuration_version')::integer,
    (p_payload->>'p_submission_id')::uuid,p_payload->'p_values','{}'::jsonb);
  pkg := (result->>'package_id')::uuid;
  IF result->>'success' IS DISTINCT FROM 'true' OR pkg IS NULL THEN RAISE EXCEPTION 'Intake did not return a package'; END IF;
  INSERT INTO public.workspace_record_links(submission_id,package_id) VALUES(q.source_submission_id,pkg);
  RETURN result;
END $$;

-- No direct employee access to queue tables or helper functions.
REVOKE ALL ON FUNCTION public.validate_intake_route(), public.enqueue_intake_request(),
  public.remove_source_intake_request(), public.remove_linked_intake_request(),
  public.lock_intake_request(uuid), public.list_intake_requests(),
  public.complete_intake_request(uuid,jsonb), public.complete_universal_intake_request(uuid,jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_intake_requests() TO anon, authenticated;
-- Match existing legacy RPC grants rather than broadening intake authorization.
DECLARE r text; sig text := 'public.submit_package_intake_flex(text,text,text,text,text,text,text,uuid,text,text[],integer,uuid,jsonb,uuid)';
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_function_privilege(r,sig,'EXECUTE') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION public.complete_intake_request(uuid,jsonb) TO %I',r);
    END IF;
  END LOOP;
END;
GRANT EXECUTE ON FUNCTION public.complete_universal_intake_request(uuid,jsonb) TO authenticated;
END;
$install_intake_routes$;
