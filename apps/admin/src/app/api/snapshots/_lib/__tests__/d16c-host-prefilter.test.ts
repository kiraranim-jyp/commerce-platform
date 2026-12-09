/**
 * ════════════════════════════════════════════════════════════════════════════
 * D16-C — host 선필터가 «형제를 잃지 않는다» 를 계약으로 잠근다
 * ════════════════════════════════════════════════════════════════════════════
 *
 * 🔴 이 파일이 지키는 단 하나의 불변식:
 *
 *      computeSourceUrlKey(a) === computeSourceUrlKey(b)
 *        ⟹ 선필터가 a 를 주체로 돌 때 b 가 **반드시 남는다**
 *
 * 🔴 과다 포함은 계약 위반이 **아니다** — 호출부의 키 비교가 뒤에서 걸러낸다.
 *    위반은 **과소 포함**(형제 누락) 하나다.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { sourceUrlHostFilter } from "../attempts-summary";
import { computeSourceUrlKey } from "../category-recommendation-cache";

/** 🔴 운영 조회를 그대로 모사한다 — `ilike('source_url', '%host%')` 한 칸. */
function prefilterKeeps(subjectUrl: string, rowUrl: string): boolean {
  const host = sourceUrlHostFilter(subjectUrl);
  if (!host) return true; /* 좁히지 않는다 */
  return rowUrl.toLowerCase().includes(host.toLowerCase());
}

/** 🟢 실측 전수(2026-12-10)에서 나온 **고유 host 20개** 를 그대로 쓴다. */
const REAL_HOSTS = [
  "bobochoses.co.jp", "bobochoses.com", "designerkidswear.com", "fruitsfamily.com",
  "houseofkids.com", "item.rakuten.co.jp", "kurate.co.kr", "louisemisha.com",
  "luksusbaby.kr", "main-story.com", "tinycottons.com", "www.babyshop.com",
  "www.childrensalon.com", "www.donokids.com", "www.foretforet.com",
  "www.junioredition.com", "www.smallable.com", "www.tennis-warehouse.com",
  "www.theanimalsobservatory.com", "www.wynken.co.uk",
] as const;

describe("D16-C ① host 추출 경계 사례", () => {
  it("A-1 정상 URL — 정규화 결과의 host 를 낸다", () => {
    expect(sourceUrlHostFilter("https://www.junioredition.com/en-kr/products/x?utm_source=a"))
      .toBe("www.junioredition.com");
  });

  it("A-2 대문자 host 는 정규화가 소문자로 만든다 ⟹ 소문자 host 를 낸다", () => {
    expect(sourceUrlHostFilter("https://WWW.Junioredition.COM/products/x")).toBe("www.junioredition.com");
  });

  it("A-3 기본 포트는 정규화가 지운다 ⟹ 포트 없는 host", () => {
    expect(sourceUrlHostFilter("https://www.junioredition.com:443/products/x")).toBe("www.junioredition.com");
  });

  it("A-4 🔴 비기본 포트는 **null** — 좁히지 않는다", () => {
    expect(sourceUrlHostFilter("https://www.junioredition.com:8443/products/x")).toBeNull();
  });

  it("A-5 🔴 punycode 는 **null** — 같은 사이트가 유니코드로 저장돼 있을 수 있다", () => {
    expect(sourceUrlHostFilter("https://xn--3e0b707e.com/products/x")).toBeNull();
    expect(sourceUrlHostFilter("https://shop.xn--3e0b707e.com/products/x")).toBeNull();
  });

  it("A-6 🔴 유니코드 host 도 **null** (정규화가 punycode 로 바꾼다)", () => {
    expect(sourceUrlHostFilter("https://한국.com/products/x")).toBeNull();
  });

  it("A-7 🔴 userinfo 가 있으면 host 만 남고 raw 에도 들어 있다 ⟹ 좁혀도 안전", () => {
    const u = "https://user:pw@www.junioredition.com/products/x";
    expect(sourceUrlHostFilter(u)).toBe("www.junioredition.com");
    expect(prefilterKeeps(u, u)).toBe(true);
  });

  it("A-8 🔴 빈 문자열 · 파싱 불가 · host 없는 스킴은 **null**", () => {
    expect(sourceUrlHostFilter("")).toBeNull();
    expect(sourceUrlHostFilter("not a url at all")).toBeNull();
    expect(sourceUrlHostFilter("file:///c:/tmp/x.html")).toBeNull();
    expect(sourceUrlHostFilter("about:blank")).toBeNull();
  });

  it("A-9 🔴 ilike wildcard 문자는 host 에 올 수 없다 — 오면 null", () => {
    expect(sourceUrlHostFilter("https://a_b.com/products/x")).toBeNull();
  });

  it("A-10 🟢 실측 20개 host 전부에서 null 이 아니다", () => {
    for (const h of REAL_HOSTS) {
      expect(sourceUrlHostFilter(`https://${h}/products/x`), h).toBe(h);
    }
  });
});

describe("D16-C ② 기존 정규화와의 host 동등성", () => {
  it("B-1 🔴🔴 키가 같으면 선필터가 그 형제를 반드시 남긴다 (경계 조합 전수)", () => {
    /* 🔴 「같은 키가 되는 서로 다른 표기」를 모아 둔다 — 정규화가 흡수하는 축 전부다. */
    const sameKeyFamilies: string[][] = [
      [
        "https://www.junioredition.com/products/x",
        "https://www.junioredition.com/products/x?utm_source=instagram",
        "https://www.junioredition.com/products/x?_pos=1&_psq=q&_ss=sc",
        "https://WWW.JUNIOREDITION.COM/products/x",
        "https://www.junioredition.com:443/products/x",
      ],
      [
        /* 🟢 2문자-2문자 로케일만 정규화가 벗긴다 — `/en-int/` 는 «다른 키» 다(§F). */
        "https://bobochoses.com/products/b226ac009",
        "https://bobochoses.com/en-kr/products/b226ac009",
        "https://bobochoses.com/ko-kr/products/b226ac009?variant=1",
      ],
      [
        "https://www.smallable.com/en/product/abc-430700",
        "https://www.smallable.com/en/product/abc-430700?currency=KRW",
      ],
    ];
    for (const family of sameKeyFamilies) {
      const keys = new Set(family.map(computeSourceUrlKey));
      expect(keys.size, `전제: 같은 키여야 한다 — ${family[0]}`).toBe(1);
      for (const subject of family) {
        for (const row of family) {
          expect(prefilterKeeps(subject, row), `${subject} → ${row}`).toBe(true);
        }
      }
    }
  });

  it("B-2 🟢 host 는 언제나 자기 raw URL 의 부분문자열이다(null 이 아닐 때)", () => {
    const urls = [
      ...REAL_HOSTS.map((h) => `https://${h}/products/x?q=1`),
      "https://WWW.Junioredition.COM/EN-KR/products/X",
      "https://user:pw@bobochoses.com/products/y",
      "https://www.junioredition.com:443/p",
    ];
    for (const u of urls) {
      const host = sourceUrlHostFilter(u);
      if (host === null) continue;
      expect(u.toLowerCase().includes(host), u).toBe(true);
    }
  });

  it("B-3 🔴 다른 host 는 걸러진다 — 선필터가 실제로 «좁힌다»", () => {
    expect(prefilterKeeps("https://www.junioredition.com/products/x", "https://bobochoses.com/products/x")).toBe(false);
  });
});

describe("D16-C ③ 전수 동등성 — 운영 데이터 20 host 조합", () => {
  it("C-1 🔴🔴 20 host × 20 host 전수: 키가 같을 때만 남고, 키가 다른 host 는 좁혀진다", () => {
    let keptSame = 0, keptCross = 0, crossPairs = 0;
    for (const a of REAL_HOSTS) {
      for (const b of REAL_HOSTS) {
        const ua = `https://${a}/products/same-slug`;
        const ub = `https://${b}/products/same-slug`;
        const sameKey = computeSourceUrlKey(ua) === computeSourceUrlKey(ub);
        const kept = prefilterKeeps(ua, ub);
        if (sameKey) {
          /* 🔴 형제는 반드시 남는다 */
          expect(kept, `${a} → ${b}`).toBe(true);
          keptSame++;
        } else {
          crossPairs++;
          if (kept) keptCross++;
        }
      }
    }
    expect(keptSame).toBe(REAL_HOSTS.length);
    /* 🟢 좁히는 효과가 실재한다 — 교차쌍 대부분이 제외된다.
       🔴 「전부 제외」로 단언하지 않는다: 부분문자열 포함 관계인 host 가 있으면 남고,
          그것은 과다 포함이라 무해하다. */
    expect(keptCross).toBeLessThan(crossPairs / 2);
  });
});

describe("D16-C ④ 기존 규약 불변", () => {
  const SRC = readFileSync(new URL("../attempts-summary.ts", import.meta.url), "utf8");
  const stripped = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

  it("D-1 🔴 SOURCE_SCAN_LIMIT 은 1000 이고 포화 판정은 `>=` 그대로다", () => {
    expect(stripped).toContain("const SOURCE_SCAN_LIMIT = 1000");
    expect(stripped).toContain("rows.length >= SOURCE_SCAN_LIMIT");
    expect(stripped).toContain('return { state: "UNKNOWN" }');
  });

  it("D-2 🔴 limit 과 workspace 필터가 남아 있다 — 선필터가 그것을 «대체» 하지 않는다", () => {
    expect(stripped).toContain(".limit(SOURCE_SCAN_LIMIT)");
    expect(stripped).toContain('query.eq("workspace_id", workspaceId)');
  });

  it("D-3 🔴 최종 판정은 여전히 키 비교다 — 선필터로 바꿔치지 않았다", () => {
    expect(stripped).toContain("computeSourceUrlKey(row.source_url) === key");
  });

  it("D-4 🔴 선필터는 조건부다 — null 이면 좁히지 않는다", () => {
    expect(stripped).toMatch(/const hostFilter = sourceUrlHostFilter\(sourceUrl\);/);
    expect(stripped).toMatch(/if \(hostFilter\) query = query\.ilike\(/);
  });

  it("D-5 🔴 정규화 owner 는 하나다 — host 전용 파서를 만들지 않았다", () => {
    expect(stripped).toContain("computeSourceUrlKey(sourceUrl)");
    /* 🔴 raw URL 을 정규식으로 긁어 host 를 만드는 짓을 금지한다 */
    expect(stripped).not.toMatch(/source_url from 'https\?/);
    expect(stripped).not.toMatch(/\/\^https\?:\\\/\\\//);
  });

  it("D-6 🔴 조회 실패 경로는 그대로 UNKNOWN 이다", () => {
    expect(stripped).toContain("if (siblingError)");
    expect(stripped).toContain("if (snapError)");
  });
});

describe("D16-C ⑤ D15 는 이 변경에 «포함되지 않는다»", () => {
  it("E-1 🔴 B 사례(같은 URL · 다른 상품)는 C 적용 후에도 여전히 같은 그룹이다", () => {
    /* 🔴 그것이 D15 의 일이다 — C 가 몰래 식별 기준을 바꾸지 않았음을 잠근다. */
    const dress = "https://www.junioredition.com/collections/misha-and-puff-sale/products/voyage-dress-in-bright-sky-blossom-plaid-by-misha-puff";
    const sandalRow = dress; /* 운영 실데이터: 샌들 스냅샷의 source_url 은 드레스 URL 이다 */
    expect(computeSourceUrlKey(dress)).toBe(computeSourceUrlKey(sandalRow));
    expect(prefilterKeeps(dress, sandalRow)).toBe(true);
  });

  it("E-2 🔴 **운영 경로** 는 복합 키를 보지 않는다 — D16-C 는 선필터일 뿐이다", () => {
    /* 🔴 D16-B(2026-12-10)에서 이 계약을 **갱신·강화** 했다. 원래는 「이 파일에
       `canonical_url_key` 가 없다」였는데, D16-B 가 **배선하지 않은** 복합 키 함수를
       같은 파일에 **추가** 하면서 그 단언이 범위를 넘어섰다(FAIL 로 드러났다).
       🟢 지켜야 할 불변식은 「D16-C 가 운영 판정을 바꾸지 않았다」이고, 그것은
          **운영 함수 본문** 에 대한 단언이어야 한다. 🔴 느슨하게 하지 않고 **좁혔다**. */
    const RAW = readFileSync(new URL("../attempts-summary.ts", import.meta.url), "utf8");
    /* 🔴 **주석을 벗긴다** — 안 벗기면 D16-B 의 설명 주석이 슬라이스에 들어와
       이 단언이 거짓 FAIL 을 낸다(이 저장소에서 여덟 번 걸린 함정 · 실제로 걸렸다). */
    const SRC = RAW.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    const live = SRC.slice(
      SRC.indexOf("export async function resolveSameSourceSnapshotIds("),
      SRC.indexOf("export async function countMissingSiblingKeyRows("),
    );
    expect(live.length).toBeGreaterThan(500);
    expect(live).not.toContain("canonicalProduct");
    expect(live).not.toContain("canonical_url_key");
    expect(live).not.toContain("siblingKeysMatch");
    /* 🟢 그 함수의 최종 비교는 여전히 `source_url` 정규화다 */
    expect(live).toContain("computeSourceUrlKey(row.source_url) === key");
  });
});

describe("D16-C ⑥ 정규화의 로케일 인식 범위 — 🔴 관찰이고 이 WU 의 수정 대상이 아니다", () => {
  /**
   * 🔴 실측(2026-12-10 · source_url 678행):
   *    2문자-2문자 로케일(`/en-kr/` `/ko-kr/`) **352건** → 정규화가 벗긴다
   *    🔴 로케일처럼 보이는데 **안 벗겨지는** 것 **61건** — `/fr/` 34 · `/en-int/` 27
   *    (`extractShopifyLocalePrefix` 의 정규식이 `/^\/([a-z]{2}-[a-z]{2})\//i` 다)
   *
   * 🔴 그래서 같은 상품이 **두 키로 갈린다** — 실측 1건:
   *    `bobochoses.com/.../products/b226ac114-…` 가 `/en-kr/`+무로케일 **3** 과
   *    `/en-int/` **26** 으로 나뉘어 있다.
   * 🔴 방향이 D15 와 **반대** 다 — 오차단이 아니라 **중복 등록의 구멍** 이다.
   * 🟢 실제 피해는 **0** 이다 — 두 쪽 모두 SUBMITTED **0건**(실측).
   * 🟢 D16-C 의 안전성에는 영향이 없다 — 두 쪽의 **host 가 같아서** 선필터가 둘 다 남기고,
   *    키 비교가 지금과 똑같이 가른다.
   * 🔴 정규화 owner 변경은 D15/D16-B 설계 사안이라 **이 WU 에서 고치지 않았다.**
   */
  it("F-1 🔴 현재 동작을 고정한다 — `/en-int/` 와 `/fr/` 는 벗겨지지 않는다", () => {
    expect(computeSourceUrlKey("https://bobochoses.com/en-int/products/x"))
      .not.toBe(computeSourceUrlKey("https://bobochoses.com/products/x"));
    expect(computeSourceUrlKey("https://www.smallable.com/fr/product/x"))
      .not.toBe(computeSourceUrlKey("https://www.smallable.com/en/product/x"));
    /* 🟢 2문자-2문자 는 벗겨진다 */
    expect(computeSourceUrlKey("https://bobochoses.com/en-kr/products/x"))
      .toBe(computeSourceUrlKey("https://bobochoses.com/products/x"));
  });

  it("F-2 🟢 그 분기와 무관하게 선필터는 양쪽을 모두 남긴다(host 가 같다)", () => {
    const a = "https://bobochoses.com/en-int/products/x";
    const b = "https://bobochoses.com/products/x";
    expect(prefilterKeeps(a, b)).toBe(true);
    expect(prefilterKeeps(b, a)).toBe(true);
  });
});

describe("D16-C ⑦ 음성 대조가 뚫은 자리를 메운다", () => {
  /**
   * 🔴 1차 변이에서 **M1(raw 부분문자열 검사 제거)과 M5(키 대신 raw 에서 host 추출)가
   *    통과했다.** 둘 다 내 단언의 구멍이었고, 아래 둘이 그 자리를 막는다.
   */
  it("G-1 🔴 퍼센트 인코딩된 host — 정규화가 디코딩해 raw 와 달라진다 ⟹ null (M1 자리)", () => {
    /* host 는 `www.junioredition.com` 인데 raw 에는 `%6a` 로 적혀 있다 ⟹
       `ilike '%www.junioredition.com%'` 가 **자기 자신조차** 못 찾는다. */
    const u = "https://www.%6Aunioredition.com/products/x";
    expect(new URL(u).host).toBe("www.junioredition.com");
    expect(u.toLowerCase().includes("www.junioredition.com")).toBe(false);
    expect(sourceUrlHostFilter(u)).toBeNull();
  });

  it("G-2 🔴 host 는 «정규화 결과» 에서 뽑는다 — 두 벌의 동등성 규칙을 만들지 않는다 (M5 자리)", () => {
    /* 🔴 지금은 `new URL()` 이 대소문자·기본포트를 흡수하므로 raw 에서 뽑아도 결과가 같다.
       🔴 그러나 `computeSourceUrlKey` 가 나중에 host 를 손대면 그 순간 갈라진다 —
          그래서 **소스로** 잠근다(이 트랙에서 반복해 고친 「owner 가 둘」 함정). */
    const SRC = readFileSync(new URL("../attempts-summary.ts", import.meta.url), "utf8");
    const stripped = SRC.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    expect(stripped).toContain("host = new URL(key).host");
    expect(stripped).not.toContain("new URL(sourceUrl).host");
  });
});
