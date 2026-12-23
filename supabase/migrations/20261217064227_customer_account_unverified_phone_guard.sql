-- Do not claim an unverified phone as a renter identity during account signup.
-- New accounts can exist before booking, but a renter profile is linked only after
-- the authenticated customer proves an existing Smart Booking credential.
CREATE OR REPLACE FUNCTION public.customer_account_register_profile(p_name text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_auth_phone text;
  v_normalized_phone text;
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

  SELECT p.penyewa_id
  INTO v_profile_id
  FROM public.penyewa p
  WHERE p.usaha_id = v_usaha_id
    AND p.auth_user_id = v_user_id
  LIMIT 1;

  IF v_profile_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'status', 'profile_already_linked');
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

  -- No renter row is created here. This prevents an unverified phone claim
  -- from inheriting future guest bookings matched by the existing Smart Booking flow.
  RETURN jsonb_build_object(
    'ok', true,
    'status', 'profile_pending_booking',
    'requires_booking_proof', true
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_account_register_profile(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_account_register_profile(text) TO authenticated;
