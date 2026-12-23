-- Cover the auth.users foreign key lookup used when an Auth identity is deleted.
CREATE INDEX IF NOT EXISTS penyewa_auth_user_fk_idx
  ON public.penyewa (auth_user_id)
  WHERE auth_user_id IS NOT NULL;
