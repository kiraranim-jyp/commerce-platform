import { describe, expect, it } from "vitest";
import { decodeHtmlEntities } from "../html-entities";

/**
 * 🔵 MI-RW-01(2026-12-16) — 공통 HTML 엔티티 디코더의 Latin-1 이름 엔티티.
 * 실측 원인: stockmann.ee 제목 `Trikoos&auml;rk` 가 디코딩되지 않아 `trikoos · auml · rk` 토큰이 됐다.
 */
describe("decodeHtmlEntities — Latin-1 이름 엔티티", () => {
  it("E-1 실측 제목이 원래 글자로 돌아온다", () => {
    expect(decodeHtmlEntities("BOBO CHOSES Trikoos&auml;rk Hug Monster | Stockmann")).toBe("BOBO CHOSES Trikoosärk Hug Monster | Stockmann");
  });
  it("E-2 대소문자를 구분한다(Ä ≠ ä) · 독일어/불어 악센트", () => {
    expect(decodeHtmlEntities("&Auml;&auml;&Ouml;&ouml;&Uuml;&uuml;&szlig;&eacute;&Eacute;&ccedil;")).toBe("ÄäÖöÜüßéÉç");
  });
  it("E-3 기존 6개 동작은 그대로다 — &nbsp; 는 일반 공백 · &AMP; 대소문자 무시", () => {
    expect(decodeHtmlEntities("a&nbsp;b")).toBe("a b");
    expect(decodeHtmlEntities("Misha &amp; Puff · &AMP; · &lt;&gt;&quot;&apos;")).toBe("Misha & Puff · & · <>\"'");
  });
  it("E-4 숫자 엔티티와 문장부호", () => {
    expect(decodeHtmlEntities("&#228;&#xE4; &ndash; &rsquo;s &euro;40 &trade;")).toBe("ää – ’s €40 ™");
  });
  it("E-5 🔴 모르는 이름·불완전 표기는 추측 복원하지 않는다", () => {
    expect(decodeHtmlEntities("&notanentity; &auml &Eacutex;")).toBe("&notanentity; &auml &Eacutex;");
  });
  it("E-6 🔴 상속 속성 이름(constructor 등)을 엔티티로 읽지 않는다", () => {
    expect(decodeHtmlEntities("&constructor; &toString; &__proto__;")).toBe("&constructor; &toString; &__proto__;");
  });
});
