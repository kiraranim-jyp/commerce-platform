import type { PipelineSSEEvent } from "../api/pipeline/response.types";

/** 🔵 PIPELINE-STREAM-END-01 — 분석 결과를 끝까지 받지 못했을 때 셀러에게 하는 말. */
export const STREAM_ENDED_WITHOUT_RESULT_MESSAGE = "분석 결과를 끝까지 받지 못했습니다.";
export const STREAM_ENDED_WITHOUT_RESULT_RESOLUTION =
  "연결이 중간에 끊겼을 수 있습니다. 네트워크 상태를 확인하고 다시 시도해 주세요.";

/**
 * /api/pipeline은 text/event-stream으로 응답한다. EventSource는 POST 바디를 못 보내서
 * 못 쓰고, 대신 fetch()의 body를 직접 스트림으로 읽어서 "data: <JSON>\n\n" 단위로
 * 잘라 파싱한다.
 */
export async function* readPipelineSSEStream(response: Response): AsyncGenerator<PipelineSSEEvent> {
  if (!response.body) {
    throw new Error("응답 스트림을 읽을 수 없습니다.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const parse = (chunk: string): PipelineSSEEvent | null => {
    const dataLine = chunk.split("\n").find((line) => line.startsWith("data: "));
    if (!dataLine) return null;
    try {
      return JSON.parse(dataLine.slice("data: ".length)) as PipelineSSEEvent;
    } catch {
      // 청크가 잘려서 왔거나 형식이 깨졌으면 건너뛴다 — 호출부가 「결과를 못 받았다」로 알린다.
      return null;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const event = parse(chunk);
      if (event) yield event;
    }
  }

  /* 🔵 PIPELINE-STREAM-END-01 — 마지막 이벤트 뒤에 빈 줄 없이 스트림이 끝나도 버리지 않는다. */
  buffer += decoder.decode();
  if (buffer.trim()) {
    const event = parse(buffer);
    if (event) yield event;
  }
}
