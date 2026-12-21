# Commerce 출구(Proxy) 장애 대응 런북 (2026-12-23)

> 대상: 네이버 · 쿠팡 · 롯데ON Open API 호출이 쓰는 고정 출구.
> 국내 쇼핑몰 검색은 이 출구를 쓰지 않는다(직접 호출) — 이 문서의 범위가 아니다.

## 0. 현재 구성

| 출구 | 외부 IP | 비고 |
|---|---|---|
| OCI (Tinyproxy) | 161.33.39.233 | **기본 선택**. 9/30 · 10/10 · 12/21 세 번 멈췄다 |
| FIXIE | 52.87.82.133 / 52.5.155.132 | 예비. **월 데이터 한도** 가 있다(10월에 초과한 적 있음) |
| 161.33.36.59 | — | 우리 설정에 없다. 프록시 포트(8888/3128) 닫힘 — 출구로 쓸 수 없다 |

- 선택값은 DB `seller_settings.egress_provider` 에 있고, 없으면 env 순서(OUTBOUND_PROXY → OCI_PROXY_URL → FIXIE_URL)를 따른다.
- 네이버 · 쿠팡은 OCI · FIXIE 양쪽 출구에서 인증/조회가 통과한다(2026-12-22 Production 실측).
- 롯데ON 은 두 출구 모두 앞단 보안 서비스(Imperva)에서 차단된다 — 출구 문제가 아니다(롯데ON 문의 중).

## 1. 장애 감지 — 지금 있는 수단

| 수단 | 방식 | 한계 |
|---|---|---|
| 설정 > 출구 > 「연결 테스트」 | TCP → CONNECT → 외부 HTTPS 세 단계를 잰다(`egress-health.ts`) | **사람이 눌러야** 한다 |
| 채널 연결 테스트 / 등록 실패 | 네트워크 오류로 실패 · 런타임 로그에 남는다 | 셀러가 실패를 먼저 겪는다 |
| 자동 감시 · 알림 | **없다** | cron 없음 · 알림 채널(메일/Slack) 설정 없음 |

### OCI 멈춤의 모양(세 번 모두 같았다)

```
TCP 8888    OPEN       ← 포트는 살아 있다
CONNECT     TIMEOUT    ← 터널이 서지 않는다 (Tinyproxy 프로세스가 응답하지 않음)
health      DOWN
```
🔴 「포트가 열려 있다」를 정상으로 읽지 않는다.

## 2. 즉시 복구 — FIXIE 로 전환 (1분)

1. 설정 > 출구에서 FIXIE 「전환」 — 측정이 NORMAL 일 때만 저장된다(실패하면 기존 값 유지).
2. 네이버 · 쿠팡 「연결 테스트」 → 둘 다 연결됨 확인.
3. 확인할 조건
   - FIXIE 월 데이터 한도 — 초과 상태면 FIXIE 도 실패한다(Fixie 대시보드).
   - 네이버 · 쿠팡 허용 IP 에 FIXIE 두 IP 가 등록돼 있다(12/22 실측으로 확인).

## 3. OCI 복구

```bash
ssh <OCI VM>
sudo systemctl restart tinyproxy
sudo systemctl status tinyproxy --no-pager
curl -x http://127.0.0.1:8888 --max-time 10 https://api.ipify.org   # → 161.33.39.233
```
복구 확인 뒤 설정 > 출구에서 OCI 로 「전환」하고 네이버 · 쿠팡 연결 테스트를 다시 한다.

## 4. 재발 방지 — 제안(🔴 아직 적용하지 않았다)

| 안 | 효과 | 필요한 것 | 위험 |
|---|---|---|---|
| A. **VM 자체 감시** — systemd timer 가 1분마다 프록시 경유 요청, 실패 시 Tinyproxy 재시작 | 멈춤을 1~2분 안에 자가 복구. 우리 앱 변경 0 | OCI VM 접속(대표님 또는 위임) | 낮음 |
| B. 서버 감시 + 알림 — Vercel Cron 이 health 를 재고 DOWN 이면 알림 | 사람이 먼저 안다 | `CRON_SECRET` env · 알림 수신처(메일/Slack) 결정 · Vercel 플랜의 cron 주기 확인 | 낮음 |
| C. 자동 전환 — DOWN 이면 FIXIE 로 자동 전환 | 무중단에 가깝다 | B 선행 · FIXIE 한도 감시 | 🔴 FIXIE 한도 소진 시 둘 다 죽는다 · 채널별 허용 IP 재확인 필요 · 검증 없이 적용 금지 |

권장 순서: **A(즉시) → B → C(검증 후)**.

### A 의 예시(VM 에 설치)

```ini
# /etc/systemd/system/tinyproxy-watchdog.service
[Service]
Type=oneshot
ExecStart=/bin/sh -c 'curl -s -o /dev/null -x http://127.0.0.1:8888 --max-time 15 https://api.ipify.org || systemctl restart tinyproxy'

# /etc/systemd/system/tinyproxy-watchdog.timer
[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
```
```bash
sudo systemctl daemon-reload && sudo systemctl enable --now tinyproxy-watchdog.timer
```
