/* slots.js — 인터뷰 슬롯 만들기 (브라우저와 서버가 함께 씀)
 * 리서처 기준(서울, 평일 9~18시, 점심시간 제외)으로 앞으로 평일 5일의 슬롯을 만든다.
 * 시각은 UTC 밀리초로 다루고, 화면에 보여줄 때만 참여자 시간대로 바꾼다.
 * 같은 날 같은 리서치면 브라우저와 서버가 항상 같은 슬롯 id 를 만든다.
 */

const SLOT_RULES = {
  kstOffsetMs: 9 * 60 * 60 * 1000,   // 한국은 서머타임이 없어 +9시간 고정
  workStart: 9 * 60,
  workEnd: 18 * 60,
  lunchStart: 12 * 60,
  lunchEnd: 13 * 60,
  days: 5
};

function slotHash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

/* demoTaken: 시연용으로 '다른 사람이 이미 예약한' 것처럼 보이게 할 슬롯 (항상 같은 결과) */
function makeSlots(study, nowMs) {
  const R = SLOT_RULES;
  const dur = study.durationMin;
  const step = Math.max(30, Math.ceil(dur / 30) * 30);   // 45분 인터뷰 → 60분 간격
  const nowKst = new Date(nowMs + R.kstOffsetMs);          // 지금 서울 날짜
  const slots = [];
  let added = 0;

  for (let d = 1; added < R.days; d++) {
    const day = new Date(Date.UTC(nowKst.getUTCFullYear(), nowKst.getUTCMonth(), nowKst.getUTCDate() + d));
    const weekday = day.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;          // 주말 제외
    added++;
    for (let m = R.workStart; m + dur <= R.workEnd; m += step) {
      if (m < R.lunchEnd && m + dur > R.lunchStart) continue;   // 점심시간에 걸치면 제외
      const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 0, m) - R.kstOffsetMs;
      const id = `${study.id}-${start}`;
      slots.push({ id, start, end: start + dur * 60000, demoTaken: slotHash(id) % 4 === 0 });
    }
  }
  return slots;
}

if (typeof module !== "undefined") module.exports = { SLOT_RULES, makeSlots, slotHash };
