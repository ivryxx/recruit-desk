/* config.js — 서버(API) 주소 설정
 * GitHub Pages 에서 열 때는 Render 에 배포한 서버 주소를 쓴다.
 * Render 주소로 직접 열거나 내 컴퓨터(localhost)에서 열 때는 비워 두면 같은 주소의 서버를 쓴다.
 *
 * ★ Render 에 배포한 뒤 아래 주소를 내 서버 주소로 바꿔 주세요.
 */
window.RD_CONFIG = {
  apiBase: location.hostname.endsWith("github.io") ? "https://recruit-desk.onrender.com" : ""
};
