-- Extend Akun Akasha history to include purchase-only checkout results.
-- When a customer proves an existing booking credential, attach the renter FK only
-- when it is currently empty; booking workflow, pricing and inventory are unchanged.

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
  v_recent_bookings jsonb := '[]'::jsonb;
$old$;
  v_new := $new$
  v_recent_bookings jsonb := '[]'::jsonb;
  v_recent_sales jsonb := '[]'::jsonb;
  v_total_sales integer := 0;
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account profile variable block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  RETURN jsonb_build_object(
    'ok', true,
    'status', CASE WHEN v_profile.status = 'active' THEN 'linked' ELSE 'profile_inactive' END,
$old$;
  v_new := $new$
  SELECT count(*)::integer
  INTO v_total_sales
  FROM public.penjualan s
  WHERE s.usaha_id = v_usaha_id
    AND s.penyewa_id = v_profile.penyewa_id;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'sale_number', s.nomor_penjualan,
        'source', s.source,
        'status', s.status,
        'payment_status', s.payment_status,
        'total_amount', s.total_amount,
        'currency_code', s.currency_code,
        'created_at', s.created_at
      )
      ORDER BY s.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_recent_sales
  FROM (
    SELECT
      s.nomor_penjualan, s.source, s.status, s.payment_status,
      s.total_amount, s.currency_code, s.created_at
    FROM public.penjualan s
    WHERE s.usaha_id = v_usaha_id
      AND s.penyewa_id = v_profile.penyewa_id
    ORDER BY s.created_at DESC
    LIMIT 10
  ) s;

  RETURN jsonb_build_object(
    'ok', true,
    'status', CASE WHEN v_profile.status = 'active' THEN 'linked' ELSE 'profile_inactive' END,
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account profile return block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
      'active_rentals', v_active_rentals
$old$;
  v_new := $new$
      'active_rentals', v_active_rentals,
      'total_purchases', v_total_sales
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account profile summary block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
    'recent_bookings', v_recent_bookings
$old$;
  v_new := $new$
    'recent_bookings', v_recent_bookings,
    'recent_sales', v_recent_sales
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account profile response block changed; expected one match, found %', v_count;
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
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
  v_booking_phone text;
  v_booking_renter_id uuid;
$old$;
  v_new := $new$
  v_booking_phone text;
  v_booking_customer_name text;
  v_booking_renter_id uuid;
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account link variable block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  SELECT b.penyewa_id, b.customer_phone
  INTO v_booking_renter_id, v_booking_phone
$old$;
  v_new := $new$
  SELECT b.penyewa_id, b.customer_phone, b.customer_name
  INTO v_booking_renter_id, v_booking_phone, v_booking_customer_name
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account booking identity block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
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
$old$;
  v_new := $new$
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
    ELSIF v_profile_matches = 0 THEN
      IF EXISTS (
        SELECT 1 FROM public.penyewa p
        WHERE p.usaha_id = v_usaha_id AND p.auth_user_id = v_user_id
      ) THEN
        UPDATE app_private.akasha_smart_booking_customer_session
        SET revoked_at = now()
        WHERE smart_booking_session_id = v_session_id;
        RETURN jsonb_build_object('ok', false, 'status', 'account_already_linked_to_another_profile');
      END IF;

      INSERT INTO public.penyewa (
        usaha_id, nama_lengkap, nomor_telepon,
        nomor_telepon_normalized, status
      )
      VALUES (
        v_usaha_id,
        coalesce(nullif(btrim(v_booking_customer_name), ''), 'Pelanggan Akasha'),
        v_booking_phone,
        app_private.normalize_akasha_customer_phone(v_booking_phone),
        'active'
      )
      RETURNING penyewa_id, auth_user_id, nomor_telepon, nomor_telepon_normalized
      INTO v_profile_id, v_profile_auth_user_id, v_profile_phone, v_profile_phone_normalized;
    END IF;
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account phone match block changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  UPDATE public.penyewa
  SET
    auth_user_id = v_user_id,
$old$;
  v_new := $new$
  -- Link the booking and any converted sale to the already-verified renter profile.
  -- These are identity foreign keys only; booking workflow and transaction values remain untouched.
  UPDATE app_private.akasha_smart_booking
  SET penyewa_id = v_profile_id
  WHERE usaha_id = v_usaha_id
    AND smart_booking_id = v_booking_id
    AND (penyewa_id IS NULL OR penyewa_id = v_profile_id);

  UPDATE public.penjualan s
  SET penyewa_id = v_profile_id
  FROM app_private.akasha_smart_booking_conversion c
  WHERE c.usaha_id = v_usaha_id
    AND c.smart_booking_id = v_booking_id
    AND c.penjualan_id = s.penjualan_id
    AND s.usaha_id = v_usaha_id
    AND s.penyewa_id IS NULL;

  UPDATE public.penyewa
  SET
    auth_user_id = v_user_id,
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer account link update block changed; expected one match, found %', v_count;
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
