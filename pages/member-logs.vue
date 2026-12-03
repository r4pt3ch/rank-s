<script setup>
const { gymDateTime, gymDate } = useGymTime();
const route = useRoute();
const router = useRouter();

const tierFilter = ref("all");
const selectedId = ref(route.query.member ? String(route.query.member) : "");

// ---- Member picker ----
const { data: memberList } = await useFetch("/api/member-checkin-logs/members");
const search = ref("");
const pickerOpen = ref(false);
const highlight = ref(0);

const pickerResults = computed(() => {
  const q = search.value.trim().toLowerCase();
  let list = memberList.value || [];
  if (tierFilter.value !== "all") list = list.filter((m) => m.tier === tierFilter.value);
  if (q) list = list.filter((m) => m.name.toLowerCase().includes(q) || (m.phone || "").includes(q));
  return list.slice(0, 50);
});
watch(search, () => { highlight.value = 0; pickerOpen.value = true; });

function selectMember(id) {
  selectedId.value = id;
  search.value = "";
  pickerOpen.value = false;
}
function clearMember() {
  selectedId.value = "";
}
function onPickerKey(e) {
  const n = pickerResults.value.length;
  if (e.key === "ArrowDown") { e.preventDefault(); pickerOpen.value = true; highlight.value = Math.min(n - 1, highlight.value + 1); }
  else if (e.key === "ArrowUp") { e.preventDefault(); highlight.value = Math.max(0, highlight.value - 1); }
  else if (e.key === "Enter" && n) { e.preventDefault(); selectMember(pickerResults.value[highlight.value].id); }
  else if (e.key === "Escape") { pickerOpen.value = false; }
}
function closePickerSoon() {
  setTimeout(() => (pickerOpen.value = false), 150); // let a click on a result land first
}

// Keep ?member= in the URL so a member's log can be bookmarked or refreshed.
watch(selectedId, (id) => {
  router.replace({ query: { ...route.query, member: id || undefined } });
});

// ---- Logs ----
const { data, pending, error } = await useFetch("/api/member-checkin-logs", {
  query: computed(() => (selectedId.value ? { member: selectedId.value } : tierFilter.value !== "all" ? { tier: tierFilter.value } : {})),
});
const logs = computed(() => data.value?.logs || []);
const member = computed(() => data.value?.member || null);
const summary = computed(() => data.value?.summary || null);

const { page, totalPages, paged, next, prev } = usePagination(logs, 30);
watch(tierFilter, () => { page.value = 1; });

// ---- Labels ----
const DURATION_LABELS = { weekly: "Weekly", monthly: "Monthly", quarterly: "3 months", sixmonth: "6 months", annual: "Annual" };
function tierLabel(tier) {
  return tier === "elite" ? "Elite" : tier === "regular" ? "Regular" : tier || "—";
}
function tierColor(tier) {
  return tier === "elite" ? "#f0c040" : "#5bb8f5";
}
function membershipLine(m) {
  const parts = [tierLabel(m.tier)];
  if (m.membershipDuration) parts.push(DURATION_LABELS[m.membershipDuration] || m.membershipDuration);
  if (m.membershipStudentType) parts.push(m.membershipStudentType === "student" ? "Student" : "Non-student");
  return parts.join(" · ");
}
function membershipStatusStyle(s) {
  if (s === "active") return { text: "Active", color: "#4caf88" };
  if (s === "expired") return { text: "Expired", color: "#d4534f" };
  if (s === "paused") return { text: "Paused", color: "#e8a94a" };
  return { text: "No membership", color: "#6b7280" };
}
function statusLabel(row) {
  if (row.voided) return "Voided";
  if (row.voidStatus === "pending") return "Void pending";
  if (row.duplicateVisit) return "Duplicate";
  return "Check-in";
}
function statusColor(row) {
  if (row.voided) return "#d4534f";
  if (row.voidStatus === "pending") return "#e8a94a";
  if (row.duplicateVisit) return "#6b7280";
  return "#4caf88";
}

// ---- CSV export ----
function exportCSV() {
  const rows = [
    member.value
      ? ["Rank S — Member check-in log", member.value.name, membershipLine(member.value)]
      : ["Rank S — Member check-in logs", tierFilter.value === "all" ? "All Regular & Elite members" : tierLabel(tierFilter.value)],
  ];
  if (member.value && summary.value) {
    const s = summary.value;
    rows.push(
      [],
      ["Current points", member.value.points], ["Current rank", member.value.rank],
      ["Membership status", membershipStatusStyle(member.value.membershipStatus).text],
      ["Membership start", member.value.membershipStart ? gymDate(member.value.membershipStart) : ""],
      ["Membership expiry", member.value.membershipExpiry ? gymDate(member.value.membershipExpiry) : ""],
      ["Total check-ins", s.totalCheckins], ["Counted check-ins", s.countedCheckins],
      ["Duplicates", s.duplicates], ["Voided", s.voided], ["Void pending", s.pendingVoids],
      ["Points from check-ins", s.pointsFromCheckins],
      ["Re-checked in after a void", s.reCheckedInAfterVoid], ["Renewed after a void", s.renewedAfterVoid],
    );
  }
  rows.push(
    [],
    ["Member", "Tier", "Date & time", "Points", "Rank at check-in", "Status", "Checked in by", "Source", "Void reason", "Void approved", "Re-checked in", "Membership renewed"],
    ...logs.value.map((r) => [
      r.name, tierLabel(r.tier), gymDateTime(r.time, { year: "numeric" }), r.pointsAwarded, r.rank || "", statusLabel(r),
      r.issuedBy || "", r.source, r.voidReason || "",
      r.voidReviewedAt && r.voided ? gymDateTime(r.voidReviewedAt, { year: "numeric" }) : "",
      r.voided ? (r.reCheckedInAt ? gymDateTime(r.reCheckedInAt, { year: "numeric" }) : "No") : "",
      r.voided ? (r.membershipRenewed ? gymDateTime(r.membershipRenewedAt, { year: "numeric" }) : "No") : "",
    ]),
  );
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
  const slug = member.value ? member.value.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") : tierFilter.value;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = `rank-s-checkin-log-${slug}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}
</script>

<template>
  <div>
    <h1 style="font-size: 22px; font-weight: 800; margin: 0;">Member check-in logs</h1>
    <p style="font-size: 13.5px; color: #8a909b; margin: 6px 0 20px;">
      Check-in history for Regular and Elite members, including points earned and void activity. Pick a member to see their full history.
    </p>

    <!-- Member picker + filters -->
    <div style="display: flex; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; align-items: center;">
      <div style="position: relative; flex: 1 1 280px; max-width: 420px;">
        <input
          v-model="search"
          class="rs-input"
          type="search"
          autocomplete="off"
          placeholder="Search a member by name or phone…"
          aria-label="Search a member"
          role="combobox"
          :aria-expanded="pickerOpen"
          aria-controls="ml-picker-list"
          @focus="pickerOpen = true"
          @blur="closePickerSoon"
          @keydown="onPickerKey"
        />
        <div v-if="pickerOpen" id="ml-picker-list" role="listbox" class="ml-picker">
          <div v-if="!pickerResults.length" style="padding: 12px 14px; font-size: 12.5px; color: #5d6470;">No matching Regular or Elite members.</div>
          <button
            v-for="(m, i) in pickerResults" :key="m.id" type="button" role="option"
            :aria-selected="m.id === selectedId"
            class="ml-picker-item" :class="{ hl: i === highlight }"
            @mousedown.prevent="selectMember(m.id)" @mouseenter="highlight = i"
          >
            <RankBadge :rank="m.rank" size="sm" />
            <span style="flex: 1; min-width: 0; text-align: left;">
              <span style="display:block; font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">{{ m.name }}</span>
              <span style="display:block; font-size: 11px; color: #5d6470;">{{ m.phone || "No phone" }}<span v-if="m.archived"> · archived</span></span>
            </span>
            <span :style="{ fontSize: '11px', fontWeight: 700, color: tierColor(m.tier) }">{{ tierLabel(m.tier) }}</span>
          </button>
        </div>
      </div>

      <div v-if="!selectedId" style="display: flex; gap: 6px;">
        <button
          v-for="opt in [{ val: 'all', label: 'All members' }, { val: 'regular', label: 'Regular' }, { val: 'elite', label: 'Elite' }]"
          :key="opt.val"
          type="button"
          class="ml-tab" :class="{ active: tierFilter === opt.val }"
          @click="tierFilter = opt.val"
        >{{ opt.label }}</button>
      </div>
      <button v-else type="button" class="ml-tab" @click="clearMember">← All members</button>

      <span style="font-size: 12px; color: #5d6470; margin-left: auto;">{{ logs.length }} record{{ logs.length === 1 ? "" : "s" }}</span>
      <button type="button" class="rs-btn-secondary" style="font-size: 12.5px; padding: 7px 12px;" :disabled="!logs.length" @click="exportCSV">Export CSV</button>
    </div>

    <div v-if="error" class="rs-card" style="color: #e36b6b; font-size: 13px; margin-bottom: 18px;">
      {{ error.data?.statusMessage || "Could not load the check-in logs." }}
      <button v-if="selectedId" type="button" class="ml-tab" style="margin-left: 8px;" @click="clearMember">Back to all members</button>
    </div>

    <!-- Selected member profile + summary -->
    <div v-if="member && summary" class="rs-card" style="margin-bottom: 18px;">
      <div style="display: flex; gap: 14px; align-items: center; flex-wrap: wrap; margin-bottom: 16px;">
        <RankBadge :rank="member.rank" size="lg" />
        <div style="flex: 1; min-width: 200px;">
          <div style="font-size: 18px; font-weight: 800;">{{ member.name }}<span v-if="member.archived" style="font-size: 11px; color: #7a8190; font-weight: 600; margin-left: 8px;">ARCHIVED</span></div>
          <div style="font-size: 12.5px; color: #8a909b; margin-top: 2px;">
            <span :style="{ color: tierColor(member.tier), fontWeight: 700 }">{{ membershipLine(member) }}</span>
            · <span :style="{ color: membershipStatusStyle(member.membershipStatus).color, fontWeight: 600 }">{{ membershipStatusStyle(member.membershipStatus).text }}</span>
          </div>
          <div style="font-size: 11.5px; color: #5d6470; margin-top: 2px;">
            <span v-if="member.membershipStart">Started {{ gymDate(member.membershipStart) }}</span>
            <span v-if="member.membershipExpiry"> · expires {{ gymDate(member.membershipExpiry) }}</span>
            <span v-if="member.joinDate"> · joined {{ gymDate(member.joinDate) }}</span>
          </div>
        </div>
        <div style="text-align: right;">
          <div style="font-size: 24px; font-weight: 800; font-variant-numeric: tabular-nums;">{{ member.points.toLocaleString() }}</div>
          <div style="font-size: 11px; color: #5d6470;">current points · Rank {{ member.rank }}</div>
        </div>
      </div>
      <div class="ml-stats">
        <div class="ml-stat"><div class="ml-stat-v">{{ summary.totalCheckins }}</div><div class="ml-stat-l">Total check-ins</div></div>
        <div class="ml-stat"><div class="ml-stat-v" style="color:#4caf88;">{{ summary.countedCheckins }}</div><div class="ml-stat-l">Counted</div></div>
        <div class="ml-stat"><div class="ml-stat-v" style="color:#4caf88;">+{{ summary.pointsFromCheckins }}</div><div class="ml-stat-l">Points from check-ins</div></div>
        <div class="ml-stat"><div class="ml-stat-v" style="color:#8a909b;">{{ summary.duplicates }}</div><div class="ml-stat-l">Duplicates</div></div>
        <div class="ml-stat"><div class="ml-stat-v" :style="{ color: summary.voided ? '#d4534f' : '' }">{{ summary.voided }}</div><div class="ml-stat-l">Voided<span v-if="summary.pendingVoids"> · {{ summary.pendingVoids }} pending</span></div></div>
        <div class="ml-stat"><div class="ml-stat-v">{{ summary.reCheckedInAfterVoid }}/{{ summary.voided }}</div><div class="ml-stat-l">Re-checked in after void</div></div>
        <div class="ml-stat"><div class="ml-stat-v">{{ summary.renewedAfterVoid }}/{{ summary.voided }}</div><div class="ml-stat-l">Renewed after void</div></div>
      </div>
      <div style="font-size: 11.5px; color: #5d6470; margin-top: 12px;">
        <span v-if="summary.firstCheckin">First check-in {{ gymDateTime(summary.firstCheckin, { year: "numeric" }) }} · last {{ gymDateTime(summary.lastCheckin, { year: "numeric" }) }}</span>
        <span v-else>No check-ins recorded yet.</span>
      </div>
    </div>

    <!-- Table -->
    <div class="rs-card" style="padding: 0; overflow: hidden;">
      <div class="rs-table-scroll">
        <div style="min-width: 680px;">
          <div class="ml-row ml-head">
            <span>Member</span><span>Tier</span><span>Date &amp; time (PHT)</span><span>Points</span><span>Rank</span><span>Status</span>
          </div>

          <div v-if="pending" style="padding: 32px; text-align: center; color: #5d6470; font-size: 13px;">Loading…</div>
          <div v-else-if="!paged?.length" style="padding: 32px; text-align: center; color: #5d6470; font-size: 13px;">No check-in records found.</div>

          <template v-else v-for="row in paged" :key="row.id">
            <div class="ml-row" :style="{ background: row.voided ? 'rgba(212,83,79,0.04)' : 'transparent', opacity: row.duplicateVisit && !row.voided ? 0.65 : 1 }">
              <div style="min-width: 0;">
                <button
                  v-if="!selectedId && row.memberId" type="button" class="ml-name-link"
                  :title="`See ${row.name}'s full history`" @click="selectMember(row.memberId)"
                >{{ row.name }}</button>
                <div v-else style="font-size: 13.5px; font-weight: 600;">{{ row.name }}</div>
                <div v-if="row.issuedBy || row.source === 'kiosk'" style="font-size: 11px; color: #5d6470; margin-top: 2px;">
                  <span v-if="row.issuedBy">by {{ row.issuedBy }}</span>
                  <span v-if="row.source === 'kiosk'" style="color: #4aa3e8;"><span v-if="row.issuedBy"> · </span>kiosk</span>
                </div>
              </div>
              <div><span class="ml-pill" :style="{ color: tierColor(row.tier), background: tierColor(row.tier) + '18' }">{{ tierLabel(row.tier) }}</span></div>
              <div><span style="font-size: 13px; color: #c8cdd6;">{{ gymDateTime(row.time, { year: 'numeric' }) }}</span></div>
              <div>
                <span v-if="row.pointsAwarded > 0" style="font-size: 13px; font-weight: 700;" :style="{ color: row.voided ? '#7a8190' : '#4caf88', textDecoration: row.voided ? 'line-through' : 'none' }">+{{ row.pointsAwarded }}</span>
                <span v-else style="font-size: 12px; color: #5d6470;">—</span>
              </div>
              <div>
                <RankBadge v-if="row.rank" :rank="row.rank" size="sm" />
                <span v-else style="font-size: 12px; color: #5d6470;">—</span>
              </div>
              <div><span class="ml-pill" :style="{ color: statusColor(row), background: statusColor(row) + '1a' }">{{ statusLabel(row) }}</span></div>
            </div>

            <!-- Void aftermath -->
            <div v-if="row.voided && row.voidStatus === 'approved'" class="ml-sub" style="background: rgba(212,83,79,0.06);">
              <div v-if="row.voidReason" style="font-size: 12px; color: #9a6060;"><span style="color: #5d6470; font-weight: 600;">Void reason:</span> {{ row.voidReason }}</div>
              <div v-if="row.voidReviewedAt" style="font-size: 12px; color: #7a8190;">Voided {{ gymDateTime(row.voidReviewedAt, { year: 'numeric' }) }}</div>
              <div v-if="row.reCheckedInAt" style="display: flex; align-items: center; gap: 6px;">
                <span class="ml-tag" style="background: #1e3a28; color: #4caf88;">↩ Re-checked in</span>
                <span style="font-size: 12px; color: #8a909b;">{{ gymDateTime(row.reCheckedInAt, { year: 'numeric' }) }}</span>
              </div>
              <span v-else class="ml-tag" style="background: #1f1a14; color: #7a6040;">No re-check-in recorded</span>
              <div v-if="row.membershipRenewed" style="display: flex; align-items: center; gap: 6px;">
                <span class="ml-tag" style="background: #1a2a3a; color: #5bb8f5;">↻ Membership renewed</span>
                <span style="font-size: 12px; color: #8a909b;">{{ gymDateTime(row.membershipRenewedAt, { year: 'numeric' }) }}</span>
              </div>
              <span v-else class="ml-tag" style="background: #1a1e26; color: #5d6470;">No renewal recorded</span>
            </div>
            <div v-else-if="row.voidStatus === 'pending'" class="ml-sub" style="background: rgba(232,169,74,0.05);">
              <span style="font-size: 11.5px; color: #e8a94a;">Void request pending review<span v-if="row.voidReason" style="color: #7a6a3a;"> — {{ row.voidReason }}</span></span>
            </div>
          </template>
        </div>
      </div>

      <Pagination :page="page" :totalPages="totalPages" :total="logs.length" :perPage="30" @prev="prev" @next="next" />
    </div>
    <p v-if="!selectedId && logs.length >= 1000" style="font-size: 11.5px; color: #5d6470; margin-top: 10px;">
      Showing the latest 1,000 member check-ins. Pick a member to see their complete history.
    </p>
  </div>
</template>

<style scoped>
.ml-row {
  display: grid;
  grid-template-columns: 2fr 90px 170px 70px 70px 110px;
  align-items: center;
  padding: 12px 18px;
  border-bottom: 1px solid #1a1e26;
}
.ml-head {
  padding: 10px 18px;
  border-bottom: 1px solid #1f242c;
  background: #0f1218;
  font-size: 11px;
  font-weight: 700;
  color: #5d6470;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}
.ml-sub {
  padding: 10px 18px 12px 36px;
  border-bottom: 1px solid #1a1e26;
  display: flex;
  gap: 8px 24px;
  flex-wrap: wrap;
  align-items: center;
}
.ml-pill { font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 6px; white-space: nowrap; }
.ml-tag { font-size: 11px; border-radius: 6px; padding: 3px 8px; font-weight: 700; }
.ml-tab {
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid #2a2f38;
  background: transparent;
  color: #8a909b;
  font-weight: 500;
  font-size: 13px;
  cursor: pointer;
}
.ml-tab.active { border-color: #2f8fd6; background: #162130; color: #5bb8f5; font-weight: 700; }
.ml-name-link {
  all: unset;
  cursor: pointer;
  font-size: 13.5px;
  font-weight: 600;
  color: #e6e8eb;
  border-bottom: 1px dashed #3a414c;
}
.ml-name-link:hover, .ml-name-link:focus-visible { color: #5bb8f5; border-bottom-color: #5bb8f5; }
.ml-picker {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  right: 0;
  z-index: 40;
  max-height: 320px;
  overflow-y: auto;
  background: #13161b;
  border: 1px solid #2a2f38;
  border-radius: 10px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45);
}
.ml-picker-item {
  all: unset;
  box-sizing: border-box;
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  cursor: pointer;
  border-bottom: 1px solid #1a1e26;
}
.ml-picker-item.hl { background: #1c2128; }
.ml-stats { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 10px; }
.ml-stat { background: #0f1216; border: 1px solid #1f242c; border-radius: 10px; padding: 10px 12px; }
.ml-stat-v { font-size: 18px; font-weight: 800; font-variant-numeric: tabular-nums; }
.ml-stat-l { font-size: 11px; color: #7a8190; margin-top: 2px; }
@media (max-width: 900px) {
  .ml-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
