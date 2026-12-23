COMMENT ON COLUMN public.penyewa.account_linked_at
  IS 'Timestamp when an existing renter profile is linked, or a new renter profile is created and linked, only after a valid Smart Booking credential has been proven.';
COMMENT ON FUNCTION public.customer_account_register_profile(text)
  IS 'Checks whether the authenticated phone has an existing renter profile; never claims or creates a renter identity before booking credential proof.';
COMMENT ON FUNCTION public.customer_account_link_from_booking_session(text)
  IS 'Links the authenticated customer identity to a renter profile only after a valid, same-phone Smart Booking portal session is proven.';
