import { test, expect } from "@playwright/test";
test("학생 → 별도 교사 탭 → 수업 종료 → 과제", async ({ page: p, context }) => {
  const t = await context.newPage();
  await p.goto("/");
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "test-results/start.png" });
  await t.goto("/");
  await t.getByText("교사 대시보드").click();
  await expect(t.getByText("9명", { exact: true }).first()).toBeVisible();
  await p.bringToFront();
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await click("두 배가 된다");
  await p.getByLabel("예측 이유").fill("찍었다");
  await click("관찰 단계로 이동");
  await click("저항 고정");
  await expect(p.getByRole("slider", { name: "저항" })).toBeDisabled();
  await click("측정값 기록");
  for (let i = 0; i < 3; i++)
    await p.getByRole("slider", { name: "전압" }).press("ArrowRight");
  await click("측정값 기록");
  await click("설명 단계로 이동");
  await p
    .getByLabel("설명", { exact: true })
    .fill("3V에서 0.5A, 6V에서 1A였다");
  await click("활동지 제출");
  await expect(t.locator(".metrics")).toContainText("10명");
  await click("3배");
  await click("전류는 전압에 정비례한다");
  await click("응답 제출");
  await click("절반");
  await click("저항이 커질수록 전류가 작아진다");
  await click("응답 제출");
  await expect(p.getByText("이해 근거 확보", { exact: true })).toHaveCount(3);
  await p.reload();
  await expect(p.getByText("활동을 마쳤습니다.")).toBeVisible();
  t.on("dialog", (d) => d.accept());
  await t.getByText("수업 종료 및 저장").click();
  await t.getByText("수업 종료 후 전체 배부").click();
  await click("보충 과제");
  await click("A와 B");
  await click("저항이 같아야 한다");
  await click("응답 제출");
  await click("새 문제로 확인하기");
  await expect(p.getByText("힌트 보기")).toHaveCount(0);
  await click("A와 C");
  await click("전압이 같아야 한다");
  await click("응답 제출");
  await expect(t.getByText(/독립 재확인 제출 1 /)).toBeVisible();
});
test("모바일 가로 폭 확인", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  for (const label of ["수업 활동", "교사 대시보드", "보충 과제"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  }
});
test("진행 제한과 피드백 검토 및 미제출 종료", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("학급", { exact: true }).selectOption("1");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("교사 대시보드");
  await page.getByLabel("진행 허용 단계").selectOption("0");
  await page
    .getByLabel("피드백", { exact: true })
    .fill("두 값을 비교해 봅시다.");
  await click("검토 후 학생 화면에 적용");
  await click("수업 활동");
  await expect(page.getByText(/선생님 피드백/)).toBeVisible();
  await expect(page.getByRole("slider", { name: "전압" })).toBeDisabled();
  await click("두 배가 된다");
  await page.getByLabel("예측 이유").fill("설명");
  await click("관찰 단계로 이동");
  await expect(page.getByText(/기다려 주세요/)).toBeVisible();
  await click("교사 대시보드");
  page.on("dialog", (d) => d.accept());
  await click("수업 종료 및 저장");
  await click("수업 활동");
  await expect(page.getByText("미제출 상태로 저장되었습니다.")).toBeVisible();
});
