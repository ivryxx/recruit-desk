/* store-memory.js — 데이터베이스 없이 쓰는 저장소 (내 컴퓨터에서 개발·시험할 때)
 * 메모리에 두고 data/db.json 파일에 저장해, 서버를 껐다 켜도 남아 있게 한다.
 * Render 무료 서버는 재시작하면 파일이 지워지므로, 배포할 때는 DATABASE_URL(PostgreSQL)을 쓴다.
 * Node.js 는 한 번에 코드 한 줄기만 실행하므로, 아래 함수 하나하나가 중간에 끊기지 않고 끝난다.
 */
const fs = require("fs");
const path = require("path");

function createMemoryStore(file, seedStudies) {
  let state = { studies: {}, applications: [], bookings: [], nextId: 1 };
  let saveTimer = null;

  function load() {
    try { state = { ...state, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch (e) { /* 파일이 없으면 새로 시작 */ }
  }
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(state, null, 2));
    }, 200);
  }
  const nextId = () => state.nextId++;

  return {
    kind: "memory",

    async init() {
      load();
      seedStudies.forEach((s) => {
        if (!state.studies[s.id]) state.studies[s.id] = { quota: s.quota, filled: s.filled, status: s.status };
      });
      save();
    },

    async studyCounts() {
      return state.studies;   // { id: { quota, filled, status } }
    },

    async addApplication(a) {
      const row = { id: nextId(), ...a, createdAt: new Date().toISOString() };
      state.applications.push(row);
      save();
      return row;
    },

    async hasEligibleApplication(studyId, participantId) {
      return state.applications.some((a) => a.studyId === studyId && a.participantId === participantId && a.eligible);
    },

    async bookedSlotIds(studyId) {
      return new Set(state.bookings.filter((b) => b.studyId === studyId).map((b) => b.slotId));
    },

    async findBooking(studyId, participantId) {
      return state.bookings.find((b) => b.studyId === studyId && b.participantId === participantId) || null;
    },

    async createBooking(b) {
      if (state.bookings.some((x) => x.slotId === b.slotId)) return { error: "slot_taken" };
      if (state.bookings.some((x) => x.studyId === b.studyId && x.participantId === b.participantId)) return { error: "already_booked" };
      const st = state.studies[b.studyId];
      if (!st || st.filled >= st.quota) return { error: "full" };
      st.filled += 1;
      const row = { id: nextId(), ...b, createdAt: new Date().toISOString() };
      state.bookings.push(row);
      save();
      return { booking: row };
    },

    async cancelBooking(id, participantId) {
      const i = state.bookings.findIndex((b) => b.id === id && b.participantId === participantId);
      if (i < 0) return false;
      const [b] = state.bookings.splice(i, 1);
      const st = state.studies[b.studyId];
      if (st && st.filled > 0) st.filled -= 1;
      save();
      return true;
    },

    async summary() {
      return Object.entries(state.studies).map(([studyId, st]) => {
        const apps = state.applications.filter((a) => a.studyId === studyId);
        return {
          studyId, quota: st.quota, filled: st.filled,
          applications: apps.length,
          eligible: apps.filter((a) => a.eligible).length,
          bookings: state.bookings.filter((b) => b.studyId === studyId).length
        };
      });
    }
  };
}

module.exports = { createMemoryStore };
