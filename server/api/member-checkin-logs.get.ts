import mongoose from "mongoose";
import CheckIn from "../utils/models/CheckIn";
import Member from "../utils/models/Member";
import { connectDB } from "../utils/db";
import { requireRole } from "../utils/auth";
import { getThresholds, rankFromPoints, membershipStatus } from "../utils/helpers";

const MEMBER_FIELDS =
  "name membershipTier membershipCategory membershipDuration membershipStudentType membershipStart membershipExpiry membershipPaused points joinDate archived";

// GET /api/member-checkin-logs
//   ?tier=regular|elite   — all Regular / Elite member check-ins (latest 1000)
//   ?member=<memberId>    — one member's full check-in history plus a summary
export default defineEventHandler(async (event) => {
  await connectDB();
  await requireRole(event, ["superadmin"]);

  const query = getQuery(event);
  const tierFilter = query.tier === "regular" || query.tier === "elite" ? String(query.tier) : undefined;
  const memberId = query.member ? String(query.member) : "";

  // ---------- One member ----------
  if (memberId) {
    if (!mongoose.isValidObjectId(memberId)) {
      throw createError({ statusCode: 400, statusMessage: "Invalid member." });
    }
    const [member, thresholds] = await Promise.all([
      Member.findById(memberId).select(MEMBER_FIELDS).lean(),
      getThresholds(),
    ]);
    if (!member) throw createError({ statusCode: 404, statusMessage: "Member not found." });

    // Oldest first so post-void re-check-ins can be found without extra queries.
    const checkins = await CheckIn.find({ member: memberId, type: "member" })
      .sort({ createdAt: 1 })
      .populate("issuedBy", "name")
      .lean();

    const logs = checkins
      .map((c: any) => serialize({ ...c, member }, reCheckinFromList(c, checkins)))
      .reverse(); // newest first for display

    const m: any = member;
    const counted = logs.filter((l) => !l.voided && !l.duplicateVisit);
    const voided = logs.filter((l) => l.voided);

    return {
      member: {
        id: String(m._id),
        name: m.name,
        tier: m.membershipTier || m.membershipCategory,
        membershipDuration: m.membershipDuration || null,
        membershipStudentType: m.membershipStudentType || null,
        membershipStart: m.membershipStart || null,
        membershipExpiry: m.membershipExpiry || null,
        membershipStatus: membershipStatus(m),
        joinDate: m.joinDate || null,
        archived: !!m.archived,
        points: m.points || 0,
        rank: rankFromPoints(m.points || 0, thresholds),
      },
      summary: {
        totalCheckins: logs.length,
        countedCheckins: counted.length,
        duplicates: logs.filter((l) => l.duplicateVisit && !l.voided).length,
        voided: voided.length,
        pendingVoids: logs.filter((l) => !l.voided && l.voidStatus === "pending").length,
        pointsFromCheckins: counted.reduce((s, l) => s + l.pointsAwarded, 0),
        reCheckedInAfterVoid: voided.filter((l) => l.reCheckedInAt).length,
        renewedAfterVoid: voided.filter((l) => l.membershipRenewed).length,
        firstCheckin: logs.length ? logs[logs.length - 1].time : null,
        lastCheckin: logs.length ? logs[0].time : null,
      },
      logs,
    };
  }

  // ---------- All Regular / Elite members ----------
  const checkins = await CheckIn.find({ type: "member" })
    .sort({ createdAt: -1 })
    .limit(1000)
    .populate("member", MEMBER_FIELDS)
    .populate("issuedBy", "name")
    .lean();

  const filtered = checkins.filter((c: any) => {
    const tier = c.member?.membershipTier || c.member?.membershipCategory;
    if (tier !== "regular" && tier !== "elite") return false;
    if (tierFilter && tier !== tierFilter) return false;
    return true;
  });

  // Earliest non-voided check-in by the same member after each approved void.
  const reCheckinMap: Record<string, any> = {};
  for (const c of filtered as any[]) {
    if (!c.voided || !c.voidReviewedAt || !c.member?._id) continue;
    const next: any = await CheckIn.findOne({
      member: c.member._id,
      voided: { $ne: true },
      createdAt: { $gt: new Date(c.voidReviewedAt) },
    })
      .sort({ createdAt: 1 })
      .select("createdAt")
      .lean();
    if (next) reCheckinMap[String(c._id)] = next.createdAt;
  }

  return {
    member: null,
    summary: null,
    logs: filtered.map((c: any) => serialize(c, reCheckinMap[String(c._id)] || null)),
  };
});

// Earliest non-voided check-in after this one's void was approved, from the member's own list (oldest first).
function reCheckinFromList(c: any, list: any[]) {
  if (!c.voided || !c.voidReviewedAt) return null;
  const after = new Date(c.voidReviewedAt).getTime();
  const next = list.find((x) => !x.voided && new Date(x.createdAt).getTime() > after);
  return next ? next.createdAt : null;
}

function serialize(c: any, reCheckedInAt: Date | null) {
  const tier = c.member?.membershipTier || c.member?.membershipCategory;
  // Renewed if the member's current membership started after the void was approved.
  const membershipRenewed = !!(
    c.voided &&
    c.voidReviewedAt &&
    c.member?.membershipStart &&
    new Date(c.member.membershipStart) > new Date(c.voidReviewedAt)
  );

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
    reCheckedInAt: reCheckedInAt || null,
    membershipRenewed,
    membershipRenewedAt: membershipRenewed ? c.member?.membershipStart : null,
    issuedBy: c.issuedBy?.name || null,
    source: c.source || "staff",
  };
}
