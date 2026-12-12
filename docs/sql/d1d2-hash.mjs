/**
 * D1/D2 백업 해시 — 키를 재귀 정렬해 직렬화한 뒤 sha256 을 낸다.
 * 🔴 이 방식이 «이 문서가 정의한» 방식이다. 과거 R5 보고의 해시
 *    (21f9395e… / 499b65ff…)는 직렬화 방식이 기록되지 않아 재현할 수 없으므로
 *    대조 기준으로 쓰지 않는다. 데이터 불변은 «값 자체» 로 확인한다
 *    (270,400 EUR · rate 1507.46 · price_krw 407,617,184).
 * 사용: node docs/sql/d1d2-hash.mjs d1d2-backup.json
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const canon = (v) =>
  v === null || typeof v !== "object"
    ? JSON.stringify(v)
    : Array.isArray(v)
      ? "[" + v.map(canon).join(",") + "]"
      : "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}";

const sha = (v) => createHash("sha256").update(canon(v), "utf8").digest("hex");
const backup = JSON.parse(readFileSync(process.argv[2], "utf8"));

// takenAt 은 매 실행마다 달라지므로 해시 대상에서 뺀다
const { takenAt, ...payload } = backup;
console.log("takenAt        :", takenAt);
console.log("전체 sha256     :", sha(payload));
for (const [k, v] of Object.entries(payload)) console.log(`${k.padEnd(16)}: ${sha(v)}`);
