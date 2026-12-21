# Codex 인계 · 사이언스랩 개념 변화 추적 및 진단 고도화 (`feature/antigravity-diagnostics`)

## 1. 기준 커밋과 최종 작업 범위

- **원본 저장소**: `C:\Users\evev2\adaptive-science-assessment` (`feature/poe-science`, 기준 커밋 `bc4e100`, 무변경 보존)
- **작업 worktree**: `C:\Users\evev2\adaptive-science-assessment-antigravity`
- **작업 브랜치**: `feature/antigravity-diagnostics` (이전 인계 커밋 `3f1e3ce` 위에 기능별 커밋 추가, 원격 푸시·병합 없음)

---

## 2. Codex 교차 검토 3대 문제 재현 및 해결 여부

| # | Codex 지적 사항 | 재현 결과 | 해결 내용 |
| --- | --- | --- | --- |
| 1 | `tests/diagnostics.test.ts:212` 실패 (`tracks[1].transfer` 누락) | **재현됨** (`DIAG_EXIT=1`). 기존 `retestOk !== after` 조건과 테스트의 `st.target` 누락으로 실패했으며, 이전 실행 시 파이프라인 마지막 명령의 exit code에 가려짐 | `conceptTrajectory()`에서 `독립 재확인`을 수업 중 교정(`after`)과 분리해 `transfer`로만 기록(중복 계산 제거), `st.target = "resistance"` 정합성 확보. 테스트 약화 없이 `47/47` 통과 (`UNIT_EXIT=0` 직접 확인) |
| 2 | `오개념 의심 → 근거 있음 → 오개념 의심` 재발 시 `교정 확인` 오판 | **재현됨**. 첫 오류와 마지막 정상만 비교해 이후 재발을 무시했고, 부분 로그에서 `slice(0, ids.length)`가 후속을 누락함 | `s.log.filter(e => e.id === id)` 전체를 시간순으로 순회하며 이후 `개념 오류 의심` 발생 시 이전 `correctionStep`/`transferStep`을 무효화하고 **`오개념 재발`**로 판정(`learningState`와 일치) |
| 3 | 교정 근거와 독립 재확인 중복 계산 및 연습 단계 혼재 | **재현됨**. 단일 `retest` 응답이 `after`와 `transfer`에 혼재될 수 있었음 | `예측`/`설명`/`후속`/`연습`/`독립 재확인` 5단계를 명시 구분. `연습`(힌트 있음)은 도달·교정·전이에서 완전 제외하고, 단일 응답을 교정과 독립 적용으로 중복 집계하지 않음 |

---

## 3. 변경 파일과 설계 근거

| 파일 | 변경 내용 | 설계 근거 |
| --- | --- | --- |
| `src/inquiry.ts` | 6상태 개념 변화 엔진(`conceptTrajectory`, `conceptualChanges`: `초기 이해 확인`, `개념 수정`, `독립 적용 확인`, `오개념 지속`, `오개념 재발`, `판단 보류`) 및 상호배타 학급 집계(`studentClassBucket`, `classConceptualSummary`) 구현 | 현재 이해 상태(`learningState`)와 과거 변화 이력을 분리하되 모순을 제거하고, 모든 판정을 실제 원문·문항·단계·개념 ID에 연결 |
| `src/LearningRecord.tsx` | `conceptualChanges(room, s)` 연동 (`이전 생각` / `수업 근거` / `독립·추가 적용` / `요약` 분리 표시) | 교사가 학생별 실제 원문 기반 개념 변화 궤적을 확인 |
| `src/Teacher.tsx`, `src/style.css` | `학급 개념 변화 현황` 섹션 추가(제출자 기준 6개 상호배타 범주, 학생별 바로가기 링크, `.trajectories` 반응형 그리드) | 교사가 학급 변화와 개입 대상을 한눈에 파악하고 즉시 학생 상세로 이동. 기존 `.metrics` 선택자와 충돌 방지. 학급 피드백 자동 배포 없음 유지 |
| `src/relations.ts` | `normalizeKorean()` 한국어 불규칙 활용 정규화(`흘러→흐르`, `줄어→줄어`, `커져→커`, `높히→높` 등) 추가 | 특정 문장 정규식 누적 대신 어간 정규화로 `U03-04` 및 다양한 한국어 구어체 활용 일반화 |
| `server/ollama.ts` | `check()`에서 `rule.mark !== "근거 있음" \|\| !context.explanation.trim()`인 `선택 검증` 경로는 Ollama `/api/tags`·`/api/chat` 호출을 생략하고 즉시 반환 | 모델 결과를 사용하지 않는 선택형/빈 설명 응답의 0.6~1.0s 지연 및 불필요한 네트워크 오류 표면 제거 |
| `tests/local.spec.ts` | 2탭 오류 복구 테스트의 503 장애 주입을 실제 서술형 입력이 있는 `재확인` 단계(`messages.length === 1`)로 정렬 | 불필요한 Ollama 호출 제거 후에도 오류 복구·이력 전송(`["수업","후속","연습"]`) 검증 목적 100% 유지 |
| `tests/diagnostics.test.ts` | 7대 필수 상태 전이(`오개념→교정→재발`, `오개념→교정→독립 적용`, `정답→오답→재교정`, `정답→근거부족→근거확보`, `힌트연습성공→재확인실패`, `판독불가→정상`, `종료→미확인유지`) 및 학급 상호배타 집계 단위 테스트 추가 | 상태 전이 및 집계 분모 정합성의 회귀 방지 |

---

## 4. 실제 실행한 테스트와 결과

| 테스트 | 명령 | 결과 | 비고 |
| --- | --- | --- | --- |
| 단위 테스트 전체 | `npm test` | **47 / 47 통과** (`UNIT_EXIT=0`, 385ms) | 7대 상태 전이·학급 집계 포함 |
| TypeScript & 프로덕션 빌드 | `npx tsc --noEmit && npm run build` | **통과** (`TSC_EXIT=0`, `BUILD_EXIT=0`) | 오류 0건 |
| Playwright E2E | `$env:CHROMIUM_PATH=...; npm run e2e` | **12 / 12 통과** (`E2E_EXIT=0`, 11.8s) | `local.spec.ts` 서술형 503 복구 포함 |
| 실모델 라이브 테스트 | `node --test --test-concurrency=1 tests/gemma.live.ts tests/student02.live.ts` | **15 / 15 통과** (`LIVE_EXIT=0`) | 실제 `gemma4:e4b` |
| 212건 회귀 재생 | `node tests/replay.mjs $qa $moon replay` | **야르 100/100, 대조쌍 30/30, 문샷 59/60, POE 22/22, 반례 12/12** | 악화 0건 (`resistance10` 의도적 보류) |
| 이전 신규 QA 100건 (실모델) | `run_unseen_100.mjs v2_generalized` | **99 / 100 통과** (`falseY=0`, `missY=1`) | `bc4e100` 77/100 → `3f1e3ce` 98/100 → **99/100** (`U03-04` 해결, 악화 0건) |
| 신규 독립 미지 사례 20건 (실모델) | `unseen_20_v2.mjs` (사전 기대 고정) | **17 / 20 통과** (`F18`·`F19` `calledOllama: false` 0ms 확인) | 아래 미해결 3건 상세 기록 |

---

## 5. 신규 독립 사례(20건) 미통과 및 기술적 한계

1. **`F01`** (`"전압을 높이면 전류가 더 세게 흐르고, 저항을 줄이면 더 많이 흘렀어요."`): `direction()`이 `"세게흐르"`를 양의 방향으로 인식하지 못해 POE `resistance` 주어 생략 매칭 실패(`근거 부족`).
2. **`F13`** (`"저항을 5옴으로 똑같게 맞춰야 저항의 영향을 비교하죠"`): `dataConflict()`가 `저항을`과 `똑같게` 사이에 수치(`5옴으로`)가 끼어든 경우를 놓쳐 모델의 오판(`근거 있음`)이 통과.
3. **`F17`** (`"6초 동안 24C이니까 3초면 12C이고 1초당 4C이라서 4A예요"`): `claims.ts`의 `proportionalSteps` 정규식 `.{0,4}`가 greedy 매칭을 일으켜 `24C`의 `2`를 중간 문자로 흡수, `substitution()`이 조건 오류로 오판(`근거 부족`).
4. **`U03-07`** (`"방해가 반으로 줄어서 2배로 잘 통해요"`): `"저항"` 대신 은유적 표현 `"방해"`만 사용한 경우 7.5B 모델(`gemma4:e4b`)이 `개념 오류 의심`으로 오판하여 `교사 확인`으로 보류됨.

---

## 6. 다음 개발자에게 권장하는 작업

1. **`F01`, `F13`, `F17`의 3건 구조 보완**: `claims.ts`의 `proportionalSteps`를 `\D{0,4}`(non-digit)로 수정하고, `dataConflict()`에서 변수명과 `똑같/동일/고정` 사이 수치+단위 삽입을 허용하며, `direction()`에 `"세게"`를 추가하세요.
2. **교사 대시보드 모바일 시각 점검**: `학급 개념 변화 현황` `.trajectories` 카드 6개가 360px 모바일에서 세로로 길어질 수 있으므로, 필요 시 0명인 범주를 접거나 컴팩트 배지로 요약하는 방안을 검토하세요.
3. **실제 학생 데이터 도입 전 보안·권한 분리**: 현재는 브라우저 `localStorage` 기반 시연용이므로, 운영 전환 전 서버 DB·인증·권한 통제 및 RAG 출처 검색 연결이 필요합니다.

---

## 7. 병합 가능 여부에 대한 자체 평가

- **평가**: **조건부 병합 가능 (권장: `F13`·`F17` 소규모 2줄 보완 후 `feature/poe-science`에 병합)**
- **근거**: Codex가 지적한 3대 문제(`diagnostics.test.ts` 실패, 오개념 재발 오판, 교정·재확인 중복)가 모두 해결되었고, 단위 테스트(47/47)·빌드·Playwright E2E(12/12)·실모델 라이브(15/15)·212건 회귀(악화 0건)·이전 신규 100건(99/100, `falseY=0`)이 모두 통과했습니다. 다만 방금 수행한 완전 신규 20건에서 `F13`(수치 삽입 `data` 모순 통과)과 `F17`(greedy regex로 인한 비례 추론 오탐)이 발견되었으므로, 이 2건을 가볍게 보완한 뒤 병합하면 신뢰도가 한층 높아집니다.
