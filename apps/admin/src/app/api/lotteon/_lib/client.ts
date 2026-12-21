import { fetch as lotteOnFetch, type ProxyAgent } from "undici";
import { createOutboundProxyDispatcherAsync, describeErrorCauseChain } from "@/lib/outbound-proxy";
import { assertLotteOnEndpointAllowed } from "./forbidden-endpoints";
import { assertExternalCallAllowed } from "@commerce/shared";

/**
 * LOTTEON COMMERCE SPRINT 2 Phase 1 — 롯데ON Open API HTTP 클라이언트.
 *
 * 쿠팡(HMAC 서명) · 네이버(bcrypt + OAuth)와 달리 롯데ON은 **정적 Bearer 키
 * 하나**다(조사 §5-1). 서명 계산이 없으므로 signing 모듈이 필요 없다.
 *
 * 대신 두 가지가 다르다:
 *  1) **IP allowlist가 필수다.** 키에 등록된 출발지 IP에서만 통한다. 그래서
 *     쿠팡/네이버와 똑같이 공통 아웃바운드 프록시(@/lib/outbound-proxy —
 *     OCI Tinyproxy → Fixie)를 거친다. Vercel 함수의 동적 IP로 나가면 무조건
 *     403이다.
 *  2) **HTTP 200이 성공을 뜻하지 않는다.** 응답 봉투의 `returnCode`가
 *     "0000"이어야 정상이다(조사 §5-1: "정상처리, 체크에서 에러값은
 *     리턴코드로 출력"). 이 파일이 그 파싱의 유일한 지점이다 — 호출부가
 *     각자 res.ok만 보고 성공으로 처리하는 일이 생기면 안 된다.
 *
 * 🔴 금지 엔드포인트 guard — 모든 요청은 assertLotteOnEndpointAllowed()를
 * 먼저 통과한다. `210 연동완료통보`를 비롯한 판매관리 쓰기 경로는 네트워크
 * 호출 전에 예외로 끊긴다(./forbidden-endpoints.ts 참고). 이 guard를 우회하는
 * 별도 fetch를 만들지 마라 — 그 순간 209 조회에 210이 따라붙는 사고가 가능해진다.
 */
const LOTTEON_API_BASE = "https://openapi.lotteon.com";

/**
 * 카테고리/속성/브랜드만 **다른 호스트**다(조사 §5-1). 2026-09-14 무자격 probe
 * 실측: Authorization 없음 → HTTP 401, 잘못된 Bearer → HTTP 401. 즉 공개
 * 엔드포인트가 아니라 같은 인증키를 요구한다(조사 §11-2 미확인 항목 해소).
 */
const LOTTEON_ONPICK_BASE = "https://onpick-api.lotteon.com";

const LOTTEON_REQUEST_TIMEOUT_MS = 20_000;

/** 네이버/쿠팡 client.ts와 동일 — setGlobalDispatcher를 쓰지 않고 이 파일 전용
 * dispatcher만 만든다(다른 채널 요청 풀과 완전히 분리).
 *
 * ── 🔴 EGRESS ③ (2026-10-10) — 모듈 상수에서 «요청 시점» 해석으로 ────────────
 * 네이버/쿠팡과 같은 변경이다. 모듈 로드 시 한 번 만들면 셀러의 전환이 이미
 * 로드된 모듈에 영원히 반영되지 않는다. ProxyAgent 는 URL 당 재사용되므로
 * 「이 파일 전용 풀」이라는 위 원칙은 그대로다.
 *
 * 🔴 롯데ON 은 이 경로에서 CONNECT 가 유독 느렸다(아래 측정 주석). provider 를
 *    고를 수 있다는 것이 가장 실질적으로 쓰이는 채널이기도 하다. */
async function lotteOnProxyDispatcher(): Promise<ProxyAgent | undefined> {
  /**
   * 🔵 V8 PART 1 — **Preview 에서 실제 커머스 API 를 부르지 않는다**(CPO 결정 ①).
   * 🟢 이 파일의 모든 외부 호출이 이 dispatcher 를 지나므로 **여기 한 줄** 이면 끝난다 —
   *    각 호출부에 guard 를 복제하지 않는다(CPO: 중복 guard 금지).
   * 🔴 `undefined` 를 돌려주지 않고 **던진다** — undefined 는 이 저장소에서
   *    「프록시 없음 = 직접 연결」을 뜻하고, 그러면 차단이 아니라 **우회** 가 된다.
   */
  assertExternalCallAllowed("COMMERCE_API");
  return createOutboundProxyDispatcherAsync();
}

/** 조사 §5-1 — 문서가 명시한 필수 헤더. */
function buildHeaders(apiKey: string, hasBody: boolean): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
    "Accept-Language": "ko",
    "X-Timezone": "GMT+09:00",
    ...(hasBody ? { "Content-Type": "application/json" } : {}),
  };
}

export const LOTTEON_RETURN_CODE_OK = "0000";

export interface LotteOnApiResponse {
  ok: true;
  httpStatus: number;
  /** 응답 봉투의 returnCode. 봉투가 아닌 응답(HTML 에러 페이지 등)이면 null. */
  returnCode: string | null;
  /** returnCode === "0000" 일 때만 true. **호출부는 이 값을 봐야 한다.** */
  returnOk: boolean;
  message: string | null;
  dataCount: number | null;
  data: unknown;
  /** 파싱 원문(JSON이 아니면 null). 자격증명은 요청 헤더에만 있으므로 응답
   * 원문에는 키가 절대 포함되지 않는다. */
  raw: unknown;
  /**
   * 🔵 출시 안정화(CPO 2026-12-23) — **403 일 때만** 채운다: 그 403 을 누가 냈는가.
   *  - LOTTEON_API     JSON 봉투로 응답했다(롯데ON 본체 — 문서상 IP 미등록)
   *  - EDGE_SECURITY   JSON 이 아니고 Imperva(x-iinfo/x-cdn) 헤더가 있다 — 앞단 보안 서비스 차단
   *  - UNKNOWN         둘 다 아니다 — 원인을 단정하지 않는다
   * Production 실측(2026-12-22): OCI·FIXIE 출구 모두 EDGE_SECURITY(text/html 차단 페이지).
   */
  blockSource?: LotteOn403Source;
}

export type LotteOn403Source = "LOTTEON_API" | "EDGE_SECURITY" | "UNKNOWN";

export function classifyLotteOn403Source(input: { json: boolean; hasEdgeHeader: boolean }): LotteOn403Source {
  if (input.json) return "LOTTEON_API";
  if (input.hasEdgeHeader) return "EDGE_SECURITY";
  return "UNKNOWN";
}

export interface LotteOnApiError {
  ok: false;
  step: "NETWORK_ERROR" | "FORBIDDEN_ENDPOINT";
  message: string;
  causeChain?: string[];
}

interface LotteOnEnvelope {
  returnCode?: unknown;
  message?: unknown;
  subMessages?: unknown;
  dataCount?: unknown;
  data?: unknown;
}

/** 조사 §5-1 응답 봉투 `{returnCode, message, subMessages, dataCount, data}`. 봉투
 * 모양이 아니면(문서와 실동작이 다르면) 지어내지 않고 returnCode=null로 남긴다 —
 * 호출부가 "성공을 확인하지 못했다"로 처리하게 하기 위해서다. */
function parseEnvelope(parsed: unknown): Pick<LotteOnApiResponse, "returnCode" | "message" | "dataCount" | "data"> {
  if (parsed == null || typeof parsed !== "object") {
    return { returnCode: null, message: null, dataCount: null, data: null };
  }
  const envelope = parsed as LotteOnEnvelope;
  const returnCode = typeof envelope.returnCode === "string" ? envelope.returnCode : null;
  const baseMessage = typeof envelope.message === "string" ? envelope.message : null;
  // subMessages는 필드별 사유가 들어오는 자리다 — 있으면 합쳐서 보여준다
  // (Naver extractNaverErrorReason의 invalidInputs 처리와 같은 이유).
  const subMessages = Array.isArray(envelope.subMessages)
    ? envelope.subMessages
        .map((item) => (typeof item === "string" ? item : JSON.stringify(item)))
        .filter((item) => item && item !== "{}")
    : [];
  const message = [baseMessage, ...subMessages].filter(Boolean).join(" / ") || null;
  return {
    returnCode,
    message,
    dataCount: typeof envelope.dataCount === "number" ? envelope.dataCount : null,
    data: "data" in envelope ? envelope.data : null,
  };
}

/**
 * 🔴 WEEK-CLOSE 진단(2026-12-21) — 롯데ON 이 리다이렉트를 끝없이 돌려줄 때 «첫 응답» 의
 * 모양만 기록한다(`redirect count exceeded`).
 * 🟢 GET 일 때만 같은 주소로 **리다이렉트를 따라가지 않는** 요청을 한 번 더 보낸다 —
 *    쓰기 요청(POST)은 다시 보내지 않는다.
 * 🔴 쿠키는 «이름» 만 남기고 값은 남기지 않는다. Location 은 호스트·경로만(쿼리 제외).
 * 🟢 반환값·판정은 바뀌지 않는다 — 원래 실패 결과를 그대로 돌려준다.
 */
async function logLotteOnRedirectDiagnostics(target: string, apiKey: string): Promise<void> {
  try {
    const res = await lotteOnFetch(target, {
      method: "GET",
      headers: buildHeaders(apiKey, false),
      redirect: "manual",
      signal: AbortSignal.timeout(LOTTEON_REQUEST_TIMEOUT_MS),
      dispatcher: await lotteOnProxyDispatcher(),
    });
    const location = res.headers.get("location");
    let locationShape: string | null = null;
    if (location) {
      try {
        const u = new URL(location, target);
        locationShape = `${u.host}${u.pathname}${u.search ? "?…" : ""}`;
      } catch {
        locationShape = "(unparseable)";
      }
    }
    const cookieNames = res.headers
      .getSetCookie()
      .map((c) => c.split("=")[0]?.trim())
      .filter(Boolean);
    await res.body?.cancel().catch(() => undefined);
    console.warn(
      "[LOTTEON-REDIRECT-DIAG] " +
        JSON.stringify({
          path: new URL(target).pathname,
          status: res.status,
          location: locationShape,
          sameTarget: locationShape !== null && locationShape.startsWith(`${new URL(target).host}${new URL(target).pathname}`),
          setCookieNames: cookieNames,
          xCdn: res.headers.get("x-cdn"),
          server: res.headers.get("server"),
        }),
    );
  } catch (error) {
    console.warn("[LOTTEON-REDIRECT-DIAG] " + JSON.stringify({ failed: describeErrorCauseChain(error).slice(0, 3) }));
  }
}

/**
 * 🔵 LOTTEON-COOKIE(CEO 승인 2026-12-22) — 리다이렉트를 «쿠키를 유지하며» 따라간다.
 *
 * 롯데ON 앞단(Imperva)이 클라우드 IP 요청에 `302 → 같은 주소 + Set-Cookie` 를 돌려준다
 * (Production 진단 로그 실측). 기본 fetch 는 쿠키를 보관하지 않아 같은 302 를 끝없이
 * 받다가 `redirect count exceeded` 로 실패했다.
 * 🟢 브라우저가 기본으로 하는 동작만 한다 — 응답이 준 쿠키를 다음 요청에 싣는다.
 *    캡차·스크립트 검사는 풀지 않는다(그런 응답이면 그대로 실패한다).
 * 🟢 리다이렉트 의미는 fetch 기본과 같다 — 최대 20회 · 301/302/303 에서 POST 는 GET 으로
 *    바뀌고 본문을 버린다 · 307/308 은 메서드·본문 유지.
 * 🔴 쿠키는 «이 요청 하나» 안에서만 산다(모듈 전역 저장 0) · 같은 호스트에만 보낸다.
 */
const LOTTEON_MAX_REDIRECTS = 20;

async function fetchFollowingRedirectsWithCookies(
  target: string,
  init: {
    method: "GET" | "POST";
    headers: Record<string, string>;
    body: string | undefined;
    signal: AbortSignal;
    dispatcher: ProxyAgent | undefined;
  },
) {
  const jar = new Map<string, string>();
  let current = target;
  let method: "GET" | "POST" = init.method;
  let body = init.body;
  for (let hop = 0; ; hop++) {
    const currentHost = new URL(current).host;
    const headers: Record<string, string> = { ...init.headers };
    if (body === undefined) delete headers["Content-Type"];
    if (jar.size > 0 && currentHost === new URL(target).host) {
      headers.Cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    }
    const res = await lotteOnFetch(current, {
      method,
      headers,
      body,
      redirect: "manual",
      signal: init.signal,
      dispatcher: init.dispatcher,
    });
    for (const sc of res.headers.getSetCookie()) {
      const pair = sc.split(";")[0] ?? "";
      const eq = pair.indexOf("=");
      if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
    const location = res.headers.get("location");
    if (res.status < 300 || res.status >= 400 || !location) return res;
    await res.body?.cancel().catch(() => undefined);
    if (hop + 1 >= LOTTEON_MAX_REDIRECTS) {
      throw new TypeError("fetch failed", { cause: new Error("redirect count exceeded") });
    }
    if ((res.status === 301 || res.status === 302 || res.status === 303) && method === "POST") {
      method = "GET";
      body = undefined;
    }
    current = new URL(location, current).toString();
  }
}

async function request(
  apiKey: string,
  base: string,
  { method, path, query, body }: { method: "GET" | "POST"; path: string; query?: Record<string, string>; body?: unknown },
): Promise<LotteOnApiResponse | LotteOnApiError> {
  // 🔴 네트워크 호출 **전에** 막는다. throw를 여기서 잡아 결과 객체로 바꾸지
  // 않는 이유: 금지 엔드포인트 호출은 "실패한 API 호출"이 아니라 **버그**다.
  // 다만 라우트가 500으로 죽지 않도록 호출부가 구분할 수 있는 step은 남긴다.
  assertLotteOnEndpointAllowed(path);

  const url = new URL(`${base}${path}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
  }

  try {
    const res = await fetchFollowingRedirectsWithCookies(url.toString(), {
      method,
      headers: buildHeaders(apiKey, body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(LOTTEON_REQUEST_TIMEOUT_MS),
      dispatcher: await lotteOnProxyDispatcher(),
    });

    const text = await res.text().catch(() => "");
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    /**
     * 🔴 WEEK-CLOSE 진단(2026-12-22) — 403 이 롯데ON 본체가 낸 것인지 앞단(Imperva)이 낸 것인지
     * 가르기 위해 «모양» 만 남긴다: 상태 · content-type · JSON 여부 · 본문 앞 160자(공백 압축).
     * 🟢 반환값은 바뀌지 않는다. 🔴 요청 헤더·인증키는 남기지 않는다.
     */
    const hasEdgeHeader = res.headers.has("x-iinfo") || res.headers.has("x-cdn");
    if (res.status === 403) {
      console.warn(
        "[LOTTEON-403-SHAPE] " +
          JSON.stringify({
            path: url.pathname,
            contentType: res.headers.get("content-type"),
            json: parsed !== null,
            hasIncapHeader: hasEdgeHeader,
            bodyHead: text.replace(/\s+/g, " ").slice(0, 160),
          }),
      );
    }

    const envelope = parseEnvelope(parsed);
    return {
      ok: true,
      httpStatus: res.status,
      ...envelope,
      returnOk: envelope.returnCode === LOTTEON_RETURN_CODE_OK,
      raw: parsed,
      ...(res.status === 403 ? { blockSource: classifyLotteOn403Source({ json: parsed !== null, hasEdgeHeader }) } : {}),
    };
  } catch (error) {
    const causeChain = describeErrorCauseChain(error);
    if (method === "GET" && causeChain.some((c) => c.includes("redirect count exceeded"))) {
      await logLotteOnRedirectDiagnostics(url.toString(), apiKey);
    }
    return {
      ok: false,
      step: "NETWORK_ERROR",
      message: error instanceof Error ? error.message : "롯데ON API 서버에 연결할 수 없습니다.",
      causeChain,
    };
  }
}

/** `https://openapi.lotteon.com` 대상 호출. */
export function callLotteOnApi(
  apiKey: string,
  options: { method: "GET" | "POST"; path: string; query?: Record<string, string>; body?: unknown },
): Promise<LotteOnApiResponse | LotteOnApiError> {
  return request(apiKey, LOTTEON_API_BASE, options);
}

/** 카테고리/속성/브랜드 전용 호스트(`onpick-api.lotteon.com`). 같은 Bearer 키를
 * 쓰고 같은 guard를 통과한다 — 호스트가 다르다고 guard를 건너뛰지 않는다. */
export function callLotteOnPickApi(
  apiKey: string,
  options: { method: "GET" | "POST"; path: string; query?: Record<string, string>; body?: unknown },
): Promise<LotteOnApiResponse | LotteOnApiError> {
  return request(apiKey, LOTTEON_ONPICK_BASE, options);
}

/** 실제 아웃바운드 IP(= 롯데ON IP allowlist에 등록해야 할 값). 네이버
 * getFixieOutboundIp와 같은 목적/같은 dispatcher 원칙. */
export async function getLotteOnOutboundIp(): Promise<string | null> {
  const dispatcher = await lotteOnProxyDispatcher();
  if (!dispatcher) return null;
  try {
    const res = await lotteOnFetch("https://api.ipify.org?format=json", {
      dispatcher,
      signal: AbortSignal.timeout(LOTTEON_REQUEST_TIMEOUT_MS),
    });
    const body = (await res.json()) as { ip?: string };
    return body.ip ?? null;
  } catch {
    return null;
  }
}

/**
 * 조사 §5-2 기준 **읽기 전용(부작용 없음)** 경로 상수. 문자열을 호출부마다
 * 다시 적으면 오타 하나로 다른 API를 부를 수 있어서 여기 한 곳에만 둔다.
 * 이 목록에 쓰기 API를 추가하지 마라 — 쓰기는 상품등록(87) 하나뿐이고 그건
 * LOTTEON_WRITE_PATHS에 따로 있다.
 */
export const LOTTEON_READ_PATHS = {
  /** 207 — 파라미터 0개, 부작용 0. 연결 테스트 전용. */
  identity: "/v1/openapi/common/v1/identity",
  /** 209 — 주문(출고/회수지시) 조회. 별도 주문 상세 API가 없다(조사 §5-2). */
  ordersSearch: "/v1/openapi/delivery/v1/SellerDeliveryOrdersSearch",
  /** 93 / 94 — 상품 목록 / 상세 조회. */
  productList: "/v1/openapi/product/v1/product/list",
  productDetail: "/v1/openapi/product/v1/product/detail",
  /** 50 / 51 / 69 — 취소 · 반품 · 교환 **조회**. 승인/거부는 금지 목록에 있다. */
  cancellationSearch: "/v1/openapi/claim/v1/cancellationOpenApi/getCancellationRequestAndComplateList",
  returnSearch: "/v1/openapi/claim/v1/returningOpenApi/returnRequestSearch",
  exchangeSearch: "/v1/openapi/claim/v1/exchangeOpenApi/exchangeSearch",
  /** 205 / 206 — 표준 · 전시 카테고리(onpick-api 호스트). */
  onpickCheetah: "/cheetah/econCheetah.ecn",
  /**
   * REWORK-11 ④(CEO 지시, 2026-09-15) — **배송 설정 조회.** 셋 다 읽기이고
   * 금지 목록(주문/배송/클레임 쓰기)에 저촉되지 않는다.
   *
   *   150 getDvpListSr       출고지(dvpTypCd=02) · 반품지(01) 목록
   *   166 getDvCstListSr     배송비 정책 목록
   *    89 getDetailCodeList  공통코드 상세(택배사 · 배송가능지역 등)
   *
   * 🔴 같은 파일의 registDvpSr / updateDvpSr / deleteDvpSr(151/152/153)과
   * registDvCstSr / updateDvCstSr / deleteDvCstSr(168/169/170)은 **여기 없다.**
   * 이 목록은 조회 전용이고, 셀러의 판매자센터 설정을 우리가 바꾸지 않는다.
   */
  deliveryPlaceList: "/v1/openapi/contract/v1/dvp/getDvpListSr",
  deliveryCostPolicyList: "/v1/openapi/contract/v1/dvl/getDvCstListSr",
  detailCodeList: "/v1/openapi/bocommon/v1/code/getDetailCodeList",
  /**
   * ══ LOTTEON-PD-ARTL-02(CPO 승인, 2026-09-28) — 88 `getGroupCodeList` ══
   *
   * 🔴 89 와 짝이다. 89 는 「이 그룹의 코드들」을 주고, 88 은 「그룹이 무엇무엇
   * 있는가」를 준다. 우리는 89 만 갖고 있었고, 그래서 그룹 «이름» 을 알아야
   * 했다 — 모르면 지어냈다.
   *
   * 실제로 지어냈다. `probeCodeGroup("PD_ARTL_CD")` 의 그 이름에는 근거가 없고,
   * 돌아온 `rowCount 0` 을 우리는 「고시 항목코드 어휘가 없다」로 읽었다.
   * 그러나 그것은 「그 이름의 그룹이 없다」와 «구분되지 않는다».
   *
   * 88 은 요청 파라미터가 없다 — 추측할 것이 없다. 전체 목록을 받아서 본다.
   * 🔴 조회 전용이고, 조사가 끝나면 존치 여부는 CPO 가 정한다.
   */
  groupCodeList: "/v1/openapi/bocommon/v1/code/getGroupCodeList",
} as const;

/** 이번 스프린트에서 허용된 **유일한** 쓰기(조사 §6-3 — 상품 축은 등록 후
 * 판매중지로 되돌릴 수 있어 기존 쿠팡/스마트스토어와 동일한 검증이 성립한다). */
export const LOTTEON_WRITE_PATHS = {
  /** 87 — 상품 등록 요청. */
  productRegistration: "/v1/openapi/product/v1/product/registration/request",
} as const;
