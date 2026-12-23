-- Create a new renter profile for first-time account holders.
-- Existing renter profiles are never auto-claimed from a phone-number match alone.

CREATE OR REPLACE FUNCTION public.customer_account_register_profile(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_auth_phone text;
  v_normalized_phone text;
  v_legacy_phone text;
  v_usaha_id uuid;
  v_profile_id uuid;
  v_existing_count integer := 0;
  v_name text := btrim(coalesce(p_name, ''));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF length(v_name) < 2 OR length(v_name) > 80 THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_name');
  END IF;

  SELECT u.phone
  INTO v_auth_phone
  FROM auth.users u
  WHERE u.id = v_user_id;

  v_normalized_phone := app_private.normalize_akasha_customer_phone(v_auth_phone);
  IF v_normalized_phone IS NULL
     OR v_normalized_phone !~ '^62[0-9]{8,13}$' THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_account_phone');
  END IF;

  SELECT u.usaha_id
  INTO v_usaha_id
  FROM public.usaha u
  WHERE u.slug = 'akasha-outdoor'
    AND u.status = 'active'
  LIMIT 1;

  IF v_usaha_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 'business_unavailable');
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_usaha_id::text || ':' || v_normalized_phone, 0)
  );

  SELECT p.penyewa_id
  INTO v_profile_id
  FROM public.penyewa p
  WHERE p.usaha_id = v_usaha_id
    AND p.auth_user_id = v_user_id
  LIMIT 1;

  IF v_profile_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', 'profile_already_created');
  END IF;

  SELECT count(*)::integer
  INTO v_existing_count
  FROM public.penyewa p
  WHERE p.usaha_id = v_usaha_id
    AND app_private.normalize_akasha_customer_phone(
      coalesce(nullif(p.nomor_telepon_normalized, ''), p.nomor_telepon)
    ) = v_normalized_phone;

  IF v_existing_count > 0 THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 'existing_profile_found',
      'requires_booking_proof', true
    );
  END IF;

  -- Keep the same local 08... representation used by the existing Smart Booking
  -- renter matching path. Auth itself retains the canonical +62... phone.
  v_legacy_phone := CASE
    WHEN pg_catalog.left(v_normalized_phone, 2) = '62'
      THEN '0' || pg_catalog.substr(v_normalized_phone, 3)
    ELSE v_normalized_phone
  END;

  INSERT INTO public.penyewa (
    usaha_id,
    nama_lengkap,
    nomor_telepon,
    nomor_telepon_normalized,
    status,
    auth_user_id,
    account_linked_at
  )
  VALUES (
    v_usaha_id,
    v_name,
    v_legacy_phone,
    pg_catalog.regexp_replace(v_legacy_phone, '[^0-9]', '', 'g'),
    'active',
    v_user_id,
    now()
  )
  RETURNING penyewa_id INTO v_profile_id;

  RETURN jsonb_build_object('ok', true, 'status', 'profile_created');
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_account_register_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_account_register_profile(text) TO authenticated;

COMMENT ON COLUMN public.penyewa.account_linked_at
  IS 'Timestamp when a new customer profile was created for its Auth identity or an existing renter profile was linked after booking credential proof.';
