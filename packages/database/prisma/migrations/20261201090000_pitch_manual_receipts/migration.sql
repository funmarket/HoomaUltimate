DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "PitchBooking" WHERE "quotedPriceMinor" > 0) THEN
        RAISE EXCEPTION 'Pitch booking receipt migration requires reconciliation of existing paid-price bookings';
    END IF;
END;
$$;

CREATE TYPE "PitchBookingPaymentMethod" AS ENUM ('CASH', 'PAY_BY_PHONE');
CREATE TYPE "PitchBookingPaymentStatus" AS ENUM ('NOT_REQUIRED', 'UNPAID', 'PAID');

ALTER TABLE "PitchBooking"
    ADD COLUMN "paymentMethod" "PitchBookingPaymentMethod",
    ADD COLUMN "paymentStatus" "PitchBookingPaymentStatus" NOT NULL DEFAULT 'NOT_REQUIRED';

ALTER TABLE "PitchBooking"
    ADD CONSTRAINT "PitchBooking_payment_receipt_consistency_chk"
    CHECK (
        ("quotedPriceMinor" = 0 AND "paymentMethod" IS NULL AND "paymentStatus" = 'NOT_REQUIRED')
        OR
        ("quotedPriceMinor" > 0 AND "paymentMethod" IS NOT NULL AND "paymentStatus" IN ('UNPAID', 'PAID'))
    );
