import { expect, test } from "@playwright/test";
import { makeSampleRooms } from "../src/sampleRooms.ts";
import { assign } from "../src/classroom.ts";
import { bank } from "../src/bank.ts";

test("보충 연습 회로는 교사에게 열람만 기록하고 독립 재확인에 표시하지 않는다", async ({ page }) => {
  const [room] = makeSampleRooms();
  room.phase = 4;
  assign(room);
  const student = room.students[0];
  const practice = bank[student.target!][2];
  await page.addInitScript((room) => {
    if (!sessionStorage.getItem("science.competition-demo.v2"))
      sessionStorage.setItem("science.competition-demo.v2", JSON.stringify([room]));
  }, room);
  const btn = (name: string) => page.getByRole("button", { name, exact: true });
  await page.goto("/?demo=1");
  await btn("교사 대시보드").click();
  await page.locator("#student-0 > summary").click();
  await expect(page.getByText("열람 기록 없음", { exact: true })).toBeVisible();
  await btn("보충 과제").click();
  await btn("연습 회로 펼치기").click();
  await page.getByRole("slider", { name: "전압", exact: true }).press("ArrowRight");
  await btn("측정값 기록").click();
  await btn("연습 회로 닫기").click();
  await btn(practice.answer).click();
  await btn(practice.why).click();
  await btn("응답 제출").click();
  await btn("새 문제로 확인하기").click();
  await expect(btn("연습 회로 펼치기")).toHaveCount(0);
  await page.reload();
  await btn("교사 대시보드").click();
  await page.locator("#student-0 > summary").click();
  await expect(page.getByText("펼쳐 봄", { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(sessionStorage.getItem("science.competition-demo.v2")!)[0].students[0]);
  expect(saved.rows).toEqual([]);
  expect(saved.actions).toEqual([]);
});

test("로컬 영상 모드만 1반에 Ollama를 설정하고 기존 기록과 심사용 Mock 세션을 분리한다", async ({ page }) => {
  const rooms = makeSampleRooms();
  rooms[0].phase = 4;
  await page.addInitScript((record) => localStorage.setItem("science.classrooms.v3", record), JSON.stringify(rooms));
  let apiCalls = 0;
  await page.route("**/api/**", async (route) => {
    apiCalls++;
    await route.abort();
  });
  await page.goto("/?demo=recording");
  await expect(page.getByText("녹화용 가상 학급 · 이 탭에 저장")).toBeVisible();
  await expect(page.locator("footer")).toContainText("gemma4:e4b");
  await expect(page.getByRole("button", { name: "예측 제출" })).toBeVisible();
  await page.getByLabel("예측 이유").fill("영상 리허설");
  await page.getByLabel("학급", { exact: true }).selectOption("1");
  await expect(page.locator("footer")).toContainText("Mock AI");
  await page.goto("/?demo=1");
  await expect(page.getByText("체험용 Mock AI · 이 탭에 저장")).toBeVisible();
  await expect(page.getByLabel("예측 이유")).toHaveValue("");
  expect(apiCalls).toBe(0);
});

test("Mock 체험에서 측정을 고치고 후속 조기 종료 후에도 다른 심사자는 시작할 수 있다", async ({ page, context }) => {
  const rooms = makeSampleRooms();
  rooms[0].phase = 4;
  rooms[0].assigned = true;
  const qaRecord = JSON.stringify(rooms);
  await context.addInitScript((record) => localStorage.setItem("science.classrooms.v3", record), qaRecord);
  let apiCalls = 0;
  await context.route("**/api/**", async (route) => {
    apiCalls++;
    await route.abort();
  });

  await page.goto("/?demo=1");
  await expect(page.getByText("체험용 Mock AI · 이 탭에 저장")).toBeVisible();
  const openStage = async (button: string) => {
    await page.getByRole("button", { name: "교사 대시보드" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: button, exact: true }).click();
    await page.getByRole("button", { name: "수업 활동", exact: true }).click();
  };
  await page.getByRole("button", { name: "두 배가 된다", exact: true }).click();
  await page.getByLabel("예측 이유").fill("저항이 일정하면 전류는 전압에 정비례한다.");
  await page.getByRole("button", { name: "예측 제출" }).click();
  await expect(page.getByText("선생님이 관찰을 열면 실험을 시작해요.")).toBeVisible();
  await openStage("관찰 단계 열기");
  const record = page.getByRole("button", { name: "측정값 기록" });
  await record.click();
  await record.click();
  await expect(page.getByRole("button", { name: "2회차 측정 삭제" })).toBeVisible();
  await page.getByRole("button", { name: "1회차 측정 삭제" }).click();
  await expect(page.getByRole("button", { name: "2회차 측정 삭제" })).toHaveCount(0);
  await page.getByRole("button", { name: "1회차 측정 삭제" }).click();
  await record.click();
  for (let i = 0; i < 3; i++) await page.getByRole("slider", { name: "전압", exact: true }).press("ArrowRight");
  await record.click();
  await expect(page.getByRole("table").getByRole("row")).toHaveCount(3);
  await page.getByRole("button", { name: "관찰 기록 제출" }).click();
  await openStage("교사 정리 단계 열기");
  await expect(page.getByText(/선생님과 실험 결과를 비교하고 개념을 정리해요/)).toBeVisible();
  await expect(page.getByLabel("형성평가 답과 이유")).toHaveCount(0);
  await expect(page.locator(".steps .done")).toHaveCount(2);
  await openStage("형성평가 열기");
  await expect(page.getByText("형성평가 · 공통 문항")).toBeVisible();
  await page.getByLabel("형성평가 답과 이유", { exact: true }).fill("3 V와 6 V에서 각각 0.5 A와 1 A가 나왔어요. 저항이 일정하므로 전압이 두 배면 전류도 두 배예요.");
  await page.getByRole("button", { name: "형성평가 제출" }).click();
  await expect(page.getByText("추가 문제 1번째 · 최대 3문항")).toBeVisible();
  await expect(page.locator(".steps .done")).toHaveCount(2);
  await expect(page.getByText("최대 문항 수는 상한이에요. 답변에 따라 더 일찍 끝날 수 있어요.")).toBeVisible();
  await page.getByRole("button", { name: "절반", exact: true }).click();
  await page.getByRole("button", { name: "저항이 커질수록 전류가 작아진다" }).click();
  await page.getByRole("button", { name: "응답 제출" }).click();
  await expect(page.getByRole("status")).toContainText("추가 문항을 1개 풀었어요.");
  await expect(page.locator(".steps .done")).toHaveCount(3);

  await page.getByLabel("학생", { exact: true }).selectOption("1");
  await page.getByLabel("예측 이유").fill("예측을 써 보는 중");
  await page.getByRole("button", { name: "교사 대시보드" }).click();
  const dialog = page.waitForEvent("dialog");
  const close = page.getByRole("button", { name: "수업 종료 및 저장" }).click();
  const confirmation = await dialog;
  expect(confirmation.message()).toContain("전체 20명 · 미시작 18명 · 진행 중 미제출 1명 · 제출 완료 1명");
  expect(confirmation.message()).toContain("후속 문항 미완료 0명");
  await confirmation.accept();
  await close;
  await expect(page.getByRole("region", { name: "학급 요약", exact: true })).toContainText("수업 종료");
  await page.locator("#student-0 > summary").click();
  await expect(page.getByText(/고정 조건이 같은 측정값과 일치하는 설명.*3 V와 6 V/)).toBeVisible();
  await page.getByText("판정 근거 보기", { exact: true }).click();
  await expect(page.getByText(/고른 답 ‘절반’은 이 문항의 정답과 일치합니다/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("science.classrooms.v3"))).toBe(qaRecord);

  const other = await context.newPage();
  await other.goto("/?demo=1");
  await expect(other.getByRole("button", { name: "예측 제출" })).toBeVisible();
  await expect(other.getByLabel("예측 이유")).toHaveValue("");
  await expect.poll(() => other.evaluate(() => localStorage.getItem("science.classrooms.v3"))).toBe(qaRecord);
  expect(apiCalls).toBe(0);
});
