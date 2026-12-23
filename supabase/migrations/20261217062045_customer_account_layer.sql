-- Customer account layer: links Supabase Auth identities to existing renter profiles.
-- This migration is additive. It does not alter Smart Booking commands, tables, or policies.

ALTER TABLE public.penyewa
  ADD COLUMN IF NOT EXISTS auth_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS account_linked_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS penyewa_customer_auth_user_unique
  ON public.penyewa (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

COMMENT ON COLUMN public.penyewa.auth_user_id
  IS 'Optional Supabase Auth identity for the customer portal. Linked only after booking credential proof.';
COMMENT ON COLUMN public.penyewa.account_linked_at
  IS 'Timestamp when the customer proved access to a booking and linked this renter profile to Auth.';

CREATE OR REPLACE FUNCTION app_private.normalize_akasha_customer_phone(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path TO ''
AS $function$
  WITH normalized AS (
    SELECT pg_catalog.regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') AS digits
  )
  SELECT CASE
    WHEN digits = '' THEN NULL
    WHEN pg_catalog.left(digits, 2) = '62' THEN digits
    WHEN pg_catalog.left(digits, 1) = '0' THEN '62' || pg_catalog.substr(digits, 2)
    WHEN pg_catalog.left(digits, 1) = '8' THEN '62' || digits
    ELSE digits
  END
  FROM normalized;
$function$;

REVOKE ALL ON FUNCTION app_private.normalize_akasha_customer_phone(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.customer_account_profile()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_auth_phone text;
  v_auth_metadata jsonb;
  v_usaha_id uuid;
  v_usaha_name text;
  v_profile public.penyewa%ROWTYPE;
  v_completed_rentals integer := 0;
  v_active_rentals integer := 0;
  v_total_rentals integer := 0;
  v_loyalty_enabled boolean := false;
  v_loyalty_minimum integer := 0;
  v_loyalty_discount numeric := 0;
  v_loyalty_valid_from timestamptz;
  v_loyalty_valid_until timestamptz;
  v_recent_rentals jsonb := '[]'::jsonb;
  v_recent_bookings jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  SELECT u.phone, u.raw_user_meta_data
  INTO v_auth_phone, v_auth_metadata
  FROM auth.users u
  WHERE u.id = v_user_id;

  SELECT u.usaha_id, u.nama
  INTO v_usaha_id, v_usaha_name
  FROM public.usaha u
  WHERE u.slug = 'akasha-outdoor'
    AND u.status = 'active'
  LIMIT 1;

  IF v_usaha_id IS NULL THEN
    RAISE EXCEPTION 'CUSTOMER_BUSINESS_NOT_AVAILABLE' USING ERRCODE = '55000';
  END IF;

  SELECT p.*
  INTO v_profile
  FROM public.penyewa p
  WHERE p.usaha_id = v_usaha_id
    AND p.auth_user_id = v_user_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'status', 'unlinked',
      'account', jsonb_build_object(
        'name', coalesce(v_auth_metadata ->> 'full_name', v_auth_metadata ->> 'name'),
        'phone', v_auth_phone
      ),
      'business_name', v_usaha_name,
      'linking', jsonb_build_object(
        'required', true,
        'method', 'existing_booking_credentials'
      )
    );
  END IF;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE r.status = 'completed' AND r.actual_return_completed_at IS NOT NULL)::integer,
    count(*) FILTER (WHERE r.status = 'active')::integer
  INTO v_total_rentals, v_completed_rentals, v_active_rentals
  FROM public.penyewaan r
  WHERE r.usaha_id = v_usaha_id
    AND r.penyewa_id = v_profile.penyewa_id;

  SELECT
    coalesce(pl.is_enabled, false),
    coalesce(pl.minimum_completed_rentals, 0),
    coalesce(pl.recommended_discount_percent, 0),
    pl.valid_from,
    pl.valid_until
  INTO
    v_loyalty_enabled,
    v_loyalty_minimum,
    v_loyalty_discount,
    v_loyalty_valid_from,
    v_loyalty_valid_until
  FROM public.program_loyalitas pl
  WHERE pl.usaha_id = v_usaha_id
  ORDER BY pl.updated_at DESC
  LIMIT 1;

  v_loyalty_enabled := coalesce(v_loyalty_enabled, false)
    AND (v_loyalty_valid_from IS NULL OR v_loyalty_valid_from <= now())
    AND (v_loyalty_valid_until IS NULL OR v_loyalty_valid_until >= now());

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'rental_number', r.nomor_penyewaan,
        'status', r.status,
        'pickup_at', r.jadwal_mulai,
        'return_at', r.jadwal_kembali,
        'actual_return_completed_at', r.actual_return_completed_at,
        'total_amount', r.total_amount,
        'currency_code', r.currency_code,
        'created_at', r.created_at
      )
      ORDER BY r.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_rentals
  FROM (
    SELECT
      r.nomor_penyewaan, r.status, r.jadwal_mulai, r.jadwal_kembali,
      r.actual_return_completed_at, r.total_amount, r.currency_code, r.created_at
    FROM public.penyewaan r
    WHERE r.usaha_id = v_usaha_id
      AND r.penyewa_id = v_profile.penyewa_id
    ORDER BY r.created_at DESC
    LIMIT 10
  ) r;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'reference_code', b.reference_code,
        'status', b.workflow_status,
        'pickup_date', b.requested_pickup_date,
        'return_date', b.requested_return_date,
        'quote_total', b.quote_total,
        'dp_amount', b.dp_amount,
        'created_at', b.created_at
      )
      ORDER BY b.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_bookings
  FROM (
    SELECT
      b.reference_code, b.workflow_status, b.requested_pickup_date,
      b.requested_return_date, b.quote_total, b.dp_amount, b.created_at
    FROM app_private.akasha_smart_booking b
    WHERE b.usaha_id = v_usaha_id
      AND b.penyewa_id = v_profile.penyewa_id
    ORDER BY b.created_at DESC
    LIMIT 10
  ) b;

  RETURN jsonb_build_object(
    'ok', true,
    'status', CASE WHEN v_profile.status = 'active' THEN 'linked' ELSE 'profile_inactive' END,
    'business_name', v_usaha_name,
    'profile', jsonb_build_object(
      'name', v_profile.nama_lengkap,
      'phone', v_profile.nomor_telepon,
      'status', v_profile.status,
      'linked_at', v_profile.account_linked_at
    ),
    'summary', jsonb_build_object(
      'total_rentals', v_total_rentals,
      'completed_rentals', v_completed_rentals,
      'active_rentals', v_active_rentals
    ),
    'loyalty', jsonb_build_object(
      'is_active', v_loyalty_enabled,
      'minimum_completed_rentals', v_loyalty_minimum,
      'recommended_discount_percent', v_loyalty_discount,
      'completed_rentals', v_completed_rentals,
      'remaining_rentals', greatest(v_loyalty_minimum - v_completed_rentals, 0),
      'is_eligible', v_loyalty_enabled AND v_completed_rentals >= v_loyalty_minimum,
      'application_mode', 'admin_checkout',
      'valid_from', v_loyalty_valid_from,
      'valid_until', v_loyalty_valid_until
    ),
    'recent_rentals', v_recent_rentals,
    'recent_bookings', v_recent_bookings
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_account_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_account_profile() TO authenticated;

CREATE OR REPLACE FUNCTION public.customer_account_link_from_booking_session(p_session_token text)
RETURNS jsonb
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_auth_phone text;
  v_usaha_id uuid;
  v_session_id uuid;
  v_booking_id uuid;
  v_booking_phone text;
  v_booking_renter_id uuid;
  v_profile_id uuid;
  v_profile_auth_user_id uuid;
  v_profile_phone text;
  v_profile_phone_normalized text;
  v_profile_matches integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'AUTH_REQUIRED' USING ERRCODE = '28000';
  END IF;

  IF length(coalesce(p_session_token, '')) <> 64
     OR p_session_token !~ '^[0-9a-fA-F]{64}$' THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_booking_access');
  END IF;

  SELECT u.phone
  INTO v_auth_phone
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF app_private.normalize_akasha_customer_phone(v_auth_phone) IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 'account_phone_missing');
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

  SELECT s.smart_booking_session_id, s.smart_booking_id
  INTO v_session_id, v_booking_id
  FROM app_private.akasha_smart_booking_customer_session s
  JOIN app_private.akasha_smart_booking_customer_access a
    ON a.smart_booking_access_id = s.smart_booking_access_id
   AND a.usaha_id = s.usaha_id
   AND a.revoked_at IS NULL
   AND a.expires_at > now()
   AND (a.locked_until IS NULL OR a.locked_until <= now())
  WHERE s.usaha_id = v_usaha_id
    AND s.session_token_hash = app_private.akasha_smart_booking_hmac('portal-session', p_session_token)
    AND s.revoked_at IS NULL
    AND s.expires_at > now()
    AND s.created_at >= now() - interval '15 minutes'
  LIMIT 1
  FOR UPDATE OF s;

  IF v_session_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_or_expired_booking_access');
  END IF;

  SELECT b.penyewa_id, b.customer_phone
  INTO v_booking_renter_id, v_booking_phone
  FROM app_private.akasha_smart_booking b
  WHERE b.smart_booking_id = v_booking_id
    AND b.usaha_id = v_usaha_id
    AND NOT EXISTS (
      SELECT 1
      FROM app_private.akasha_smart_booking_archive ar
      WHERE ar.usaha_id = b.usaha_id
        AND ar.smart_booking_id = b.smart_booking_id
    );

  IF NOT FOUND THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'booking_not_available');
  END IF;

  IF app_private.normalize_akasha_customer_phone(v_auth_phone)
     IS DISTINCT FROM app_private.normalize_akasha_customer_phone(v_booking_phone) THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'phone_mismatch');
  END IF;

  IF v_booking_renter_id IS NOT NULL THEN
    SELECT p.penyewa_id, p.auth_user_id, p.nomor_telepon, p.nomor_telepon_normalized
    INTO v_profile_id, v_profile_auth_user_id, v_profile_phone, v_profile_phone_normalized
    FROM public.penyewa p
    WHERE p.usaha_id = v_usaha_id
      AND p.penyewa_id = v_booking_renter_id
    FOR UPDATE;
  ELSE
    SELECT count(*)::integer
    INTO v_profile_matches
    FROM public.penyewa p
    WHERE p.usaha_id = v_usaha_id
      AND app_private.normalize_akasha_customer_phone(
        coalesce(nullif(p.nomor_telepon_normalized, ''), p.nomor_telepon)
      ) = app_private.normalize_akasha_customer_phone(v_auth_phone);

    IF v_profile_matches = 1 THEN
      SELECT p.penyewa_id, p.auth_user_id, p.nomor_telepon, p.nomor_telepon_normalized
      INTO v_profile_id, v_profile_auth_user_id, v_profile_phone, v_profile_phone_normalized
      FROM public.penyewa p
      WHERE p.usaha_id = v_usaha_id
        AND app_private.normalize_akasha_customer_phone(
          coalesce(nullif(p.nomor_telepon_normalized, ''), p.nomor_telepon)
        ) = app_private.normalize_akasha_customer_phone(v_auth_phone)
      LIMIT 1
      FOR UPDATE;
    END IF;
  END IF;

  IF v_profile_id IS NULL THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'renter_profile_not_found');
  END IF;

  IF app_private.normalize_akasha_customer_phone(
       coalesce(nullif(v_profile_phone_normalized, ''), v_profile_phone)
     ) IS DISTINCT FROM app_private.normalize_akasha_customer_phone(v_auth_phone) THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'renter_phone_mismatch');
  END IF;

  IF v_profile_auth_user_id IS NOT NULL AND v_profile_auth_user_id <> v_user_id THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'profile_already_linked');
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.penyewa p
    WHERE p.usaha_id = v_usaha_id
      AND p.auth_user_id = v_user_id
      AND p.penyewa_id <> v_profile_id
  ) THEN
    UPDATE app_private.akasha_smart_booking_customer_session
    SET revoked_at = now()
    WHERE smart_booking_session_id = v_session_id;
    RETURN jsonb_build_object('ok', false, 'status', 'account_already_linked_to_another_profile');
  END IF;

  UPDATE public.penyewa
  SET
    auth_user_id = v_user_id,
    account_linked_at = coalesce(account_linked_at, now()),
    updated_at = now()
  WHERE usaha_id = v_usaha_id
    AND penyewa_id = v_profile_id
    AND (auth_user_id IS NULL OR auth_user_id = v_user_id);

  UPDATE app_private.akasha_smart_booking_customer_session
  SET revoked_at = now()
  WHERE smart_booking_session_id = v_session_id;

  RETURN jsonb_build_object('ok', true, 'status', 'linked');
END;
$function$;

REVOKE ALL ON FUNCTION public.customer_account_link_from_booking_session(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_account_link_from_booking_session(text) TO authenticated;
