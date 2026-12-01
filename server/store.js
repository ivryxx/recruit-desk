/* store.js — 저장소 고르기
 * 환경 변수 DATABASE_URL 이 있으면 PostgreSQL, 없으면 data/db.json 파일을 쓴다.
 *
 * SSL(암호화 연결) 설정
 *  - Render 의 Internal Database URL (호스트가 dpg-xxxx-a 처럼 점이 없음): 같은 Render 내부망이라 SSL 없이 연결
 *  - External Database URL 등 외부 주소: SSL 로 연결
 *  - 내 컴퓨터(localhost): SSL 없이 연결
 *  - 환경 변수 PGSSL=disable 또는 PGSSL=require 로 직접 정할 수도 있다.
 */
const path = require("path");
const { createMemoryStore } = require("./store-memory");
const { createPostgresStore } = require("./store-postgres");

function needsSsl(url) {
  if (process.env.PGSSL === "disable") return false;
  if (process.env.PGSSL === "require") return true;
  let host = "";
  try { host = new URL(url).hostname; } catch (e) { return true; }
  if (host === "localhost" || host === "127.0.0.1") return false;
  return host.includes(".");          // 점이 없는 호스트 = Render 내부 주소
}

function createStore(seedStudies) {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = require("pg");
    const pool = new Pool({ connectionString: url, ssl: needsSsl(url) ? { rejectUnauthorized: false } : false });
    return createPostgresStore(pool, seedStudies);
  }
  return createMemoryStore(path.join(__dirname, "..", "data", "db.json"), seedStudies);
}

module.exports = { createStore, needsSsl };
