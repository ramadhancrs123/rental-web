-- Harden Akun Akasha phone lookup and make the renter/Auth relation tenant-aware.

DROP INDEX IF EXISTS public.penyewa_customer_auth_user_unique;
CREATE UNIQUE INDEX penyewa_customer_auth_user_unique
  ON public.penyewa (usaha_id, auth_user_id)
  WHERE auth_user_id IS NOT NULL;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
BEGIN
  SELECT pg_get_functiondef('public.customer_account_profile()'::regprocedure)
  INTO v_definition;

  v_old := $old$
  v_auth_metadata jsonb;
  v_usaha_id uuid;
$old$;
  v_new := $new$
  v_auth_metadata jsonb;
  v_existing_profile_found boolean := false;
  v_usaha_id uuid;
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer profile declaration changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
$old$;
  v_new := $new$
  IF NOT FOUND THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.penyewa p
      WHERE p.usaha_id = v_usaha_id
        AND app_private.normalize_akasha_customer_phone(
          coalesce(nullif(p.nomor_telepon_normalized, ''), p.nomor_telepon)
        ) = app_private.normalize_akasha_customer_phone(v_auth_phone)
    )
    INTO v_existing_profile_found;

    RETURN jsonb_build_object(
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer profile unlinked branch changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
      'linking', jsonb_build_object(
        'required', true,
        'method', 'existing_booking_credentials'
      )
$old$;
  v_new := $new$
      'linking', jsonb_build_object(
        'required', true,
        'existing_profile_found', v_existing_profile_found,
        'method', 'existing_booking_credentials'
      )
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer profile linking response changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  EXECUTE v_definition;
END;
$migration$;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
BEGIN
  SELECT pg_get_functiondef('public.customer_account_link_from_booking_session(text)'::regprocedure)
  INTO v_definition;

  v_old := $old$
  IF app_private.normalize_akasha_customer_phone(v_auth_phone)
     IS DISTINCT FROM app_private.normalize_akasha_customer_phone(v_booking_phone) THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'phone_mismatch');
  END IF;

  IF v_booking_renter_id IS NOT NULL THEN
$old$;
  v_new := $new$
  IF app_private.normalize_akasha_customer_phone(v_auth_phone)
     IS DISTINCT FROM app_private.normalize_akasha_customer_phone(v_booking_phone) THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'phone_mismatch');
  END IF;

  -- Serialize claims for the same tenant/phone so concurrent registration
  -- attempts cannot create duplicate renter profiles.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_usaha_id::text || ':' ||
      app_private.normalize_akasha_customer_phone(v_auth_phone),
      0
    )
  );

  IF v_booking_renter_id IS NOT NULL THEN
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer link phone validation block changed; expected one match, found %', v_count;
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
