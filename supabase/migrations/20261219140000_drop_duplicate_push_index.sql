-- push_subscriptions had two identical indexes on user_id (0010 and the
-- episode push alerts migration). Keep the 0010 one, drop the duplicate.
drop index if exists public.push_subscriptions_user_idx;
