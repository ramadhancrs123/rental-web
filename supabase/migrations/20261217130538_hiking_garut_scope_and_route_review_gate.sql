-- Restrict the public hiking product to Kabupaten Garut and separate route
-- publication from source-file integrity. Existing GPX-derived rows remain
-- available as private review material; they are not deleted.

ALTER TABLE public.hiking_trails
  ADD COLUMN route_review_status text NOT NULL DEFAULT 'candidate',
  ADD COLUMN route_reviewed_at timestamptz,
  ADD COLUMN route_reviewed_by_admin_id uuid REFERENCES public.akun_admin(akun_admin_id) ON DELETE RESTRICT,
  ADD COLUMN route_field_source_id uuid REFERENCES public.hiking_data_sources(source_id) ON DELETE RESTRICT,
  ADD COLUMN route_field_source_reference_url text,
  ADD COLUMN route_field_verified_at timestamptz,
  ADD COLUMN route_operator_source_id uuid REFERENCES public.hiking_data_sources(source_id) ON DELETE RESTRICT,
  ADD COLUMN route_operator_source_reference_url text,
  ADD COLUMN route_operator_confirmed_at timestamptz;

ALTER TABLE public.hiking_trails
  ADD CONSTRAINT hiking_trails_route_review_status_check
    CHECK (route_review_status IN ('candidate','source_reviewed','operator_confirmed','field_verified','approved','rejected')),
  ADD CONSTRAINT hiking_trails_route_approved_evidence_check
    CHECK (
      route_review_status <> 'approved'
      OR (
        route_geojson IS NOT NULL
        AND route_geometry IS NOT NULL
        AND ST_IsValid(route_geometry)
        AND route_source_id IS NOT NULL
        AND route_source_reference_url ~* '^https://'
        AND route_reviewed_at IS NOT NULL
        AND route_reviewed_by_admin_id IS NOT NULL
        AND basecamp_name IS NOT NULL AND length(btrim(basecamp_name)) > 0
        AND basecamp_address IS NOT NULL AND length(btrim(basecamp_address)) > 0
        AND basecamp_latitude IS NOT NULL
        AND basecamp_longitude IS NOT NULL
        AND route_field_source_id IS NOT NULL
        AND route_field_source_reference_url ~* '^https://'
        AND route_field_verified_at IS NOT NULL
        AND route_operator_source_id IS NOT NULL
        AND route_operator_source_reference_url ~* '^https://'
        AND route_operator_confirmed_at IS NOT NULL
      )
    );

CREATE INDEX hiking_trails_garut_publication_review_idx
  ON public.hiking_trails (mountain_id, publication_status, route_review_status);

-- The earlier ASTACALA materialization migration published each archived GPX
-- track as a trail. Retain every row and all source candidates, but withdraw
-- these Garut track rows from the public trail/checkpoint views until they are
-- explicitly re-associated and reviewed as real routes.
UPDATE public.hiking_trails t
SET publication_status = 'draft',
    published_at = NULL,
    verified_at = NULL,
    route_review_status = 'candidate',
    route_reviewed_at = NULL,
    route_reviewed_by_admin_id = NULL,
    route_field_source_id = NULL,
    route_field_source_reference_url = NULL,
    route_field_verified_at = NULL,
    route_operator_source_id = NULL,
    route_operator_source_reference_url = NULL,
    route_operator_confirmed_at = NULL,
    updated_at = now()
FROM public.hiking_mountains m
WHERE m.mountain_id = t.mountain_id
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

-- The published checkpoint elevations came from DEM estimates, not field
-- survey. Preserve source waypoint/elevation candidates in the review tables;
-- withdraw the public checkpoint values until each point is reviewed.
UPDATE public.hiking_checkpoints c
SET publication_status = 'draft',
    verified_at = NULL,
    elevation_m = NULL,
    elevation_quality_status = 'unknown',
    updated_at = now()
FROM public.hiking_trails t
JOIN public.hiking_mountains m ON m.mountain_id = t.mountain_id
WHERE c.trail_id = t.trail_id
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_mountains
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  m.mountain_id,
  m.code,
  m.slug,
  m.name,
  m.aliases,
  m.description,
  m.elevation_m,
  m.province,
  m.regency,
  m.latitude,
  m.longitude,
  m.is_volcanic,
  CASE
    WHEN m.is_volcanic IS TRUE THEN COALESCE(m.volcanic_status, 'unknown'::text)
    WHEN m.is_volcanic IS FALSE THEN 'not_applicable'::text
    ELSE 'unknown'::text
  END AS volcanic_status,
  CASE
    WHEN m.is_volcanic IS TRUE AND m.volcanic_status <> 'unknown'::text AND vs.source_id IS NOT NULL
      THEN m.volcanic_status_source_url
    ELSE NULL::text
  END AS volcanic_status_source_url,
  m.volcanic_status_checked_at,
  o.name AS operator_name,
  o.website_url AS operator_website_url,
  m.verified_at,
  ARRAY(
    SELECT wa.adm4_code
    FROM public.hiking_mountain_weather_areas mwa
    JOIN public.hiking_weather_areas wa ON wa.weather_area_id = mwa.weather_area_id
    WHERE mwa.mountain_id = m.mountain_id AND wa.is_active
    ORDER BY mwa.is_primary DESC, wa.province_name, wa.regency_name, wa.village_name
  ) AS bmkg_adm4_codes,
  CASE
    WHEN ps.source_id IS NOT NULL THEN m.source_reference_url
    ELSE NULL::text
  END AS source_reference_url,
  ps.name AS primary_source_name
FROM public.hiking_mountains m
LEFT JOIN public.hiking_operators o
  ON o.operator_id = m.operator_id AND o.is_public AND o.verification_status = 'verified'
LEFT JOIN public.hiking_data_sources ps
  ON ps.source_id = m.primary_source_id AND ps.is_active = true AND ps.is_public = true
  AND ps.permission_status = ANY (ARRAY['verified_open','permission_granted'])
LEFT JOIN public.hiking_data_sources vs
  ON vs.source_id = m.volcanic_status_source_id AND vs.is_active = true AND vs.is_public = true
  AND vs.permission_status = ANY (ARRAY['verified_open','permission_granted'])
WHERE m.publication_status = 'published'
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_trails
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  t.trail_id,
  t.mountain_id,
  m.slug AS mountain_slug,
  m.name AS mountain_name,
  t.slug,
  t.code,
  t.name,
  t.description,
  t.basecamp_name,
  t.basecamp_address,
  t.basecamp_latitude,
  t.basecamp_longitude,
  CASE WHEN t.route_review_status = 'approved' THEN t.route_geojson ELSE NULL::jsonb END AS route_geojson,
  CASE WHEN t.route_review_status = 'approved' THEN t.distance_m ELSE NULL::integer END AS distance_m,
  CASE WHEN t.route_review_status = 'approved' THEN t.elevation_gain_m ELSE NULL::integer END AS elevation_gain_m,
  CASE WHEN t.route_review_status = 'approved' THEN t.estimated_duration_minutes ELSE NULL::integer END AS estimated_duration_minutes,
  CASE
    WHEN t.route_review_status = 'approved'
      AND t.difficulty_grade_status = ANY (ARRAY['official','operator_verified'])
      THEN t.difficulty_grade
    ELSE NULL::smallint
  END AS difficulty_grade,
  t.difficulty_grade_status,
  t.operational_status,
  t.operational_status_source_url,
  t.operational_status_checked_at,
  t.daily_quota,
  t.quota_source_url,
  CASE WHEN t.booking_link_verified_at IS NOT NULL THEN t.official_booking_url ELSE NULL::text END AS official_booking_url,
  o.name AS operator_name,
  o.website_url AS operator_website_url,
  t.route_source_reference_url,
  t.verified_at,
  ARRAY(
    SELECT wa.adm4_code
    FROM public.hiking_trail_weather_areas twa
    JOIN public.hiking_weather_areas wa ON wa.weather_area_id = twa.weather_area_id
    WHERE twa.trail_id = t.trail_id AND wa.is_active
    ORDER BY twa.is_primary DESC, wa.province_name, wa.regency_name, wa.village_name
  ) AS bmkg_adm4_codes,
  t.route_review_status,
  m.regency AS regency
FROM public.hiking_trails t
JOIN public.hiking_mountains m
  ON m.mountain_id = t.mountain_id AND m.publication_status = 'published'
LEFT JOIN public.hiking_operators o
  ON o.operator_id = t.operator_id AND o.is_public AND o.verification_status = 'verified'
WHERE t.publication_status = 'published'
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_checkpoints
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  c.checkpoint_id,
  c.trail_id,
  t.slug AS trail_slug,
  m.slug AS mountain_slug,
  c.sequence_number,
  c.code,
  c.name,
  c.checkpoint_type,
  c.description,
  c.latitude,
  c.longitude,
  c.elevation_m,
  c.elevation_source_url,
  c.verified_at,
  c.elevation_quality_status
FROM public.hiking_checkpoints c
JOIN public.hiking_trails t
  ON t.trail_id = c.trail_id
  AND t.publication_status = 'published'
  AND t.route_review_status = 'approved'
JOIN public.hiking_mountains m
  ON m.mountain_id = t.mountain_id AND m.publication_status = 'published'
WHERE c.publication_status = 'published'
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_media
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  media.media_id,
  media.mountain_id,
  m.slug AS mountain_slug,
  media.trail_id,
  t.slug AS trail_slug,
  media.media_type,
  media.bucket_id,
  media.storage_path,
  media.alt_text,
  media.caption,
  media.sort_order,
  media.source_reference_url,
  media.permission_status,
  media.verified_at
FROM public.hiking_media media
LEFT JOIN public.hiking_mountains m
  ON m.mountain_id = media.mountain_id AND m.publication_status = 'published'
LEFT JOIN public.hiking_trails t
  ON t.trail_id = media.trail_id AND t.publication_status = 'published'
LEFT JOIN public.hiking_mountains tm
  ON tm.mountain_id = t.mountain_id AND tm.publication_status = 'published'
WHERE media.bucket_id = 'hiking-public-media'
  AND media.publication_status = 'published'
  AND media.permission_status = ANY (ARRAY['verified_open','permission_granted'])
  AND (
    (media.mountain_id IS NOT NULL AND m.mountain_id IS NOT NULL
      AND lower(btrim(m.regency)) IN ('garut','kabupaten garut'))
    OR
    (media.trail_id IS NOT NULL AND t.trail_id IS NOT NULL
      AND lower(btrim(tm.regency)) IN ('garut','kabupaten garut'))
  );

CREATE OR REPLACE VIEW public.v_public_hiking_safety_advisories
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  a.advisory_id,
  a.mountain_id,
  m.slug AS mountain_slug,
  a.trail_id,
  t.slug AS trail_slug,
  a.advisory_type,
  a.severity,
  a.title,
  a.description,
  a.instruction,
  a.source_url,
  a.official_source,
  a.verification_status,
  a.starts_at,
  a.expires_at,
  a.verified_at
FROM public.hiking_safety_advisories a
LEFT JOIN public.hiking_mountains m ON m.mountain_id = a.mountain_id
LEFT JOIN public.hiking_trails t ON t.trail_id = a.trail_id
LEFT JOIN public.hiking_mountains tm ON tm.mountain_id = t.mountain_id
WHERE a.publication_status = 'published'
  AND a.starts_at <= now()
  AND (a.expires_at IS NULL OR a.expires_at > now())
  AND (
    (a.mountain_id IS NOT NULL AND m.publication_status = 'published'
      AND lower(btrim(m.regency)) IN ('garut','kabupaten garut'))
    OR
    (a.trail_id IS NOT NULL AND t.publication_status = 'published'
      AND t.route_review_status = 'approved'
      AND tm.publication_status = 'published'
      AND lower(btrim(tm.regency)) IN ('garut','kabupaten garut'))
  );

CREATE OR REPLACE VIEW public.v_public_hiking_availability
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  q.trail_id,
  t.slug AS trail_slug,
  q.hiking_date,
  q.quota_total,
  q.quota_reserved,
  GREATEST(q.quota_total - q.quota_reserved, 0) AS estimated_remaining,
  q.verified_at,
  q.valid_until,
  q.source_url
FROM public.hiking_daily_quotas q
JOIN public.hiking_trails t
  ON t.trail_id = q.trail_id AND t.publication_status = 'published' AND t.route_review_status = 'approved'
JOIN public.hiking_mountains m
  ON m.mountain_id = t.mountain_id AND m.publication_status = 'published'
WHERE q.is_official
  AND q.verified_at >= now() - interval '24 hours'
  AND (q.valid_until IS NULL OR q.valid_until > now())
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_temperature_checkpoints
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  c.checkpoint_id,
  c.trail_id,
  t.mountain_id,
  m.slug AS mountain_slug,
  t.slug AS trail_slug,
  c.sequence_number,
  c.code,
  c.name,
  c.checkpoint_type,
  c.latitude,
  c.longitude,
  c.elevation_m,
  c.elevation_source_id,
  c.elevation_source_url,
  c.verified_at,
  c.publication_status = 'published'
    AND c.verified_at IS NOT NULL
    AND c.elevation_m IS NOT NULL
    AND c.elevation_quality_status = ANY (ARRAY['dem_consensus_provisional','verified_survey'])
    AND c.elevation_source_id IS NOT NULL
    AND es.is_active = true
    AND es.is_public = true
    AND es.permission_status = ANY (ARRAY['verified_open','permission_granted'])
    AS temperature_estimate_public_eligible,
  c.elevation_quality_status
FROM public.hiking_checkpoints c
JOIN public.hiking_trails t
  ON t.trail_id = c.trail_id
  AND t.publication_status = 'published'
  AND t.route_review_status = 'approved'
JOIN public.hiking_mountains m
  ON m.mountain_id = t.mountain_id AND m.publication_status = 'published'
LEFT JOIN public.hiking_data_sources es ON es.source_id = c.elevation_source_id
WHERE c.publication_status = 'published'
  AND lower(btrim(m.regency)) IN ('garut','kabupaten garut');

CREATE OR REPLACE VIEW public.v_public_hiking_weather_alerts
WITH (security_invoker = true, security_barrier = true) AS
SELECT
  a.alert_id,
  a.identifier,
  a.sender,
  a.sent_at,
  a.message_type,
  a.category,
  a.event,
  a.urgency,
  a.severity,
  a.certainty,
  a.headline,
  a.description,
  a.instruction,
  a.language,
  a.effective_at,
  a.onset_at,
  a.expires_at,
  a.web_url,
  a.source_url,
  a.last_fetched_at,
  'BMKG'::text AS source_name,
  'Sumber data: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)'::text AS source_attribution,
  COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'description', ar.area_description,
      'province', ar.province_name,
      'regency', ar.regency_name,
      'district', ar.district_name,
      'admin_codes', ar.admin_codes,
      'geometry', ar.area_geometry_geojson
    ) ORDER BY ar.area_description)
    FROM public.hiking_weather_alert_areas ar
    WHERE ar.alert_id = a.alert_id
      AND lower(btrim(ar.regency_name)) IN ('garut','kabupaten garut')
  ), '[]'::jsonb) AS affected_areas
FROM public.hiking_weather_alerts a
WHERE a.status = 'Actual'
  AND a.message_type = ANY (ARRAY['Alert','Update'])
  AND COALESCE(a.effective_at, a.sent_at, now()) <= now()
  AND a.expires_at IS NOT NULL
  AND a.expires_at > now()
  AND EXISTS (
    SELECT 1
    FROM public.hiking_weather_alert_areas ar
    WHERE ar.alert_id = a.alert_id
      AND lower(btrim(ar.regency_name)) IN ('garut','kabupaten garut')
  );

COMMENT ON COLUMN public.hiking_trails.route_review_status IS
  'Route publication gate. candidate/source_reviewed/operator_confirmed/field_verified are not public navigation; approved requires basecamp, operator confirmation, field evidence and an admin reviewer.';
COMMENT ON COLUMN public.hiking_trails.route_field_source_id IS
  'Registered source that supports the field-survey evidence; not inferred from an archived GPX track.';
COMMENT ON COLUMN public.hiking_trails.route_operator_source_id IS
  'Registered source that supports the operator/land-manager confirmation for this route.';
