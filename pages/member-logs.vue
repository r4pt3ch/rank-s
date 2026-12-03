<script setup>
const { gymDateTime } = useGymTime();

const tierFilter = ref('all');

const { data: logs, refresh, pending } = await useFetch('/api/member-checkin-logs', {
  query: computed(() => tierFilter.value !== 'all' ? { tier: tierFilter.value } : {}),
});

const { page, totalPages, paged, next, prev } = usePagination(logs, 30);

watch(tierFilter, () => { page.value = 1; refresh(); });

function tierLabel(tier) {
  return tier === 'elite' ? 'Elite' : tier === 'regular' ? 'Regular' : tier || '—';
}
function tierColor(tier) {
  return tier === 'elite' ? '#f0c040' : '#5bb8f5';
}
function statusLabel(row) {
  if (row.voided) return 'Voided';
  if (row.voidStatus === 'pending') return 'Void pending';
  if (row.duplicateVisit) return 'Duplicate';
  return 'Check-in';
}
function statusColor(row) {
  if (row.voided) return '#d4534f';
  if (row.voidStatus === 'pending') return '#e8a94a';
  if (row.duplicateVisit) return '#6b7280';
  return '#4caf88';
}
</script>

<template>
  <div>
    <h1 style="font-size: 22px; font-weight: 800; margin: 0;">Member check-in logs</h1>
    <p style="font-size: 13.5px; color: #8a909b; margin: 6px 0 24px;">
      Check-in history for Regular and Elite members, including points earned and void activity.
    </p>

    <!-- Filters -->
    <div style="display: flex; gap: 10px; margin-bottom: 18px; flex-wrap: wrap; align-items: center;">
      <div style="display: flex; gap: 6px;">
        <button
          v-for="opt in [{ val: 'all', label: 'All members' }, { val: 'regular', label: 'Regular' }, { val: 'elite', label: 'Elite' }]"
          :key="opt.val"
          @click="tierFilter = opt.val"
          :style="{
            padding: '8px 14px',
            borderRadius: '8px',
            border: tierFilter === opt.val ? '1px solid #2f8fd6' : '1px solid #2a2f38',
            background: tierFilter === opt.val ? '#162130' : 'transparent',
            color: tierFilter === opt.val ? '#5bb8f5' : '#8a909b',
            fontWeight: tierFilter === opt.val ? 700 : 500,
            fontSize: '13px',
            cursor: 'pointer',
          }"
        >{{ opt.label }}</button>
      </div>
      <span style="font-size: 12px; color: #5d6470; margin-left: auto;">
        {{ logs?.length || 0 }} total records
      </span>
    </div>

    <!-- Table -->
    <div class="rs-card" style="padding: 0; overflow: hidden;">
      <!-- Header -->
      <div style="display: grid; grid-template-columns: 2fr 90px 160px 70px 80px 110px; gap: 0; padding: 10px 18px; border-bottom: 1px solid #1f242c; background: #0f1218;">
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Member</span>
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Tier</span>
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Date &amp; Time (PHT)</span>
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Points</span>
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Rank</span>
        <span style="font-size: 11px; font-weight: 700; color: #5d6470; text-transform: uppercase; letter-spacing: 0.5px;">Status</span>
      </div>

      <!-- Loading -->
      <div v-if="pending" style="padding: 32px; text-align: center; color: #5d6470; font-size: 13px;">Loading…</div>

      <!-- Empty -->
      <div v-else-if="!paged?.length" style="padding: 32px; text-align: center; color: #5d6470; font-size: 13px;">
        No check-in records found.
      </div>

      <!-- Rows -->
      <template v-else v-for="row in paged" :key="row.id">
        <!-- Main row -->
        <div
          :style="{
            display: 'grid',
            gridTemplateColumns: '2fr 90px 160px 70px 80px 110px',
            gap: 0,
            padding: '12px 18px',
            borderBottom: '1px solid #1a1e26',
            background: row.voided ? 'rgba(212,83,79,0.04)' : 'transparent',
            opacity: row.duplicateVisit ? 0.65 : 1,
          }"
        >
          <!-- Member name + issued by -->
          <div>
            <div style="font-size: 13.5px; font-weight: 600;">{{ row.name }}</div>
            <div v-if="row.issuedBy" style="font-size: 11px; color: #5d6470; margin-top: 2px;">
              by {{ row.issuedBy }}
              <span v-if="row.source === 'kiosk'" style="color: #4aa3e8;"> · kiosk</span>
            </div>
          </div>

          <!-- Tier -->
          <div style="display: flex; align-items: center;">
            <span
              :style="{
                fontSize: '11.5px',
                fontWeight: 700,
                color: tierColor(row.tier),
                background: tierColor(row.tier) + '18',
                padding: '3px 8px',
                borderRadius: '6px',
                whiteSpace: 'nowrap',
              }"
            >{{ tierLabel(row.tier) }}</span>
          </div>

          <!-- Date/Time (PHT) -->
          <div style="display: flex; align-items: center;">
            <span style="font-size: 13px; color: #c8cdd6;">{{ gymDateTime(row.time, { year: 'numeric' }) }}</span>
          </div>

          <!-- Points -->
          <div style="display: flex; align-items: center;">
            <span
              v-if="row.pointsAwarded > 0"
              style="font-size: 13px; font-weight: 700; color: #4caf88;"
            >+{{ row.pointsAwarded }}</span>
            <span v-else style="font-size: 12px; color: #5d6470;">—</span>
          </div>

          <!-- Rank -->
          <div style="display: flex; align-items: center;">
            <RankBadge v-if="row.rank" :rank="row.rank" style="font-size: 12px;" />
            <span v-else style="font-size: 12px; color: #5d6470;">—</span>
          </div>

          <!-- Status -->
          <div style="display: flex; align-items: center;">
            <span
              :style="{
                fontSize: '11.5px',
                fontWeight: 700,
                color: statusColor(row),
                background: statusColor(row) + '1a',
                padding: '3px 8px',
                borderRadius: '6px',
                whiteSpace: 'nowrap',
              }"
            >{{ statusLabel(row) }}</span>
          </div>
        </div>

        <!-- Void aftermath row -->
        <div
          v-if="row.voided && row.voidStatus === 'approved'"
          style="padding: 10px 18px 12px 36px; border-bottom: 1px solid #1a1e26; background: rgba(212,83,79,0.06); display: flex; gap: 24px; flex-wrap: wrap;"
        >
          <!-- Void reason -->
          <div v-if="row.voidReason" style="font-size: 12px; color: #9a6060;">
            <span style="color: #5d6470; font-weight: 600;">Void reason:</span> {{ row.voidReason }}
          </div>

          <!-- Re-check-in -->
          <div v-if="row.reCheckedInAt" style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 11px; background: #1e3a28; color: #4caf88; border-radius: 6px; padding: 3px 8px; font-weight: 700;">↩ Re-checked in</span>
            <span style="font-size: 12px; color: #8a909b;">{{ gymDateTime(row.reCheckedInAt, { year: 'numeric' }) }}</span>
          </div>
          <div v-else style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 11px; background: #1f1a14; color: #7a6040; border-radius: 6px; padding: 3px 8px; font-weight: 600;">No re-check-in recorded</span>
          </div>

          <!-- Membership renewal -->
          <div v-if="row.membershipRenewed" style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 11px; background: #1a2a3a; color: #5bb8f5; border-radius: 6px; padding: 3px 8px; font-weight: 700;">↻ Membership renewed</span>
            <span style="font-size: 12px; color: #8a909b;">{{ gymDateTime(row.membershipRenewedAt, { year: 'numeric' }) }}</span>
          </div>
          <div v-else style="display: flex; align-items: center; gap: 6px;">
            <span style="font-size: 11px; background: #1a1e26; color: #5d6470; border-radius: 6px; padding: 3px 8px; font-weight: 600;">No renewal recorded</span>
          </div>
        </div>

        <!-- Void pending notice -->
        <div
          v-else-if="row.voidStatus === 'pending'"
          style="padding: 8px 18px 10px 36px; border-bottom: 1px solid #1a1e26; background: rgba(232,169,74,0.05);"
        >
          <span style="font-size: 11.5px; color: #e8a94a;">Void request pending review</span>
          <span v-if="row.voidReason" style="font-size: 11.5px; color: #7a6a3a;"> — {{ row.voidReason }}</span>
        </div>
      </template>

      <Pagination
        :page="page"
        :totalPages="totalPages"
        :total="logs?.length || 0"
        :perPage="30"
        @prev="prev"
        @next="next"
      />
    </div>
  </div>
</template>
