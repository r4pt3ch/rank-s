import Member from "../../utils/models/Member";
import { connectDB } from "../../utils/db";
import { requireRole } from "../../utils/auth";
import { getThresholds, rankFromPoints } from "../../utils/helpers";

// Lightweight Regular / Elite member list for the member picker on the check-in logs page.
// Deliberately leaves out PINs, QR and barcode values.
export default defineEventHandler(async (event) => {
  await connectDB();
  await requireRole(event, ["superadmin"]);

  const [members, thresholds] = await Promise.all([
    Member.find({
      $or: [
        { membershipTier: { $in: ["regular", "elite"] } },
        { membershipCategory: { $in: ["regular", "elite"] } },
      ],
    })
      .select("name firstName lastName phone points membershipTier membershipCategory archived")
      .sort({ name: 1 })
      .lean(),
    getThresholds(),
  ]);

  return members.map((m: any) => ({
    id: String(m._id),
    name: m.name,
    phone: m.phone || "",
    tier: m.membershipTier || m.membershipCategory,
    rank: rankFromPoints(m.points || 0, thresholds),
    archived: !!m.archived,
  }));
});
