import { test, expect } from "@playwright/test";
test("학생 → 별도 교사 탭 → 수업 종료 → 과제", async ({ page: p, context }) => {
  const t = await context.newPage();
  await p.goto("/");
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "test-results/start.png" });
  await t.goto("/");
  await t.getByText("교사 대시보드").click();
  await t.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  t.on("dialog", (d) => d.accept());
  const open = async (label: string) => {
    await t.bringToFront();
    await t.getByRole("button", { name: label + " 단계 열기" }).click();
    await p.bringToFront();
  };
  await expect(t.locator(".lesson")).toContainText("예측 제출 0 / 6명");
  await expect(p.getByText("회로 실험실")).toHaveCount(0);
  await expect(p.getByText("측정 기록")).toHaveCount(0);
  await p.bringToFront();
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).click();
  await click("두 배가 된다");
  await p.getByLabel("예측 이유").fill("찍었다");
  await click("예측 제출");
  await expect(p.getByRole("slider")).toHaveCount(0);
  await expect(t.locator(".lesson")).toContainText("예측 제출 1 / 6명");
  await p.reload();
  await expect(p.getByRole("status")).toContainText("관찰 단계");
  await open("관찰");
  await expect(p.getByLabel("예측 이유")).toHaveCount(0);
  await click("저항 고정");
  await expect(p.getByRole("slider", { name: "저항" })).toBeDisabled();
  await click("측정값 기록");
  for (let i = 0; i < 3; i++)
    await p.getByRole("slider", { name: "전압" }).press("ArrowRight");
  await click("측정값 기록");
  await click("관찰 기록 제출");
  await expect(p.getByRole("status")).toContainText("설명 단계");
  await expect(p.getByRole("slider")).toHaveCount(0);
  await open("설명");
  await expect(p.getByRole("slider")).toHaveCount(0);
  await expect(p.locator("tbody tr")).toHaveCount(2);
  await expect(p.getByText(/나의 예측/)).toContainText("찍었다");
  await p
    .getByLabel("설명", { exact: true })
    .fill("3V에서 0.5A, 6V에서 1A였다");
  await click("설명 제출");
  await expect(p.getByRole("status")).toContainText("추가 문제 단계");
  await expect(p.getByText("응답 제출")).toHaveCount(0);
  await open("후속 진단");
  await expect(t.locator(".metrics")).toContainText("1명");
  await click("3배");
  await click("전류는 전압에 정비례한다");
  await click("응답 제출");
  await click("절반");
  await click("저항이 커질수록 전류가 작아진다");
  await click("응답 제출");
  await expect(
    p.getByText("답에서 이해한 점이 잘 드러났어요", { exact: true }),
  ).toHaveCount(3);
  await p.reload();
  await expect(p.getByText("오늘의 활동을 마쳤어요.")).toBeVisible();
  await t.bringToFront();
  await t.getByText("수업 종료 및 저장").click();
  await t.getByText("수업 종료 후 전체 배부").click();
  await p.bringToFront();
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

  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("교사 대시보드");
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();

  await expect(
    page.getByText("학급 지도 제안", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText("검토 후 학생 화면에 적용")).toHaveCount(0);
  await click("수업 활동");
  await expect(page.getByText(/선생님 피드백|학급 지도 제안/)).toHaveCount(0);
  await expect(page.getByRole("slider")).toHaveCount(0);
  await click("두 배가 된다");
  await page.getByLabel("예측 이유").fill("설명");
  await click("예측 제출");
  await expect(page.getByText(/기다려 주세요/)).toBeVisible();
  await click("교사 대시보드");
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  page.on("dialog", (d) => d.accept());
  await click("수업 종료 및 저장");
  await click("수업 활동");
  await expect(
    page.getByText("설명을 끝까지 제출하지 못해서 수업 결과가 없어요."),
  ).toBeVisible();
});
test("교사 전환 취소와 늦은 학생의 예측 보호", async ({ page }) => {
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("교사 대시보드");
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  page.once("dialog", (d) => d.dismiss());
  await click("관찰 단계 열기");
  await expect(page.locator("[aria-current=step]")).toContainText("예측");
  page.once("dialog", (d) => d.accept());
  await click("관찰 단계 열기");
  await click("수업 활동");
  await expect(page.getByRole("slider")).toHaveCount(0);
  await click("두 배가 된다");
  await page.getByLabel("예측 이유").fill("늦게 참여했어요");
  await click("예측 제출");
  await expect(page.getByRole("slider")).toHaveCount(2);
  await page.getByLabel("학생", { exact: true }).selectOption("1");
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(page.getByLabel("예측 이유")).toHaveValue("");
});
test("Mock · 후속 한도가 0일 때 저항 보충 후 개념별 표와 전체 수 동시 갱신", async ({
  page,
}) => {
  await page.goto("/");
  const click = async (...names: string[]) => {
    for (const name of names)
      await page.getByRole("button", { name, exact: true }).click();
  };
  page.on("dialog", (d) => d.accept());
  await click("교사 대시보드");
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByText("활동별 진단 설정").click();
  await page.locator("fieldset select").last().selectOption("0");
  await click(
    "관찰 단계 열기",
    "설명 단계 열기",
    "후속 진단 단계 열기",
    "수업 활동",
    "두 배가 된다",
  );
  await page
    .getByLabel("예측 이유")
    .fill("저항이 일정하면 전압과 전류는 정비례한다.");
  await click("예측 제출", "측정값 기록");
  for (let i = 0; i < 3; i++)
    await page.getByRole("slider", { name: "전압" }).press("ArrowRight");
  await click("측정값 기록", "관찰 기록 제출");
  await page
    .getByLabel("설명", { exact: true })
    .fill("3V에서 0.5A, 6V에서 1A였다. 저항이 증가하면 전류도 증가한다.");
  await click(
    "설명 제출",
    "교사 대시보드",
  );
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await click(
    "수업 종료 및 저장",
    "수업 종료 후 전체 배부",
    "보충 과제",
  );
  const why = "저항이 커질수록 전류가 작아진다";
  await click(
    "2배",
    why,
    "응답 제출",
    "새 문제로 확인하기",
    "1/4배",
    why,
    "응답 제출",
    "교사 대시보드",
  );
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByText(/학급 세부 지표/).click();
  const row = page
    .locator("table")
    .first()
    .locator("tbody tr")
    .filter({ hasText: "저항과 전류" });
  await expect(row.locator("td").nth(1)).toContainText("0 → 1명");
  await expect(row.locator("td").nth(2)).toContainText("1 → 0명");
  await expect(page.locator(".metrics")).toContainText("수업 대비 +1명");
  await expect(row).toContainText("도달 +1명");
  await expect(page.getByText(/수업 0명 → 재확인 반영 1명/)).toBeVisible();
});

test("교사 요약 · 제출자와 항목 분모, 우선 개념, 응답 및 피드백 연결", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await page.goto("/");
  await page.getByText("교사 대시보드").click();
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByText(/학급 세부 지표/).click();
  const overview = page.getByRole("region", { name: "세부 학급 지표" });
  await expect(overview).toContainText("아직 제출된 설명이 없습니다.");
  await expect(overview).toContainText("—");
  await page
    .getByLabel("학급", { exact: true })
    .selectOption({ label: "2학년 1반" });
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByText(/학급 세부 지표/).click();
  await expect(overview).toContainText("2명 / 제출자 9명");
  await expect(overview).toContainText("37%");
  await expect(overview).toContainText("필수 항목 27건 중 10건");
  await expect(overview).toContainText("먼저 살펴볼 개념 · 저항과 전류");
  const links = overview.locator(".links a");
  await expect(links).toHaveCount(5);
  await expect(links.first()).toHaveText("학생 04 · 오개념 의심");
  await links.first().click();
  await expect(page.locator("details[open]").first()).toContainText(
    "관찰 후 설명 속 측정값 비교 · 미확인",
  );
  await expect(page.locator("details[open]").first()).toContainText(
    "저항이 커지면 전류도 커진다",
  );
  await expect(page.locator("details[open] summary").first()).toBeInViewport();
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  await page.getByText(/학급 세부 지표/).click();
  await overview.getByText("학급 피드백 검토").click();
  await expect(page.locator("#feedback")).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test("두 탐구 그래프와 예측 수정, 개인 피드백 및 교사 기록", async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 780 });
  await p.goto("/");
  const click = async (...labels: string[]) => {
    for (const name of labels)
      await p.getByRole("button", { name, exact: true }).click();
  };
  await p.getByLabel("학급", { exact: true }).selectOption("1");
  await click("변하지 않는다");
  await p.getByLabel("예측 이유").fill("전압이 커지면 저항도 커진다");
  await click("예측 제출", "측정값 기록");
  for (let i = 0; i < 3; i++)
    await p.getByRole("slider", { name: "전압" }).press("ArrowRight");
  await click("측정값 기록");
  await p.getByRole("slider", { name: "저항" }).press("End");
  await click("측정값 기록", "그래프");
  const select = p.getByLabel("비교할 조건");
  await expect(select.locator("option")).toHaveCount(2);
  await select.selectOption({ label: "전압 6 V 고정" });
  await expect(
    p.getByLabel("전압 6 V 고정 전류 그래프").locator("circle"),
  ).toHaveCount(2);
  const chart = p.getByLabel("전압 6 V 고정 전류 그래프");
  const tick = await chart.getByText("6", { exact: true }).boundingBox();
  const label = await chart
    .getByText("저항 (Ω)", { exact: true })
    .boundingBox();
  expect(tick!.y + tick!.height).toBeLessThan(label!.y);
  await click("관찰 기록 제출");
  await expect.poll(() => p.evaluate(() => window.scrollY)).toBe(0);
  const text =
    "3V에서 0.5A, 6V에서 1A. 6Ω에서 1A, 12Ω에서 0.5A. 전압과 전류는 정비례한다. 저항과 전류는 반비례한다.";
  await p.getByLabel("설명", { exact: true }).fill(text);
  await expect(p.locator(".reflection")).toHaveCount(0);
  await click("설명 제출");
  await expect(p.locator(".reflection")).toContainText("처음 예측과 달리");
  await expect(p.locator(".reflection")).toContainText(text);
  await click("교사 대시보드");
  await p.locator("summary").filter({ hasText: "학생 01" }).click();
  const record = p.locator("#student-0");
  await expect(record.getByText(/설명에서 확인한 수치/)).toHaveCount(2);
  await expect(record.getByText(/처음 예측과 달리/)).toBeVisible();
  await expect(record.getByText(/\[voltage\]/)).toBeHidden();
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test("QA · 03 계산 안내와 종료 직전 근거, 보충 대상만 배부", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByLabel("학급", { exact: true }).selectOption("1");
  await page.getByLabel("학생", { exact: true }).selectOption("2");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("교사 대시보드");
  await page.getByRole("tab", { name: "학급 분석 · 수업 설정" }).click();
  page.on("dialog", (d) => d.accept());
  await click("수업 종료 및 저장");
  await expect(page.locator(".concept-table")).toContainText(
    "종료 직전 의심 2명",
  );
  await expect(page.locator(".audience")).toContainText("보충 대상 7명");
  await click("보충 대상만 배부");
  await expect(page.locator(".lesson")).toContainText(
    "독립 재확인 제출 0 / 7명",
  );
  await page.getByRole("tab", { name: /학생 확인/ }).click();
  await page.locator("#student-3 > summary").click();
  await expect(page.locator(".detail-pane")).toContainText(
    "종료 직전 · 오개념 의심",
  );
  await click("수업 활동");
  const box = page.locator(".reflection");
  await expect(box).toContainText("정비례");
  await expect(box).toContainText("2 A");
  await expect(box).toContainText("6 V · 6 Ω → 1 A");
  await page.getByLabel("학생", { exact: true }).selectOption("7");
  await click("보충 과제");
  await expect(page.getByText("이번에 받은 과제는 없어요.")).toBeVisible();
});
test("QA · 공백 안내와 데스크톱 헤더, 입력 오류 감시", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  const header = page.locator(".bar");
  await expect(header).toHaveCSS("flex-wrap", "nowrap");
  const input = page.getByLabel("예측 이유");
  await input.fill("   ");
  await expect(page.getByText(/공백 외에/)).toBeVisible();
  await input.fill("저항을 일정하게 두면 전류는 전압에 정비례한다.");
  await expect(page.getByText("이 브라우저에 저장")).toBeVisible();
  expect(errors).toEqual([]);
});
