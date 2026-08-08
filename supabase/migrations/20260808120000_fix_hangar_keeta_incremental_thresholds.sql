-- Fix a sawtooth in the "هنجر و كيتا شهر 6" order-based scheme: the 2500 base
-- was restarted at every incremental band, so more orders could pay LESS.
--   699 orders -> 2500 + (699-650)*7 = 2843
--   700 orders -> 2500 + (700-700)*8 = 2500   (343 less for one more order)
-- The same drop happened at 550 and 650.
--
-- Cause: every base_plus_incremental tier stored incremental_threshold equal to
-- its own from_orders — the SchemeFormModal default
-- (`t.incrementalThreshold ?? t.from`) when the field is left untouched.
-- calculate_order_salary_for_app prices such a tier as
--   price_per_order + GREATEST(orders - incremental_threshold, 0) * incremental_price
-- so each new band zeroed the surplus instead of continuing from the flat band.
--
-- Fix: anchor every incremental tier's threshold at the end of the flat band the
-- 2500 base already pays for (480 here — derived from the data, not hardcoded),
-- and close the 549 overlap between the 481-549 and 549-649 tiers.
--
-- Idempotent, and a no-op on databases without this scheme (fresh/CI).

BEGIN;

DO $$
DECLARE
  v_scheme_id UUID;
  v_base_end INTEGER;
  v_updated INTEGER;
  v_prev_to INTEGER;
  v_tier RECORD;
BEGIN
  SELECT id
  INTO v_scheme_id
  FROM public.salary_schemes
  WHERE TRIM(name) = 'هنجر و كيتا شهر 6';

  IF v_scheme_id IS NULL THEN
    RAISE NOTICE 'Scheme "هنجر و كيتا شهر 6" not present; nothing to fix.';
    RETURN;
  END IF;

  -- The flat/band part of the curve the 2500 base covers. Its upper bound is
  -- where incremental pricing must start counting from.
  SELECT MAX(to_orders)
  INTO v_base_end
  FROM public.salary_scheme_tiers
  WHERE scheme_id = v_scheme_id
    AND COALESCE(tier_type, 'total_multiplier') <> 'base_plus_incremental'
    AND to_orders IS NOT NULL;

  IF v_base_end IS NULL THEN
    RAISE EXCEPTION
      'Scheme % has no bounded non-incremental tier to anchor thresholds on', v_scheme_id;
  END IF;

  UPDATE public.salary_scheme_tiers
  SET incremental_threshold = v_base_end
  WHERE scheme_id = v_scheme_id
    AND tier_type = 'base_plus_incremental'
    AND incremental_threshold IS DISTINCT FROM v_base_end;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RAISE NOTICE 'Anchored % incremental tier(s) at % orders.', v_updated, v_base_end;

  -- Each tier must start one order after the previous one ends.
  v_prev_to := NULL;
  FOR v_tier IN
    SELECT id, tier_order, from_orders, to_orders
    FROM public.salary_scheme_tiers
    WHERE scheme_id = v_scheme_id
    ORDER BY tier_order
  LOOP
    IF v_prev_to IS NOT NULL AND v_tier.from_orders <= v_prev_to THEN
      UPDATE public.salary_scheme_tiers
      SET from_orders = v_prev_to + 1
      WHERE id = v_tier.id;

      RAISE NOTICE 'Tier % start moved from % to % (overlapped previous tier ending at %).',
        v_tier.tier_order, v_tier.from_orders, v_prev_to + 1, v_prev_to;
    END IF;

    v_prev_to := v_tier.to_orders;
  END LOOP;
END;
$$;

COMMIT;
