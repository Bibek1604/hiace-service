-- Lucky draws: an admin draws winners at random among a trip's confirmed passengers and gives them a discount.
CREATE TYPE "LuckyDrawStatus" AS ENUM ('DRAWN', 'CONFIRMED', 'DISCARDED');
CREATE TYPE "LuckyWinnerStatus" AS ENUM ('AWARDED', 'DISCOUNT_APPLIED', 'CASHBACK_DUE', 'CASHBACK_PAID', 'REVOKED');

CREATE TABLE "LuckyDraw" (
  "id" TEXT NOT NULL,
  "operatorId" TEXT NOT NULL,
  "tripId" TEXT NOT NULL,
  "title" TEXT NOT NULL DEFAULT '',
  "discountPercent" INTEGER NOT NULL,
  "winnerCount" INTEGER NOT NULL,
  "entrants" JSONB NOT NULL,
  "status" "LuckyDrawStatus" NOT NULL DEFAULT 'DRAWN',
  "note" TEXT NOT NULL DEFAULT '',
  "createdById" TEXT NOT NULL,
  "confirmedById" TEXT,
  "confirmedAt" TIMESTAMP(3),
  "discardedById" TEXT,
  "discardedAt" TIMESTAMP(3),
  "discardReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LuckyDraw_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LuckyDraw_discount_percent" CHECK ("discountPercent" BETWEEN 1 AND 100),
  CONSTRAINT "LuckyDraw_winner_count" CHECK ("winnerCount" >= 1)
);

CREATE TABLE "LuckyDrawWinner" (
  "id" TEXT NOT NULL,
  "drawId" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "bookingId" TEXT NOT NULL,
  "passengerId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "seatLabel" TEXT NOT NULL,
  "bookingReference" TEXT NOT NULL,
  "discountPercent" INTEGER NOT NULL,
  "status" "LuckyWinnerStatus" NOT NULL DEFAULT 'AWARDED',
  "appliedBookingId" TEXT,
  "originalAmount" INTEGER,
  "discountAmount" INTEGER,
  "appliedById" TEXT,
  "appliedAt" TIMESTAMP(3),
  "payoutReference" TEXT,
  "note" TEXT NOT NULL DEFAULT '',
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LuckyDrawWinner_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LuckyDrawWinner_discount_percent" CHECK ("discountPercent" BETWEEN 1 AND 100),
  CONSTRAINT "LuckyDrawWinner_discount_amount" CHECK ("discountAmount" IS NULL OR ("discountAmount" >= 0 AND "discountAmount" <= "originalAmount"))
);

CREATE INDEX "LuckyDraw_tripId_createdAt_idx" ON "LuckyDraw"("tripId", "createdAt");
CREATE INDEX "LuckyDraw_createdAt_idx" ON "LuckyDraw"("createdAt" DESC);
-- One lucky-draw discount per booking, and no booking or passenger wins twice in one draw.
CREATE UNIQUE INDEX "LuckyDrawWinner_appliedBookingId_key" ON "LuckyDrawWinner"("appliedBookingId");
CREATE INDEX "LuckyDrawWinner_bookingId_idx" ON "LuckyDrawWinner"("bookingId");
CREATE UNIQUE INDEX "LuckyDrawWinner_drawId_bookingId_key" ON "LuckyDrawWinner"("drawId", "bookingId");
CREATE UNIQUE INDEX "LuckyDrawWinner_drawId_passengerId_key" ON "LuckyDrawWinner"("drawId", "passengerId");
CREATE UNIQUE INDEX "LuckyDrawWinner_drawId_position_key" ON "LuckyDrawWinner"("drawId", "position");

ALTER TABLE "LuckyDraw" ADD CONSTRAINT "LuckyDraw_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_drawId_fkey" FOREIGN KEY ("drawId") REFERENCES "LuckyDraw"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_passengerId_fkey" FOREIGN KEY ("passengerId") REFERENCES "Passenger"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LuckyDrawWinner" ADD CONSTRAINT "LuckyDrawWinner_appliedBookingId_fkey" FOREIGN KEY ("appliedBookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
