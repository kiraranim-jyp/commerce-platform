import type { CoupangCredentials } from "./env";
import { callCoupangApi } from "./client";

/**
 * 브랜드명 문자열만 보내면 실제 쿠팡 API가 "브랜드 ID가 필요합니다. 브랜드 ID
 * 없이 브랜드명을 사용하려면 WING의 브랜드 관리 페이지에서 브랜드를 등록해
 * 주세요"로 거부한다(실등록 시도로 확인) — Wing에 미리 등록되지 않은 브랜드는
 * 텍스트만으로 통과할 수 없고, 쿠팡이 이미 보유한 브랜드 데이터베이스에서
 * brandId를 찾아 함께 보내야 한다. Brand Search API(POST .../brands/search)로
 * 상품명에서 뽑은 브랜드 문자열을 검색해서 가장 관련도 높은(첫 번째) 결과를
 * 쓴다 — 검색어가 지저분해도(예: 프로모션 문구가 섞인 원본 title 파편) 실측 확인
 * 결과 1순위가 정확했다(관련도 기반 정렬로 보임). 못 찾으면 null — 호출부가
 * brandId 없이 진행하면 실제 API가 다시 명확한 오류로 막아준다(추측해서 지어내지
 * 않는다는 원칙).
 */
const BRAND_SEARCH_PATH = "/v2/providers/seller_api/apis/api/v1/marketplace/brands/search";

export interface BrandMatch {
  brandId: string;
  brandName: string;
}

interface RawBrandSearchResponse {
  code?: string;
  data?: {
    items?: { brandId?: string; brandName?: string }[];
  };
}

export async function resolveBrand(
  credentials: CoupangCredentials,
  brandNameGuess: string,
): Promise<BrandMatch | null> {
  const trimmed = brandNameGuess.trim();
  if (!trimmed) return null;
  try {
    const response = await callCoupangApi(credentials, {
      method: "POST",
      path: BRAND_SEARCH_PATH,
      body: { brandName: trimmed },
    });
    if (!response.ok) return null;
    const parsed = response.body as RawBrandSearchResponse;
    const top = parsed.data?.items?.[0];
    if (!top?.brandId || !top.brandName) return null;
    return { brandId: top.brandId, brandName: top.brandName };
  } catch {
    return null;
  }
}

/**
 * 🔵 COUPANG-BRAND-PICK-01(CEO 2027-01-01) — 셀러가 고를 «후보» 를 만든다.
 *
 * 운영 실측: 「Sergio Tacchini」 전체 이름 검색은 0건인데 쿠팡 목록에는 한글
 * 「세르지오타키니」(KR-22190)로 있다 — 「Sergio」 한 단어로 찾으면 나온다.
 *
 *   autoMatch   전체 이름 검색의 1순위 = 등록 라우트의 resolveBrand 와 «같은» 값(동작 불변)
 *   candidates  전체 이름이 0건일 때만 단어별(3자 이상)로 다시 찾아 합친 후보(최대 10)
 *
 * 🔴 후보를 «자동으로» 고르지 않는다 — 이름이 비슷해도 다른 브랜드일 수 있다(상표 문제).
 * 🔴 연결 실패는 throw 한다 — 「후보 없음」과 「못 물어봤다」를 섞지 않는다.
 */
export async function searchBrandCandidates(
  credentials: CoupangCredentials,
  brandName: string,
): Promise<{ autoMatch: BrandMatch | null; candidates: BrandMatch[] }> {
  const trimmed = brandName.trim();
  if (!trimmed) return { autoMatch: null, candidates: [] };
  const search = async (q: string): Promise<BrandMatch[]> => {
    const response = await callCoupangApi(credentials, {
      method: "POST",
      path: BRAND_SEARCH_PATH,
      body: { brandName: q },
    });
    if (!response.ok) throw new Error(`쿠팡 브랜드 검색 실패(HTTP ${response.status})`);
    const items = (response.body as RawBrandSearchResponse).data?.items ?? [];
    return items
      .filter((i): i is { brandId: string; brandName: string } => !!i.brandId && !!i.brandName)
      .map((i) => ({ brandId: i.brandId, brandName: i.brandName }));
  };

  const full = await search(trimmed);
  if (full.length > 0) return { autoMatch: full[0], candidates: full.slice(0, 10) };

  const tokens = [...new Set(trimmed.split(/\s+/).filter((t) => t.length >= 3))];
  const merged = new Map<string, BrandMatch>();
  for (const token of tokens) {
    if (token.toLowerCase() === trimmed.toLowerCase()) continue;
    for (const item of await search(token)) {
      if (!merged.has(item.brandId)) merged.set(item.brandId, item);
    }
  }
  return { autoMatch: null, candidates: [...merged.values()].slice(0, 10) };
}
