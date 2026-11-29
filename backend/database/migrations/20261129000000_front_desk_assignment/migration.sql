-- CreateTable
CREATE TABLE "FrontDeskAssignment" (
    "patientId" TEXT NOT NULL,
    "assigneeId" TEXT NOT NULL,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FrontDeskAssignment_pkey" PRIMARY KEY ("patientId")
);

-- CreateIndex
CREATE INDEX "FrontDeskAssignment_assigneeId_idx" ON "FrontDeskAssignment"("assigneeId");

-- AddForeignKey
ALTER TABLE "FrontDeskAssignment" ADD CONSTRAINT "FrontDeskAssignment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskAssignment" ADD CONSTRAINT "FrontDeskAssignment_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "Profile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FrontDeskAssignment" ADD CONSTRAINT "FrontDeskAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Same defense in depth as every other table: no access through the public Data API.
ALTER TABLE "FrontDeskAssignment" ENABLE ROW LEVEL SECURITY;
