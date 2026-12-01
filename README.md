# Recruit Desk

글로벌 유저 인터뷰 리크루팅·스케줄링 웹 서비스 (웹프로그래밍 1인 프로젝트)

- 배포 주소: https://ivryxx.github.io/recruit-desk/

## 주요 기능
| 기능 | 상태 |
|---|---|
| 초기 화면: 리서치 목록, 국가 필터 | 완료 (2주차) |
| 한/영 전환 (localStorage 저장) | 완료 (2주차) |
| 리서치 상세, 개인정보 동의 | 완료 (2주차) |
| 분기형 사전 설문, 필수 응답 검사 | 완료 (2주차) |
| 시간대 자동 감지 (Intl API) | 완료 (2주차) |
| 적격 판정, 응답 임시저장, 결과 화면 | 완료 (3주차) |
| GitHub Pages 배포 | 완료 (3주차) |
| 세계 시계, 카드 애니메이션, 진행 단계 표시 | 완료 (3주차) |
| 점 세계지도, 핵심 지표, 차트 (Chart.js) | 완료 (3주차) |
| 시간대 타임라인 인터뷰 예약, 예약 완료·복사 | 완료 (3주차, localStorage) |
| Node.js + Express 서버, REST API, PostgreSQL 저장 | 완료 (5주차) |
| 서버 적격 판정, 중복 예약 방지(DB UNIQUE 제약) | 완료 (5주차) |
| 리서처 대시보드, AI 노트 요약 | 5주차 |

## 구조
```
[브라우저] GitHub Pages (HTML·CSS·JS)
     │  fetch (JSON)
     ▼
[서버] Render — server.js (Node.js + Express)
     │  SQL
     ▼
[DB] Render PostgreSQL
```

## 폴더 구조
```
server.js         웹 서버 (Express): 화면 파일 제공 + API
server/           저장소 (store-postgres.js: DB / store-memory.js: 로컬 파일)
package.json      의존성, 시작 명령(npm start)
index.html        초기 화면
study.html        리서치 상세 + 사전 설문
booking.html      인터뷰 예약 (시간대 타임라인)
css/style.css     공통 스타일 (모바일 우선 반응형)
css/study.css     상세 화면 스타일
css/booking.css   예약 화면 스타일
js/config.js      서버(API) 주소 설정
js/api.js         서버 호출, 서버 연결 상태, 익명 참여자 id
js/slots.js       인터뷰 슬롯 만들기 (브라우저·서버 공통)
js/i18n.js        한/영 문구, 언어 전환
js/data.js        샘플 리서치·설문 데이터
js/main.js        목록 렌더링, 필터
js/study.js       상세 렌더링, 분기 설문, 제출 검사, 임시저장, 결과 화면
js/eligibility.js 리서치별 적격 판정 규칙
js/ui.js          국기, 진행 단계, 토스트, 체크 아이콘, 복사
js/booking.js     슬롯 생성, 시간대 변환, 타임라인, 예약
js/insights.js    세계지도, 핵심 지표, 차트
js/worldmap-data.js 세계지도 점 데이터 (Natural Earth 기반 자동 생성)
```

## API
| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | /api/health | 서버 상태 |
| GET | /api/studies | 리서치 목록과 현재 모집 인원 |
| GET | /api/studies/:id | 리서치 하나 |
| POST | /api/applications | 사전 설문 제출, 서버가 적격 판정 |
| GET | /api/studies/:id/slots | 예약 가능한 시간 (예약된 시간은 taken) |
| GET | /api/bookings/mine | 내 예약 조회 |
| POST | /api/bookings | 예약 (중복 시 409) |
| DELETE | /api/bookings/:id | 예약 취소 |
| GET | /api/admin/summary | 리서처용 현황 (x-admin-key 헤더) |

## 실행 (내 컴퓨터)
```
npm install
npm start        # http://localhost:3000
```
`DATABASE_URL`이 없으면 `data/db.json` 파일에 저장한다.
HTML 파일을 직접 열면 서버 없이 '오프라인 모드'로 동작한다 (이 기기에만 저장).

## 배포 (Render)
1. Render → New → Postgres (Region Singapore, Instance Type Free) → Internal Database URL 복사
   - 무료 PostgreSQL은 만든 날로부터 30일 뒤 만료된다.
2. Render → New → Web Service → 이 저장소 연결
   - Region Singapore(DB와 같게), Build Command `npm install`, Start Command `npm start`, Instance Type Free
   - Environment Variables: `DATABASE_URL`(Internal Database URL), `ADMIN_KEY`
3. 배포된 주소를 `js/config.js`의 `apiBase`에 넣고 push하면 GitHub Pages 화면이 서버를 쓴다.
4. `https://<서비스이름>.onrender.com/api/health`에서 `"store":"postgres"`가 보이면 DB 연결 완료.
