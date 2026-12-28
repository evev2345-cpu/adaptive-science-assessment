# Antigravity 인계 · 사이언스랩 진단 검증

## 다음 작업

feature/poe-science의 최신 HEAD를 확인하고 git status -sb로 기존 변경을 확인한다. 이번 작업의 기준은 1fac050이다. 실험 브랜치 전체를 병합하지 않았다. 원본 가상 학급, 학생 브라우저 저장소, 기존 QA 파일을 보존한다.

첫 작업으로 새 가상 사례를 이용해 독립 QA를 진행한다. 아래 기존 세트는 개발 중 결과를 본 회귀 자료이므로 일반화 평가에서 분리한다. 새 기대 판정과 허용 가능한 대안, 허용할 인용 구절을 먼저 정한다. 모델 원문과 서버 판정, 판정 근거, 교사 상세 기록과 후속 문항을 대조한다. 의심 사례를 재현해 보고하고 변경 승인 전에는 코드 수정이나 배포를 하지 않는다.

1. 같은 문항에서 ‘세 배 올려도 원래랑 같음’(voltage6, 불변 오개념 의심 기대)과 ‘전류가 두 배가 돼요’(resistance10, 저항을 절반으로 바꾼 문맥, 맞는 선택 이유 동반)를 확인한다. 둘 다 현재 근거 부족이다. 배수만으로 도달 처리하지 말고 선택·이유와 직접 설명의 기여를 분리한다.
2. 서로 다른 문항에서 같은 표현을 재사용한다. 대조쌍으로 과거 주장과 현재 주장의 순서, 고정 변수, 선택한 쌍과 제외한 쌍, 계산식의 피연산자 하나씩만 변경한다. 조건이 바뀌어도 몫이 같거나 올바른 식을 부정하는 문장을 포함한다.
3. 한 문장 안에 옛 주장, 새 주장, 별도의 현재 오개념이 공존하는 경우를 중점 점검한다. 구어체와 생략, 단위 혼합, 비교 문장에 들어간 무관한 숫자, 채점 지시와 과학 설명 혼합도 포함한다. 의미 없는 답변을 오개념으로 분류하지 않는다.
4. 교사 화면에서 문항 근거와 자신의 측정값 인용을 구분해 확인한다. 재진단은 별도 테스트 프로필의 가상 학급으로 진행한다. 기존 사용자 데이터의 자동 갱신은 하지 않는다.

## 변경 지점

- server/claims.ts, server/ollama.ts에서 선택 검증 이후 현재 주장과 원문 인용을 대조하고 비교 조건, V/R과 Q/t의 대입·단위, 판정 지시와 불확실성을 검사한다. 프롬프트와 모델 설정은 유지했다.
- server/review.ts, src/relations.ts에서 POE 전류 정의, 인접한 절에서 생략된 전류, 불변·분수 표현을 검토한다. 생략 복원은 정성적 근거까지만 인정한다.
- src/engine.ts의 rubricRevision은 6이다. src/LearningRecord.tsx는 변인 통제 문항 근거와 측정값 비교를 따로 표시한다. 기존 도달 집계 및 후속 문항 선정 정책은 유지한다. src/inquiry.ts는 교사 확인이 필요한 학생에게 개념별 안내를 추가한다.
- tests/meaning.test.ts, tests/flow.spec.ts와 선택 실행용 tests/replay.mjs를 확인한다.

## Windows PowerShell 재현

프로젝트 루트에서 실행한다. npm ci는 의존성이 없는 경우에만 사용한다. 로컬 Ollama gemma4:e4b가 실제 모델 검증에 필요하다. npm run dev로 앱을 실행할 수 있다.

```powershell
git status -sb
git log -1 --oneline
npm test
npm run build
$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run e2e
node --test --test-concurrency=1 tests/gemma.live.ts tests/student02.live.ts
```

아래 경로는 기존 PC 전용이다. 원본 QA와 별도 실험 worktree를 읽는다. 신뢰하는 로컬 실험 폴더의 protocol.mjs, safety.mjs만 사용한다. 경로가 없으면 해당 비교를 건너뛰고 누락된 자료를 명시한다.

```powershell
$qa = Join-Path $HOME '.gemini\antigravity\brain\f6e9e0d6-62b0-42a2-9cad-1f722a9c206e\scratch\stress-qa-1fac050'
$moon = Join-Path $HOME 'adaptive-science-assessment-moonshot\moonshot'
$raw = Join-Path $HOME 'adaptive-science-assessment-review-1fac050\fresh.jsonl'
node tests/replay.mjs $qa $moon replay
node tests/replay.mjs $qa $moon fresh $raw
# 선택 실행. 신규 212회 호출 후 저장한다. 기존 파일은 덮어쓰지 않는다.
$new = Join-Path $env:TEMP ("science-" + [guid]::NewGuid() + ".jsonl")
node tests/replay.mjs $qa $moon capture $new
```

## 기준 결과

최종 검증에서 단위 테스트 42건, Chrome E2E 12건, 실모델 테스트 15건이 통과했고 TypeScript와 Vite 빌드에 성공했다.

실제 Gemma 4 E4B로 212건의 응답을 다시 수집했다. 호출 시작 시점의 기존 프롬프트와 서버를 사용했다. 모델 출력에 새 검증 코드를 적용한 fresh와 기존 QA 원문을 적용한 replay는 아래와 동일했다. 기존 점수는 1fac050의 저장된 판정이다. 새 규칙을 적용한 실제 end-to-end 모델 경로는 별도 live 테스트로 확인했다. 브라우저 E2E는 Mock 및 모의 HTTP를 사용한다.

|세트|기존 일치|변경 후 일치|
|---|---:|---:|
|야르 고유 사례|87/100|100/100|
|최소 대조쌍 개별 응답|29/30|30/30|
|문샷 개별 문항|37/60|58/60|
|문샷 POE 10건의 지정 항목|20/22|22/22|
|별도 반례|9/12|12/12|

기대값이 여러 개인 사례는 하나라도 일치하면 통과다. POE는 사전 지정 항목만 채점했다. 반복 실행과 예열은 이 비교에서 제외했다. 판정 일치가 모든 근거의 과학적 타당성, 학습 효과 또는 장난·조작 문장 완전 차단을 보장하지 않는다. 규칙은 문항 은행의 표기와 한국어 표현에 의존한다. 질문 문구나 단위를 변경하면 다시 시험한다.
