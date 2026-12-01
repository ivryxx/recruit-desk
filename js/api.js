/* api.js — 서버(API)와 주고받기
 *  - api(path, options): fetch 로 서버를 부르고 JSON 을 돌려준다.
 *  - 서버에 연결되지 않으면(파일로 열었거나 서버가 잠든 경우) '오프라인 모드'로 표시하고,
 *    화면은 data.js 의 기본 데이터로 계속 동작한다.
 *  - 참여자는 로그인 없이 브라우저마다 만든 익명 id(participantId)로 구분한다.
 */

const API_BASE = ((window.RD_CONFIG && window.RD_CONFIG.apiBase) || "").replace(/\/$/, "");
const PID_KEY = "recruitdesk-pid";
let apiState = "checking";      // checking | online | offline

/* 브라우저마다 한 번 만들어 두는 익명 참여자 id */
function participantId() {
  try {
    let id = localStorage.getItem(PID_KEY);
    if (!id) {
      id = (window.crypto && crypto.randomUUID ? crypto.randomUUID() : `p${Date.now()}${Math.random().toString(16).slice(2)}`)
        .replace(/[^A-Za-z0-9_-]/g, "");
      localStorage.setItem(PID_KEY, id);
    }
    return id;
  } catch (e) {
    return "anonymous-session";
  }
}

function setApiState(state) {
  apiState = state;
  const el = document.getElementById("apiStatus");
  if (!el) return;
  el.hidden = false;
  el.className = `api-status is-${state}`;
  el.textContent = t(state === "online" ? "apiOnline" : state === "offline" ? "apiOffline" : "apiChecking");
}

/* 서버가 HTTP 오류(4xx, 5xx)를 돌려주면 status 와 code 가 담긴 오류를 던진다.
 * 서버에 아예 닿지 않으면 status 가 없는 오류를 던진다 (오프라인). */
async function api(path, { method = "GET", body, timeout = 15000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(API_BASE + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    const isJson = (res.headers.get("content-type") || "").includes("application/json");
    if (!isJson && res.status !== 204) throw new Error("no api");     // 예: GitHub Pages 의 404 페이지
    const data = res.status === 204 ? null : await res.json();
    setApiState("online");
    if (!res.ok) {
      const err = new Error((data && data.error) || `HTTP ${res.status}`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  } catch (e) {
    if (!e.status) setApiState("offline");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/* 서버의 최신 모집 인원으로 STUDIES 를 갱신하고 'studiesupdate' 이벤트를 보낸다.
 * 기존 객체에 덮어써서, 다른 파일이 들고 있는 참조(study 변수 등)도 그대로 최신이 된다.
 * Render 무료 서버는 잠들어 있으면 깨어나는 데 30~60초가 걸려 첫 요청만 넉넉히 기다린다. */
async function syncStudies() {
  try {
    const list = await api("/api/studies", { timeout: 60000 });
    list.forEach((s) => {
      const local = STUDIES.find((x) => x.id === s.id);
      if (local) Object.assign(local, s);
      else STUDIES.push(s);
    });
    document.dispatchEvent(new CustomEvent("studiesupdate"));
    return true;
  } catch (e) {
    return false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  setApiState("checking");
  syncStudies();
});
document.addEventListener("langchange", () => setApiState(apiState));
