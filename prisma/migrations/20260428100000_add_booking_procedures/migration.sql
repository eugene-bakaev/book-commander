-- CreateTable
CREATE TABLE "BookingProcedure" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "procedureId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "BookingProcedure_pkey" PRIMARY KEY ("id")
);

-- Backfill existing single-procedure bookings as the first procedure entry.
INSERT INTO "BookingProcedure" ("id", "bookingId", "procedureId", "position")
SELECT "id" || '_procedure_0', "id", "procedureId", 0
FROM "Booking";

-- CreateIndex
CREATE UNIQUE INDEX "BookingProcedure_bookingId_position_key" ON "BookingProcedure"("bookingId", "position");

-- CreateIndex
CREATE INDEX "BookingProcedure_procedureId_idx" ON "BookingProcedure"("procedureId");

-- AddForeignKey
ALTER TABLE "BookingProcedure" ADD CONSTRAINT "BookingProcedure_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingProcedure" ADD CONSTRAINT "BookingProcedure_procedureId_fkey" FOREIGN KEY ("procedureId") REFERENCES "Procedure"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- DropForeignKey
ALTER TABLE "Booking" DROP CONSTRAINT "Booking_procedureId_fkey";

-- DropIndex
DROP INDEX "Booking_procedureId_idx";

-- AlterTable
ALTER TABLE "Booking" DROP COLUMN "procedureId";
