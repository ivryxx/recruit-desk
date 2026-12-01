/* store-postgres.js — PostgreSQL 저장소 (Render PostgreSQL 사용)
 * 테이블 3개
 *   studies       리서치별 모집 인원 (내용은 js/data.js 가 원본)
 *   applications  사전 설문 응답과 적격 판정 결과
 *   bookings      인터뷰 예약. slot_id 에 UNIQUE 제약을 걸어 같은 시간을 두 사람이 잡을 수 없게 한다.
 */

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS studies (
    id      TEXT PRIMARY KEY,
    quota   INTEGER NOT NULL,
    filled  INTEGER NOT NULL DEFAULT 0,
    status  TEXT NOT NULL DEFAULT 'open'
  );
  CREATE TABLE IF NOT EXISTS applications (
    id              SERIAL PRIMARY KEY,
    study_id        TEXT NOT NULL,
    participant_id  TEXT NOT NULL,
    answers         JSONB NOT NULL,
    eligible        BOOLEAN NOT NULL,
    time_zone       TEXT,
    lang            TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id              SERIAL PRIMARY KEY,
    study_id        TEXT NOT NULL,
    participant_id  TEXT NOT NULL,
    slot_id         TEXT NOT NULL UNIQUE,
    start_at        BIGINT NOT NULL,
    end_at          BIGINT NOT NULL,
    tz              TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (study_id, participant_id)
  );
`;

const toBooking = (r) => r && ({
  id: r.id, studyId: r.study_id, participantId: r.participant_id, slotId: r.slot_id,
  start: Number(r.start_at), end: Number(r.end_at), tz: r.tz, createdAt: r.created_at
});

function createPostgresStore(pool, seedStudies) {
  return {
    kind: "postgres",

    async init() {
      for (const stmt of SCHEMA.split(";").map((x) => x.trim()).filter(Boolean)) await pool.query(stmt);
      for (const s of seedStudies) {
        await pool.query(
          "INSERT INTO studies (id, quota, filled, status) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING",
          [s.id, s.quota, s.filled, s.status]
        );
      }
    },

    async studyCounts() {
      const { rows } = await pool.query("SELECT id, quota, filled, status FROM studies");
      return Object.fromEntries(rows.map((r) => [r.id, { quota: r.quota, filled: r.filled, status: r.status }]));
    },

    async addApplication(a) {
      const { rows } = await pool.query(
        `INSERT INTO applications (study_id, participant_id, answers, eligible, time_zone, lang)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, created_at`,
        [a.studyId, a.participantId, JSON.stringify(a.answers), a.eligible, a.timeZone, a.lang]
      );
      return { id: rows[0].id, ...a, createdAt: rows[0].created_at };
    },

    async hasEligibleApplication(studyId, participantId) {
      const { rowCount } = await pool.query(
        "SELECT 1 FROM applications WHERE study_id = $1 AND participant_id = $2 AND eligible = TRUE LIMIT 1",
        [studyId, participantId]
      );
      return rowCount > 0;
    },

    async bookedSlotIds(studyId) {
      const { rows } = await pool.query("SELECT slot_id FROM bookings WHERE study_id = $1", [studyId]);
      return new Set(rows.map((r) => r.slot_id));
    },

    async findBooking(studyId, participantId) {
      const { rows } = await pool.query(
        "SELECT * FROM bookings WHERE study_id = $1 AND participant_id = $2", [studyId, participantId]
      );
      return toBooking(rows[0]) || null;
    },

    /* 예약: ① 예약 행을 넣는다 (같은 슬롯·같은 사람이면 UNIQUE 제약 위반으로 실패)
     *       ② 모집 인원이 남아 있을 때만 filled 를 1 늘린다
     *       ③ ②가 실패하면(정원 마감) ①에서 넣은 행을 지운다
     * 동시에 두 명이 같은 슬롯을 눌러도 DB 의 UNIQUE 제약이 한 명만 통과시킨다. */
    async createBooking(b) {
      let row;
      try {
        const { rows } = await pool.query(
          `INSERT INTO bookings (study_id, participant_id, slot_id, start_at, end_at, tz)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [b.studyId, b.participantId, b.slotId, b.start, b.end, b.tz]
        );
        row = rows[0];
      } catch (e) {
        if (e.code === "23505") {   // UNIQUE 위반
          const mine = await this.findBooking(b.studyId, b.participantId);
          return { error: mine ? "already_booked" : "slot_taken" };
        }
        throw e;
      }
      const upd = await pool.query(
        "UPDATE studies SET filled = filled + 1 WHERE id = $1 AND filled < quota RETURNING filled", [b.studyId]
      );
      if (upd.rowCount === 0) {
        await pool.query("DELETE FROM bookings WHERE id = $1", [row.id]);
        return { error: "full" };
      }
      return { booking: toBooking(row) };
    },

    async cancelBooking(id, participantId) {
      const { rows } = await pool.query(
        "DELETE FROM bookings WHERE id = $1 AND participant_id = $2 RETURNING study_id", [id, participantId]
      );
      if (!rows.length) return false;
      await pool.query("UPDATE studies SET filled = filled - 1 WHERE id = $1 AND filled > 0", [rows[0].study_id]);
      return true;
    },

    async summary() {
      const { rows } = await pool.query(`
        SELECT s.id AS study_id, s.quota, s.filled,
          (SELECT COUNT(*) FROM applications a WHERE a.study_id = s.id)::int AS applications,
          (SELECT COUNT(*) FROM applications a WHERE a.study_id = s.id AND a.eligible)::int AS eligible,
          (SELECT COUNT(*) FROM bookings b WHERE b.study_id = s.id)::int AS bookings
        FROM studies s ORDER BY s.id`);
      return rows.map((r) => ({
        studyId: r.study_id, quota: r.quota, filled: r.filled,
        applications: r.applications, eligible: r.eligible, bookings: r.bookings
      }));
    }
  };
}

module.exports = { createPostgresStore };
