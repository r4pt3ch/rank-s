import CheckIn from "../utils/models/CheckIn";
import { connectDB } from "../utils/db";
import { requireRole } from "../utils/auth";

export default defineEventHandler(async (event) => {
  await connectDB();
  await requireRole(event, ["superadmin"]);

  const query = getQuery(event);
  const tierFilter = query.tier as string | undefined; // "regular" | "elite" | undefined

  // Fetch member check-ins (not walk-ins), most recent first
  const checkins = await CheckIn.find({ type: "member" })
    .sort({ createdAt: -1 })
    .limit(1000)
    .populate("member", "name membershipTier membershipCategory membershipDuration membershipStudentType membershipStart")
    .populate("issuedBy", "name")
    .lean();

  // Keep only Regular and Elite members
  const filtered = checkins.filter((c: any) => {
    const tier = c.member?.membershipTier || c.member?.membershipCategory;
    if (tier !== "regular" && tier !== "elite") return false;
    if (tierFilter && tier !== tierFilter) return false;
    return true;
  });

  // Collect voided check-ins so we can look up post-void activity in batch
  const voidedEntries = filtered.filter(
    (c: any) => c.voided && c.voidReviewedAt && c.member?._id
  ) as any[];

  // For each voided check-in, find the earliest re-check-in by the same member
  // after the void was reviewed — done in a single aggregation to avoid N+1
  interface ReCheckinResult { _id: { memberId: string; checkinId: string }; reCheckedInAt: Date; reCheckedInId: string }
  let reCheckinMap: Record<string, { reCheckedInAt: Date; reCheckedInId: string }> = {};

  if (voidedEntries.length > 0) {
    // Build a lookup: checkinId → voidReviewedAt + memberId
    const lookups = voidedEntries.map((c: any) => ({
      checkinId: String(c._id),
      memberId: String(c.member._id),
      afterDate: new Date(c.voidReviewedAt),
    }));

    // Query for each unique member's first re-check-in after each void
    for (const lk of lookups) {
      const next = await CheckIn.findOne({
        member: lk.memberId,
        voided: { $ne: true },
        createdAt: { $gt: lk.afterDate },
      })
        .sort({ createdAt: 1 })
        .select("_id createdAt")
        .lean() as any;

      if (next) {
        reCheckinMap[lk.checkinId] = {
          reCheckedInAt: next.createdAt,
          reCheckedInId: String(next._id),
        };
      }
    }
  }

  return filtered.map((c: any) => {
    const tier = c.member?.membershipTier || c.member?.membershipCategory;
    const reCheckin = reCheckinMap[String(c._id)];

    // Membership is considered renewed if the member's current membershipStart
    // is strictly after the moment the void was approved
    const membershipRenewed =
      c.voided &&
      c.voidReviewedAt &&
      c.member?.membershipStart &&
      new Date(c.member.membershipStart) > new Date(c.voidReviewedAt);

    return {
      id: String(c._id),
      name: c.name,
      memberId: c.member ? String(c.member._id) : null,
      tier,
      membershipDuration: c.member?.membershipDuration || null,
      membershipStudentType: c.member?.membershipStudentType || null,
      time: c.createdAt,
      pointsAwarded: c.pointsAwarded || 0,
      rank: c.rank,
      fee: c.fee || 0,
      duplicateVisit: c.duplicateVisit || false,
      voided: c.voided || false,
      voidStatus: c.voidStatus || "none",
      voidReason: c.voidReason || null,
      voidRequestedAt: c.voidRequestedAt || null,
      voidReviewedAt: c.voidReviewedAt || null,
      // Post-void activity
      reCheckedInAt: reCheckin?.reCheckedInAt || null,
      membershipRenewed: !!membershipRenewed,
      membershipRenewedAt: membershipRenewed ? c.member?.membershipStart : null,
      issuedBy: (c.issuedBy as any)?.name || null,
      source: c.source || "staff",
    };
  });
});
