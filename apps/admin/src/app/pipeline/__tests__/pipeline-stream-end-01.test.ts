import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPipelineSSEStream, STREAM_ENDED_WITHOUT_RESULT_MESSAGE } from "../sse";

/**
 * 🔵 PIPELINE-STREAM-END-01(CEO 2027-01-02) — 새 상품 분석이 «말없이» 첫 화면으로 돌아갔다.
 * 운영 실측: 서버 /api/pipeline 은 200 · 결과 약 2.8MB · 화면은 스냅샷을 한 번도 저장하지 않았다.
 */
const streamOf = (...parts: string[]) =>
  new Response(
    new ReadableStream({
      start(c) {
        for (const p of parts) c.enqueue(new TextEncoder().encode(p));
        c.close();
      },
    }),
  );

const collect = async (res: Response) => {
  const out: string[] = [];
  for await (const e of readPipelineSSEStream(res)) out.push(e.type);
  return out;
};

describe("① 스트림 읽기", () => {
  it("정상 — 진행·완료 이벤트를 전부 읽는다", async () => {
    expect(
      await collect(streamOf('data: {"type":"progress"}\n\n', 'data: {"type":"complete"}\n\n')),
    ).toEqual(["progress", "complete"]);
  });

  it("마지막 이벤트 뒤에 빈 줄 없이 끝나도 버리지 않는다", async () => {
    expect(await collect(streamOf('data: {"type":"progress"}\n\n', 'data: {"type":"complete"}'))).toEqual([
      "progress",
      "complete",
    ]);
  });

  it("한 이벤트가 여러 조각으로 나뉘어 와도 읽는다", async () => {
    expect(await collect(streamOf('data: {"ty', 'pe":"compl', 'ete"}\n\n'))).toEqual(["complete"]);
  });

  it("중간에 끊긴 완료 이벤트는 «완료» 로 읽지 않는다", async () => {
    expect(await collect(streamOf('data: {"type":"progress"}\n\n', 'data: {"type":"complete","items":[{"i'))).toEqual([
      "progress",
    ]);
  });
});

describe("② 화면 — 결과도 오류도 없이 끝나면 오류로 말한다", () => {
  const src = readFileSync(join(__dirname, "../page.tsx"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("complete/error 를 받았는지 기록하고, 못 받았으면 다시 시도 가능한 오류를 세운다", () => {
    expect(src).toContain('if (event.type === "complete" || event.type === "error") finished = true;');
    expect(src).toMatch(/if \(!finished\) \{\s*setError\(STREAM_ENDED_WITHOUT_RESULT_MESSAGE\);/);
    const i = src.indexOf("if (!finished)");
    expect(src.slice(i, i + 400)).toContain("retryable: true");
  });

  it("문구", () => {
    expect(STREAM_ENDED_WITHOUT_RESULT_MESSAGE).toBe("분석 결과를 끝까지 받지 못했습니다.");
  });
});
