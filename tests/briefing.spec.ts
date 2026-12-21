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
  await panel.locator("summary").click();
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
});
