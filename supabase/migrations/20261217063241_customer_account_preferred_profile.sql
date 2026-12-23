-- Prefer the current Auth-linked renter profile when a verified Smart Booking
-- has a legacy duplicate renter row caused by different phone formatting.
-- The booking credential and phone-match checks still run before this branch.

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
  IF v_booking_renter_id IS NOT NULL THEN
$old$;
  v_new := $new$
  SELECT p.penyewa_id, p.auth_user_id, p.nomor_telepon, p.nomor_telepon_normalized
  INTO v_profile_id, v_profile_auth_user_id, v_profile_phone, v_profile_phone_normalized
  FROM public.penyewa p
  WHERE p.usaha_id = v_usaha_id
    AND p.auth_user_id = v_user_id
  LIMIT 1
  FOR UPDATE;

  IF v_profile_id IS NULL THEN
    IF v_booking_renter_id IS NOT NULL THEN
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer link profile selection prefix changed; expected one match, found %', v_count;
  END IF;
  v_definition := replace(v_definition, v_old, v_new);

  v_old := $old$
  END IF;

  IF v_profile_id IS NULL THEN
$old$;
  v_new := $new$
    END IF;
  END IF;

  IF v_profile_id IS NULL THEN
$new$;
  v_count := (length(v_definition) - length(replace(v_definition, v_old, ''))) / length(v_old);
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Customer link profile selection suffix changed; expected one match, found %', v_count;
  END IF;

  EXECUTE replace(v_definition, v_old, v_new);
END;
$migration$;
