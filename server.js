/* server.js — Recruit Desk 웹 서버 (Node.js + Express)
 *
 * 하는 일
 *  1) 화면 파일(index.html, css, js)을 그대로 제공한다.
 *  2) 화면이 fetch 로 부르는 API 를 제공한다.
 *       GET    /api/health                   서버 상태
 *       GET    /api/studies                  리서치 목록 + 현재 모집 인원
 *       GET    /api/studies/:id              리서치 하나
 *       POST   /api/applications             사전 설문 제출 → 서버가 적격 판정
 *       GET    /api/studies/:id/slots        예약 가능한 시간 (이미 예약된 시간은 taken)
 *       GET    /api/bookings/mine            내 예약 조회
 *       POST   /api/bookings                 예약 (같은 시간 중복 예약 방지)
 *       DELETE /api/bookings/:id             예약 취소
 *       GET    /api/admin/summary            리서처용 현황 (x-admin-key 헤더 필요)
 *
 * 실행: npm install → npm start → http://localhost:3000
 * 환경 변수
 *   PORT          Render 가 자동으로 넣어 줌 (없으면 3000)
 *   DATABASE_URL  PostgreSQL 주소 (없으면 data/db.json 파일에 저장)
 *   ADMIN_KEY     리서처용 API 비밀번호
 */

const express = require("express");
const cors = require("cors");
const path = require("path");

const { STUDIES, findStudy } = require("./js/data.js");
const { checkEligibility } = require("./js/eligibility.js");
const { makeSlots } = require("./js/slots.js");
const { createStore } = require("./server/store");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const store = createStore(STUDIES);

app.use(cors());                                // GitHub Pages(다른 주소)에서도 API 를 부를 수 있게
app.use(express.json({ limit: "20kb" }));       // JSON 형식의 데이터를 주고받을 수 있도록 설정

/* ---------- 화면 파일 제공 (server 폴더, package.json 등은 노출하지 않음) ---------- */
const ROOT = __dirname;
app.use("/css", express.static(path.join(ROOT, "css")));
app.use("/js", express.static(path.join(ROOT, "js")));
app.get("/", (req, res) => res.sendFile(path.join(ROOT, "index.html")));
["index.html", "study.html", "booking.html"].forEach((page) => {
  app.get(`/${page}`, (req, res) => res.sendFile(path.join(ROOT, page)));
});

/* ---------- 도우미 ---------- */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, status, code, message) => res.status(status).json({ code, error: message });
const validPid = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(v);

/* 리서치 내용(data.js) + 현재 모집 인원(DB)을 합친다 */
async function studiesWithCounts() {
  const counts = await store.studyCounts();
  return STUDIES.map((s) => {
    const c = counts[s.id] || {};
    const filled = c.filled ?? s.filled;
    const quota = c.quota ?? s.quota;
    const status = s.status === "closed" || filled >= quota ? "closed" : "open";
    return { ...s, filled, quota, status };
  });
}
async function getStudy(id) {
  return (await studiesWithCounts()).find((s) => s.id === id) || null;
}

/* ---------- API ---------- */
app.get("/api/health", (req, res) => {
  res.json({ ok: true, store: store.kind, time: new Date().toISOString() });
});

app.get("/api/studies", wrap(async (req, res) => {
  res.json(await studiesWithCounts());
}));

app.get("/api/studies/:id", wrap(async (req, res) => {
  const study = await getStudy(req.params.id);
  if (!study) return fail(res, 404, "not_found", "리서치를 찾을 수 없어요.");
  res.json(study);
}));

/* 사전 설문 제출: 적격 판정은 서버에서 한다 */
app.post("/api/applications", wrap(async (req, res) => {
  const { studyId, participantId, answers, consent, timeZone, lang } = req.body || {};
  const study = await getStudy(studyId);
  if (!study) return fail(res, 404, "not_found", "리서치를 찾을 수 없어요.");
  if (study.status !== "open") return fail(res, 409, "closed", "모집이 마감된 리서치예요.");
  if (!validPid(participantId)) return fail(res, 400, "bad_participant", "참여자 정보가 올바르지 않아요.");
  if (consent !== true) return fail(res, 400, "no_consent", "개인정보 수집·이용 동의가 필요해요.");
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) {
    return fail(res, 400, "bad_answers", "응답 형식이 올바르지 않아요.");
  }

  const { eligible, failed } = checkEligibility(studyId, answers);
  const row = await store.addApplication({
    studyId, participantId, answers, eligible,
    timeZone: typeof timeZone === "string" ? timeZone.slice(0, 64) : null,
    lang: lang === "en" ? "en" : "ko"
  });
  res.status(201).json({ id: row.id, eligible, failed });
}));

/* 예약 가능한 시간: 시연용 마감 + 실제로 예약된 시간을 taken 으로 표시 */
app.get("/api/studies/:id/slots", wrap(async (req, res) => {
  const study = await getStudy(req.params.id);
  if (!study) return fail(res, 404, "not_found", "리서치를 찾을 수 없어요.");
  const booked = await store.bookedSlotIds(study.id);
  const slots = makeSlots(study, Date.now()).map((s) => ({
    id: s.id, start: s.start, end: s.end, taken: s.demoTaken || booked.has(s.id)
  }));
  res.json(slots);
}));

app.get("/api/bookings/mine", wrap(async (req, res) => {
  const { studyId, participantId } = req.query;
  if (!validPid(participantId)) return fail(res, 400, "bad_participant", "참여자 정보가 올바르지 않아요.");
  res.json({ booking: await store.findBooking(String(studyId), participantId) });
}));

app.post("/api/bookings", wrap(async (req, res) => {
  const { studyId, slotId, participantId, tz } = req.body || {};
  const study = await getStudy(studyId);
  if (!study) return fail(res, 404, "not_found", "리서치를 찾을 수 없어요.");
  if (!validPid(participantId)) return fail(res, 400, "bad_participant", "참여자 정보가 올바르지 않아요.");
  if (!(await store.hasEligibleApplication(studyId, participantId))) {
    return fail(res, 403, "not_eligible", "사전 설문에서 참여 대상으로 확인된 뒤 예약할 수 있어요.");
  }

  const slot = makeSlots(study, Date.now()).find((s) => s.id === slotId);
  if (!slot) return fail(res, 404, "slot_not_found", "더 이상 예약할 수 없는 시간이에요.");
  if (slot.demoTaken) return fail(res, 409, "slot_taken", "이미 예약된 시간이에요.");

  const result = await store.createBooking({
    studyId, participantId, slotId, start: slot.start, end: slot.end,
    tz: typeof tz === "string" ? tz.slice(0, 64) : null
  });
  if (result.error === "slot_taken") return fail(res, 409, "slot_taken", "방금 다른 참여자가 예약한 시간이에요.");
  if (result.error === "already_booked") return fail(res, 409, "already_booked", "이미 이 리서치에 예약한 시간이 있어요.");
  if (result.error === "full") return fail(res, 409, "full", "모집 인원이 모두 찼어요.");
  res.status(201).json({ booking: result.booking });
}));

app.delete("/api/bookings/:id", wrap(async (req, res) => {
  const participantId = req.query.participantId || (req.body && req.body.participantId);
  if (!validPid(participantId)) return fail(res, 400, "bad_participant", "참여자 정보가 올바르지 않아요.");
  const ok = await store.cancelBooking(Number(req.params.id), participantId);
  if (!ok) return fail(res, 404, "not_found", "예약을 찾을 수 없어요.");
  res.status(204).end();
}));

/* 리서처용 현황 (5주차 대시보드에서 사용) */
app.get("/api/admin/summary", wrap(async (req, res) => {
  if (!ADMIN_KEY) return fail(res, 503, "admin_disabled", "ADMIN_KEY 환경 변수가 설정되지 않았어요.");
  if (req.get("x-admin-key") !== ADMIN_KEY) return fail(res, 401, "unauthorized", "관리자 키가 올바르지 않아요.");
  res.json(await store.summary());
}));

app.use("/api", (req, res) => fail(res, 404, "not_found", "없는 API 예요."));

/* 처리하지 못한 오류 */
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return fail(res, 400, "bad_json", "JSON 형식이 올바르지 않아요.");
  if (err.type === "entity.too.large") return fail(res, 413, "too_large", "보낸 데이터가 너무 커요.");
  console.error(err);
  fail(res, 500, "server_error", "서버에서 오류가 났어요. 잠시 후 다시 시도해 주세요.");
});

/* ---------- 서버 시작 ---------- */
async function start() {
  await store.init();
  if (store.kind === "memory") {
    console.log("DATABASE_URL 이 없어 data/db.json 파일에 저장합니다. (Render 무료 서버에서는 재시작하면 지워져요)");
  }
  app.listen(PORT, () => console.log(`서버가 http://localhost:${PORT} 에서 실행 중입니다.`));
}

if (require.main === module) {
  start().catch((e) => { console.error("서버를 시작하지 못했어요:", e); process.exit(1); });
}

module.exports = { app, store, findStudy };
