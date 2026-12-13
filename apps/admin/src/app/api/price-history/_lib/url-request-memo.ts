/**
 * 🔵 MI-CANDIDATE-FIRST-PASS — 한 실행 안에서 같은 URL 의 상세 요청을 한 번만 보낸다.
 *
 * 🔴 키는 URL 문자열 «그대로» 다(새 정규화 규칙을 만들지 않는다 — 후보 URL 은 상류에서 이미 정해져 온다).
 * 🔴 첫 요청이 실패(reject)해도 같은 Promise 를 돌려준다 — 같은 실행 안에서 재요청하지 않는다(429 무한 재시도 금지).
 */
export interface UrlRequestMemo<T> {
  request(url: string, run: () => Promise<T>): Promise<T>;
  readonly requestCount: number;
}

export function createUrlRequestMemo<T>(): UrlRequestMemo<T> {
  const byUrl = new Map<string, Promise<T>>();
  let requestCount = 0;
  return {
    request(url, run) {
      const hit = byUrl.get(url);
      if (hit) return hit;
      requestCount += 1;
      const pending = run();
      byUrl.set(url, pending);
      return pending;
    },
    get requestCount() {
      return requestCount;
    },
  };
}
