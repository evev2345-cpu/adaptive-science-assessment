import { test, expect } from "@playwright/test";
import { makeSampleRooms } from "../src/sampleRooms.ts";

test("AI Studio 혼잡 시 일괄 재진단은 첫 실패에서 멈추고 남은 학생을 유지한다", async ({ page }) => {
  const rooms = makeSampleRooms();
  rooms[1].model = "google:gemma4-31b-26b";
  await page.addInitScript((data) => {
    localStorage.setItem("science.classrooms.v3", JSON.stringify(data));
  }, rooms);
  let calls = 0;
  await page.route("**/api/local/diagnose", async (route) => {
    calls++;
    await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "AI Studio 모델 사용량이 많습니다. 잠시 후 다시 시도하세요." }) });
  });
  await page.goto("/");
  await page.getByLabel("학급", { exact: true }).selectOption({ label: "2학년 2반" });
  await page.getByRole("button", { name: "교사 대시보드" }).click();
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByRole("button", { name: "AI로 20명 재진단" }).click();
  await expect(page.locator(".class-review")).toContainText("일괄 분석을 멈췄습니다");
  await expect(page.getByRole("button", { name: "AI로 20명 재진단" })).toBeVisible();
  expect(calls).toBe(1);
});
