/**
 * 🔵 URL-RESTORE-01(CPO 승인 2026-12-23) — 저장 시 소문자로 바뀐 고도몰 상품 주소를 **열 때만** 되돌린다.
 *
 * 실측(사람 판정 523행 · 고유 URL 163개를 실제로 열어 봄):
 *   `candidate_reviews.candidate_url` 은 저장 키(`reviewKey` = canonicalize + toLowerCase)로 저장된다.
 *   그 값으로 다시 열었을 때 깨지는 것은 **고도몰 `goods_view.php?goodsNo=` 하나뿐** 이었다
 *   (beaumonde 3 URL · 5행 — `goodsno` 는 빈 「결과」 페이지 · `goodsNo` 는 상품 페이지).
 *   branduid · product_no · Shopify handle · 퍼센트 인코딩 · 해시 경로는 소문자로도 열린다.
 *
 * 🔴 저장값·저장 키·판정 기록은 **바꾸지 않는다** — 이 함수는 «여는» 문자열만 만든다.
 *    대소문자만 되돌리므로 `reviewKey(복원값) === reviewKey(저장값)` 이다(기록과의 연결 유지).
 * 🔴 다른 판매처 주소를 **추정해 고치지 않는다** — 이 한 형식에만 정확히 적용한다.
 * 🟢 import 0 인 순수 모듈 — 서버(재분석)와 화면(이전 후보 링크)이 같은 것을 쓴다.
 */
const GODOMALL_GOODS_NO = /(\/goods\/goods_view\.php\?(?:[^#]*&)?)goodsno=/;

export function restoreStoredCandidateUrl(storedUrl: string): string {
  return storedUrl.replace(GODOMALL_GOODS_NO, "$1goodsNo=");
}
