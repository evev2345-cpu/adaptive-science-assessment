import { test, expect } from "@playwright/test";
import { makeRoom } from "../src/classroom.ts";
import { ids } from "../src/content.ts";
test("교사만 발문 선택 · 집계만 전송 · 실패 시 기본 질문 유지", async ({
  page,
  request,
}) => {
  const room = makeRoom("시험 학급", false);
  room.model = "gemma4:e4b";
  room.phase = 3;
  for (const s of room.students.slice(0, 2)) {
    s.step = 3;
    s.explain = "저항이 커지면 전류도 커진다";
    s.log = ids.map((id) => ({
      id,
      prompt: "설명",
      response: id === "resistance" ? s.explain : "",
      stage: "설명",
      mark: id === "resistance" ? "개념 오류 의심" : "근거 부족",
      correct: null,
    }));
  }
  await page.addInitScript(
    (r) => localStorage.setItem("science.demo.v2", JSON.stringify([r])),
    room,
  );
  await page.goto("/");
  const panel = page.getByRole("region", { name: "다음 수업 브리핑" });
  await expect(panel).toHaveCount(0);
  await page.getByText("교사 대시보드").click();
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await expect(panel).toContainText("2명");
  await expect(panel.locator("h3")).toContainText("2명 / 제출 2명");
  await panel.getByText(/2명 근거 보기/).click();
  await expect(panel.getByText("“저항이 커지면 전류도 커진다”")).toHaveCount(2);
  let calls = 0;
  await page.route("**/api/local/briefing", async (route) => {
    expect(route.request().postDataJSON()).toEqual({
      model: room.model,
      input: { topic: "R", direct: 2, selected: 0, repeat: 0 },
    });
    calls++;
    await route.fulfill(
      calls === 1
        ? { json: { choice: "B" } }
        : { status: 502, json: { error: "실패" } },
    );
  });
  const button = panel.getByRole("button", { name: "Gemma로 발문 선택" });
  await button.click();
  await expect(panel).toContainText("대안 질문");
  await button.click();
  await expect(panel).toContainText("기본 질문을 유지");
  await expect(panel).toContainText("저항을 두 배로");
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await panel.evaluate((e) => e.scrollWidth <= e.clientWidth),
  ).toBeTruthy();
  const bad = await request.post("/api/local/briefing", {
    headers: { "x-science-lab": "1" },
    data: {
      model: room.model,
      input: { topic: "R", direct: 2, selected: 0, repeat: 0, quote: "원문" },
    },
  });
  expect(bad.status()).toBe(400);
  await panel.getByRole("button", { name: "학생 02" }).click();
  await expect(
    page.locator("#student-1[open] .student-detail-panel"),
  ).toBeVisible();
});

test("종료 전후 한 곳에서 공통 근거와 지도 자료 표시", async ({ page }) => {
  for (const phase of [3, 4]) {
    const room = makeRoom("가상", true);
    room.phase = phase;
    room.feedback = "지난 활동의 기록";
    await page.goto("/");
    await page.evaluate(
      (r) => localStorage.setItem("science.demo.v2", JSON.stringify([r])),
      room,
    );
    await page.reload();
    await page.getByText("교사 대시보드").click();
    await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
    const panel = page.locator("#feedback");
    await expect(panel.locator("h3")).toContainText(
      "같은 방향으로 변한다는 응답 · 2명",
    );
    await expect(page.getByText("공통 오개념 후보가 없습니다.")).toHaveCount(0);
    await expect(panel.getByText(/저항을 6 Ω에서 12 Ω으로/)).toHaveCount(1);
    await panel.getByText(/이전 수업의 피드백 기록/).click();
    await expect(panel.getByText("지난 활동의 기록")).toBeVisible();
  }
});
test("동률 주제와 인원은 본문에서 확인하고 모델 선택은 보류", async ({
  page,
}) => {
  const r = makeRoom("가상", false);
  r.phase = 3;
  r.model = "gemma4:e4b";
  for (const s of r.students.slice(0, 2)) {
    s.step = 3;
    const v = "전압을 올리면 전류는 줄어든다",
      x = "저항이 커지면 전류도 커진다";
    s.explain = v + ". " + x;
    s.log = ids.map((id) => ({
      id,
      prompt: "설명",
      stage: "설명",
      correct: null,
      response: id === "voltage" ? v : id === "resistance" ? x : "",
      mark:
        id === "voltage" || id === "resistance"
          ? "개념 오류 의심"
          : "근거 부족",
    }));
  }
  await page.addInitScript(
    (room) => localStorage.setItem("science.demo.v2", JSON.stringify([room])),
    r,
  );
  await page.goto("/");
  await page.getByText("교사 대시보드").click();
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  const p = page.locator("#feedback").getByText(/공동 최다/);
  await expect(p).toContainText(/저항과 전류.*2명.*전압과 전류.*2명/);
  await expect(page.getByText("Gemma로 발문 선택")).toHaveCount(0);
  await expect(
    page.locator("#feedback summary").filter({ hasText: "추가로 살펴볼" }),
  ).toContainText("저항과 전류");
  const group = page
    .locator("#feedback details")
    .filter({ hasText: "저항과 전류가 같은 방향" });
  await group.locator("summary").click();
  await group.getByRole("button", { name: "학생 01" }).click();
  await expect(page.locator("#student-0[open]")).toBeVisible();
});
