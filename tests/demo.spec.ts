import { test, expect } from "@playwright/test";
import { DEMO_ACTIVE_ROOM, DEMO_CLOSED_ROOM } from "../src/demoRooms.ts";

test("공모전 13단계 시연 흐름 · 실시간 POE 개념 수정, 교사 브리핑, 상세 이동, AI 발문 추천, 종료 학급, 안전한 초기화", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();

  // 1. 심사위원 첫 진입 동선: 기본 빈 학급(2학년 2반) 교사 화면에서 1클릭으로 시연 학급 -> 학생 01 실시간 체험 진입
  await page.getByRole("button", { name: "교사 대시보드" }).click();
  await page.getByRole("button", { name: DEMO_ACTIVE_ROOM }).click();
  await expect(page.getByText("가상 시연 데이터")).toBeVisible();
  await page.getByRole("button", { name: "학생 01 실시간 체험" }).click();
  await expect(page.getByLabel("학급", { exact: true })).toHaveValue("2");
  await expect(page.getByLabel("학생", { exact: true })).toHaveValue("0");

  // 2. 학생 01 예측 작성
  await click("두 배가 된다");
  await page
    .getByLabel("예측 이유")
    .fill("저항이 같으면 전압이 2배일 때 전류도 2배가 될 것 같아요");
  await click("예측 제출");

  // 3. 회로 실험 및 측정값 기록 (3 V 6 Ω, 6 V 6 Ω)
  await click("저항 고정");
  await click("측정값 기록");
  for (let i = 0; i < 3; i++)
    await page.getByRole("slider", { name: "전압" }).press("ArrowRight");
  await click("측정값 기록");
  await click("관찰 기록 제출");

  // 4. 일부 오개념이 포함된 설명 제출
  await page
    .getByLabel("설명", { exact: true })
    .fill(
      "전압이 커지면 전류가 커진다. 3V에서 0.5A, 6V에서 1A였다. 저항이 커지면 전류도 커진다.",
    );
  await click("설명 제출");

  // 5. 개념별 진단 결과 및 맞춤형 후속 문항 확인
  await expect(page.getByText(/저항이 2배가 되면/)).toBeVisible();

  // 6. 맞춤형 후속 문항 응답 (정답 + 바른 이유)
  await click("절반");
  await click("저항이 커질수록 전류가 작아진다");
  await click("응답 제출");

  // 7. 개념 수정 확인 (활동 완료 및 개인 피드백 표시)
  await expect(page.getByText("오늘의 활동을 마쳤어요.")).toBeVisible();

  // 8. 교사 대시보드 실시간 집계 변화 확인
  await page.getByRole("button", { name: "교사 대시보드" }).click();
  await expect(page.getByText("가상 시연 데이터")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "시연 학급 초기화" }),
  ).toBeVisible();
  await page.locator(".student-list summary", { hasText: "학생 01" }).click();
  await expect(page.getByLabel("선택 학생 상세 진단")).toContainText("개념 수정");

  // 9. 학급 분석 탭에서 공통 오개념 브리핑 확인 (학생 01 수정 후에도 3명 유지)
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  const briefing = page.getByRole("region", { name: "다음 수업 브리핑" });
  await expect(briefing).toContainText(
    "저항과 전류가 같은 방향으로 변한다는 응답 · 3명 / 제출 11명",
  );

  // 10. 근거 학생(학생 04) 클릭 후 학생 확인 탭 상세 기록으로 바로 이동
  await briefing.locator("summary").first().click();
  await briefing.getByRole("button", { name: "학생 04" }).click();
  await expect(page.getByLabel("선택 학생 상세 진단")).toContainText("학생 04");
  await expect(page.getByLabel("선택 학생 상세 진단")).toContainText(
    "저항이 커지면 전류도 같이 커진다",
  );

  // 11. AI 발문 추천 확인 (로컬 모델 선택 및 구조화 집계 전송 검증)
  await page.evaluate((roomName) => {
    const rooms = JSON.parse(localStorage.getItem("science.demo.v2")!);
    const target = rooms.find((r: { name: string }) => r.name === roomName);
    target.model = "gemma4:e4b";
    localStorage.setItem("science.demo.v2", JSON.stringify(rooms));
    window.dispatchEvent(new Event("storage"));
  }, DEMO_ACTIVE_ROOM);
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.route("**/api/local/briefing", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.model).toBe("gemma4:e4b");
    expect(body.input).toEqual({ topic: "R", direct: 2, selected: 1, repeat: 1 });
    await route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ choice: "B" }),
    });
  });
  await briefing.getByRole("button", { name: "AI 발문 추천" }).click();
  await expect(briefing).toContainText("gemma4:e4b 선택 · 대안 질문");

  // 12. 종료 학급(시연 · 종료·과제) 1클릭 전환 및 독립 적용·오개념 재발·과제 이력 확인
  await page.getByRole("button", { name: "종료·과제 학급 보기" }).click();
  await page.getByRole("tab", { name: /학생 확인/ }).click();
  await expect(page.getByText(/오개념 재발/).first()).toBeVisible();
  await expect(page.getByText(/독립 적용 확인/).first()).toBeVisible();
  await page.locator(".student-list summary", { hasText: "학생 03" }).click();
  await expect(page.getByLabel("선택 학생 상세 진단")).toContainText(
    "오개념 재발",
  );
  await page.locator(".student-list summary", { hasText: "학생 05" }).click();
  await expect(page.getByLabel("선택 학생 상세 진단")).toContainText(
    "교정 여부를 확인할 근거가 부족합니다",
  );

  // 13. 시연 학급 초기화 (기존 2학년 1반 수정 데이터 보존 + 취소 시 유지 + 확인 시 복원)
  await page.evaluate(() => {
    const rooms = JSON.parse(localStorage.getItem("science.demo.v2")!);
    rooms[1].students[0].reason = "기존 2학년 1반 보호 확인";
    localStorage.setItem("science.demo.v2", JSON.stringify(rooms));
    window.dispatchEvent(new Event("storage"));
  });
  await page
    .getByLabel("학급", { exact: true })
    .selectOption({ label: "2학년 1반" });
  await expect(
    page.getByRole("button", { name: "시연 학급 초기화" }),
  ).toHaveCount(0);

  await page
    .getByLabel("학급", { exact: true })
    .selectOption({ label: DEMO_ACTIVE_ROOM });
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "시연 학급 초기화" }).click();
  // 취소했으므로 학생 01의 개념 수정이 그대로 남아있어야 함
  await expect(page.getByText(/참여 현황/).locator("..")).toContainText("11명");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "시연 학급 초기화" }).click();
  // 복원 후 학생 01이 다시 미제출로 돌아가 제출자 10명, 연결된 모델명은 유지
  await expect(page.getByText(/참여 현황/).locator("..")).toContainText("10명");
  await expect(page.getByText("gemma4:e4b").first()).toBeVisible();

  // 기존 2학년 1반 데이터 무손실 확인
  const preserved = await page.evaluate(() => {
    const rooms = JSON.parse(localStorage.getItem("science.demo.v2")!);
    return rooms[1].students[0].reason;
  });
  expect(preserved).toBe("기존 2학년 1반 보호 확인");

  // 14. 외부/로컬 API 연결 실패(HTML 404 등) 시 친절한 한글 안내 및 Mock AI 전환 복구
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.route("**/api/local/models", async (route) => {
    await route.fulfill({
      status: 404,
      contentType: "text/html",
      body: "<!doctype html><html><body>Not Found</body></html>",
    });
  });
  await page.getByRole("button", { name: "Ollama 모델 찾기" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "AI 서버 응답을 확인할 수 없습니다",
  );
  await page.getByRole("button", { name: "테스트용 Mock AI로 전환" }).click();
  await expect(page.getByLabel("서술형 진단 모델")).toHaveValue("");
});
