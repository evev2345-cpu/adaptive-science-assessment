# 사이언스랩 UX/UI 실전 QA 및 개선 보고서 (`feature/antigravity-ux-ui`)

- **작업 브랜치**: `feature/antigravity-ux-ui` (worktree: `C:\Users\evev2\adaptive-science-assessment-ux`)
- **기준 커밋**: `c0e9a6b` (`feature/antigravity-diagnostics`)
- **보존 확인**: 기존 진단 알고리즘(`server/*`, `src/engine.ts`, `src/relations.ts`, `src/calculation.ts`, `src/observations.ts`, `src/mock.ts`, `src/inquiry.ts`), `feature/poe-science`(`bc4e100`), `feature/antigravity-diagnostics`(`c0e9a6b`), 기존 브라우저 데이터 무변경

---

## 1. 실제 확인한 화면 목록 (Playwright 실렌더링 및 스크린샷 수집)

스크린샷은 `ux-screenshots/before/`(수정 전 20장)와 `ux-screenshots/after/`(수정 후 20장)에 정리했습니다.

- **학생 화면 (10개 상태)**:
  - 최초 접속·예측 (`01_student_entry_predict.png`), 예측 제출 후 대기 (`03_student_waiting_after_predict.png`), 관찰 회로 실험실 (`04_student_observe_circuit.png`), 관찰 그래프 (`05_student_observe_graph.png`), 설명 단계 (`06_student_explain.png`), 서버 오류 복구 (`07_student_error_recovery.png`), AI 분석 중 로딩 (`08_student_loading_busy.png`), 후속 진단 질문 (`09_student_followup.png`), 보충 연습 (`10_student_homework_practice.png`), 독립 재확인 (`11_student_homework_retest.png`), 과제 완료 (`12_student_homework_complete.png`), 개인 피드백 (`13_student_personal_feedback.png`)
- **교사 화면 (9개 상태 포함)**:
  - 데이터 없는 초기 학급 (`02_teacher_empty_state.png`), 독립 재확인 반영 + 개별 학생 원문/개념 변화 추적 (`14_teacher_dashboard_retest_and_record.png`), 2학년 1반 9명 제출·오개념 지속·추가 확인·학급 지도 제안 (`15_teacher_class1_full_dashboard.png`)
- **반응형 뷰포트 스냅샷**: `vp_teacher_1920x1080.png`, `vp_teacher_768x1024.png`, `vp_teacher_360x640.png`, `vp_student_390x844.png`, `vp_student_360x640.png`

---

## 2. 학생·교사 페르소나별 사용성 문제 및 심각도

| ID | 우선순위 | 대상 페르소나 | 발견된 사용성 문제 및 재현 방법 | 개선 조치 |
| --- | :---: | --- | --- | --- |
| UX-1 | **P1** | 대기·이탈 학생 | AI 분석 중(`busy`) 제출 버튼은 비활성화되나 상단 `수업 활동`/`보충 과제`/`교사 대시보드` 탭과 `학급`/`학생` 선택창이 활성 상태로 남아 분석 중 화면 이탈·상태 유실 위험 (`08_student_loading_busy.png`, `navDisabledWhileBusy: false`) | `src/main.tsx`에 전역 `pending` 상태 도입해 분석 중 상단 메뉴·선택창 비활성화 및 `beforeunload` 이탈 경고 추가; `src/Worksheet.tsx`에 `aria-busy` 및 `<p role="status" className="busy-note">` 안내 추가 |
| UX-2 | **P1** | 과학교사 (의사결정) | `학급 개념 변화 현황` 6개 카드에 미정의 CSS 변수(`--soft`, `--ink`)가 사용되어 모든 카드가 단조로운 흰 배경으로 보이며 `오개념 지속`/`오개념 재발`이 즉시 구분되지 않음. 또한 `교사 확인`(`verification === "교사 확인"`) 필요 학생을 한눈에 모아보는 영역이 없어 12명을 일일이 펼쳐야 함 | `src/Teacher.tsx`·`src/style.css`에 의미별 색상 톤(`tone-alert`, `tone-warn`, `tone-ok`, `is-empty`) 적용, **`AI 판단 교사 검토 필요`** 바로가기 영역 추가, `응답 및 진단 이력` 상단에 1클릭 필터(`전체`/`도움 필요`/`교사 확인`/`미제출`) 추가 |
| UX-3 | **P1** | 접근성·저시력·키보드 사용자 | Playwright 실측에서 명도 대비 4.5:1 미만 요소가 학생 화면 3건·교사 화면 17건 발견(`.primary:disabled` 1.87:1, `small`/`footer` 3.72:1, `th` 4.48:1), `활동별 진단 설정`의 `<select>` 2건에 레이블 누락, 커스텀 `:focus-visible` 스타일 부재 | `src/style.css` 대비 전면 보강(수정 후 저대비 **0건**), `src/Teacher.tsx` `<select>` 2건에 `aria-label` 추가(미레이블 **0건**), `outline: 3px solid #1d4ed8` `:focus-visible` 적용 |
| UX-4 | **P1** | 모바일·태블릿 학생 | 회로 실험실 자물쇠 버튼(`.mini`, `24×24px`), `처음 값으로`(`28px`), 상단 선택창(`30px`), 바로가기 링크(`29–33px`) 등 터치 영역이 좁아 모바일에서 오조작 위험 (`smallTargetCount: 5`) | `.mini` `36×36px`(모바일 `40×40px`), `.tabs button`·`.quiet`·`.user select`·`.links a` 최소 높이 `36px` 확보(수정 후 학생 관찰 화면 소형 타깃 **0건**) |
| UX-5 | **P2** | 처음 사용·자신감 낮은 중학생 | 예측·설명 제출 전 수정 불가 여부가 안내되지 않아 실수 우려; 교사 `개념 변화 추적` 카드 내부 개념 간 시각적 구분선 부족; 360px 모바일에서 `학급 개념 변화 현황` 6개 카드가 1열로 길게 쌓임 | `src/Worksheet.tsx`에 제출 전 안내 문구(`제출하면 수정할 수 없어요. 짧아도 괜찮으니 내 생각대로 적어 보세요.`) 추가, `.reflection > div + div` 구분선 추가, 모바일 `<= 540px`에서 `.trajectories` 2열 그리드 적용 |

---

## 3. 수정 전후 스크린샷 비교

- **AI 분석 중 로딩 및 이탈 방지**:
  - 수정 전: [`ux-screenshots/before/08_student_loading_busy.png`](ux-screenshots/before/08_student_loading_busy.png)
  - 수정 후: [`ux-screenshots/after/08_student_loading_busy.png`](ux-screenshots/after/08_student_loading_busy.png) (상단 메뉴·선택창 잠금 + 파란 안내 배너 + 읽기 쉬운 비활성 버튼 대비)
- **교사 대시보드 (개념 변화 현황·필터·개별 추적)**:
  - 수정 전: [`ux-screenshots/before/14_teacher_dashboard_retest_and_record.png`](ux-screenshots/before/14_teacher_dashboard_retest_and_record.png)
  - 수정 후: [`ux-screenshots/after/14_teacher_dashboard_retest_and_record.png`](ux-screenshots/after/14_teacher_dashboard_retest_and_record.png) (의미별 톤 구분 + 1클릭 학생 필터 + 개념 변화 추적 구분선)
- **소형 모바일 (360×640) 교사 대시보드**:
  - 수정 전: [`ux-screenshots/before/vp_teacher_360x640.png`](ux-screenshots/before/vp_teacher_360x640.png)
  - 수정 후: [`ux-screenshots/after/vp_teacher_360x640.png`](ux-screenshots/after/vp_teacher_360x640.png) (6개 범주 2열 컴팩트 배치 + 색상·텍스트 병행 강조)

---

## 4. 수정한 파일과 변경 이유

- `src/main.tsx`: AI 요청 진행 중(`pending > 0`) 상단 탭·학급/학생 선택 비활성화 및 `beforeunload` 이탈 방지, `<nav aria-label="주요 메뉴">` 추가.
- `src/Worksheet.tsx`: 제출 버튼 `aria-busy`, 로딩 안내 배너(`.busy-note`), 예측·설명 제출 전 수정 불가 및 격려 안내(`.submit-hint`) 추가.
- `src/Teacher.tsx`: `학급 개념 변화 현황` 의미별 톤 클래스 및 `AI 판단 교사 검토 필요` 바로가기 추가, `활동별 진단 설정` `<select>` `aria-label` 추가, `응답 및 진단 이력` 1클릭 필터(`전체`/`도움 필요`/`교사 확인`/`미제출`) 추가.
- `src/style.css`: `--ink`/`--soft` 정의, WCAG AA 명도 대비 보강, `:focus-visible` 포커스 링, 모바일/태블릿 터치 영역 확대, `.trajectories` 시맨틱 톤 및 2열 모바일 레이아웃, `.filter-bar`·`.busy-note`·`.submit-hint`·`.reflection` 구분선 추가.

---

## 5. 반응형(6개 뷰포트) 및 로딩·오류·예외 검증 결과

- **6개 뷰포트 (`1920×1080`, `1366×768`, `1024×768`, `768×1024`, `390×844`, `360×640`)**: 교사·학생 전 12개 조합에서 **가로 스크롤(`overflowX`) 0건**, 텍스트 잘림·모달 이탈 없음.
- **로딩·오류·예외 실측**:
  - 공백만 입력 시 제출 차단(`whitespaceBlocksSubmit: true`), 500자 초과 입력 제한(`maxLengthEnforced: true`).
  - 새로고침 및 브라우저 뒤로가기 후 재접속 시 제출 상태 유지(`reloadPreservesStep: true`, `reopenPreservesStep: true`).
  - HTTP 503 오류 및 Ollama 네트워크 중단 시 `role="alert"` 명확 표시 + 작성 중인 원문 보존(`error503PreservesInput: true`).
  - 1.4초 지연 응답 중 연속 클릭 시 중복 요청 차단(`duplicateClickCalls: 1`), 버튼·상단 탭·학생 선택 모두 잠금(`busyButtonDisabled: true`, `navDisabledWhileBusy: true`, `studentSelectDisabledWhileBusy: true`).

---

## 6. 접근성 검증 결과 (수정 전 → 수정 후)

| 항목 | 수정 전 | 수정 후 |
| --- | ---: | ---: |
| 학생 예측 화면 저대비(< 4.5:1) 요소 수 | 3건 (최저 1.87:1) | **0건** |
| 교사 대시보드 저대비(< 4.5:1) 요소 수 | 17건 (최저 3.72:1) | **0건** |
| 미레이블 입력/선택 요소 (`unlabeledInputs`) | 2건 | **0건** |
| 학생 관찰 화면 소형 터치 타깃(< 36px) | 5건 (최소 24×24px) | **0건** |
| 키보드 포커스 표시 (`:focus-visible`) | 브라우저 기본 `auto` | **명시적 `3px solid #1d4ed8`** |
| 색상 단독 의존 여부 | 상태 카드 배경 동일 | **텍스트 레이블 + 의미 색상 병행** |

---

## 7. 전체 테스트 결과

| 테스트 | 결과 | 비고 |
| --- | --- | --- |
| 단위 테스트 (`npm test`) | **47 / 47 통과** (`UNIT_EXIT=0`) | 기존 진단 엔진·개념 변화 전이 무변경 검증 |
| TypeScript 검사 (`npx tsc --noEmit`) | **통과** (`TSC_EXIT=0`) | 오류 0건 |
| 프로덕션 빌드 (`npm run build`) | **통과** (`BUILD_EXIT=0`) | 정상 번들링 |
| Playwright E2E (`npm run e2e`) | **12 / 12 통과** (`E2E_EXIT=0`, 13.8s) | 학생·교사 2탭·모바일·오류 복구 전부 통과 |
| Playwright UX/UI 전수 감사 (`ux_audit.mjs after`) | **전 항목 통과** | 20장 After 스크린샷, 6뷰포트 오버플로 0, 저대비 0 |

---

## 8. 미해결 문제 및 향후 개선 권고사항

1. **브라우저 기본 `confirm()` 대화상자**: 교사의 단계 전환 및 수업 종료 시 브라우저 기본 `confirm()`을 사용 중입니다. 기능적으로는 안전하나 모바일·태블릿에서 일관된 커스텀 모달로 교체하면 시각적 완성도가 더 높아집니다.
2. **학생 화면 단계 전환 자동 안내(토스트/하이라이트)**: 교사가 다음 단계를 열었을 때 학생 화면이 `storage` 이벤트로 자동 전환되지만, 짧은 알림 배너("선생님이 관찰 단계를 열었어요!")를 띄워 주면 대기 중이던 중학생이 변화를 더 직관적으로 인지할 수 있습니다.
3. **관찰 단계 자물쇠 버튼 텍스트 병기**: 터치 영역을 `36~40px`로 확대했으나, 아이콘 옆에 `"고정됨"` 짧은 텍스트 배지를 함께 표시하면 자물쇠 기능을 처음 보는 학생의 발견성이 더 높아집니다.
