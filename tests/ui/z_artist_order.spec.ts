import { test, expect } from "@playwright/test";

test("artist groups can be reordered and keep their editors", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "주 메뉴" }).waitFor();
  const original = await page.evaluate(async () => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    const before = structuredClone(state.categories);
    const group = (name: string, tag: string) => ({
      ...state.categories[0],
      name,
      tags: [tag],
      disabled_tags: [],
    });
    state.categories = [
      group("순서 A", "artist:order_a"),
      group("순서 B", "artist:order_b"),
      group("순서 C", "artist:order_c"),
    ];
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
    return before;
  });
  await page.reload();
  await page
    .getByRole("navigation", { name: "주 메뉴" })
    .getByRole("button", { name: "작가", exact: true })
    .click();
  const names = page.getByLabel("작가 그룹 이름");
  const values = () =>
    names.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));
  expect(await values()).toEqual(["순서 A", "순서 B", "순서 C"]);
  await expect(
    page.getByRole("button", { name: "순서 A 그룹 앞으로" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "순서 C 그룹 뒤로" }),
  ).toBeDisabled();

  // An unsent draft in C's add field moves with the group.
  const editors = page.locator(".artist-editor");
  await editors.nth(2).getByLabel("작가 태그 추가").fill("artist:draft_c");
  await page.getByRole("button", { name: "순서 C 그룹 앞으로" }).click();
  expect(await values()).toEqual(["순서 A", "순서 C", "순서 B"]);
  await expect(editors.nth(1).getByLabel("작가 태그 추가")).toHaveValue(
    "artist:draft_c",
  );
  await expect(editors.nth(2).getByLabel("작가 태그 추가")).toHaveValue("");
  // Focus follows the moved group, so the arrow can be pressed again.
  await expect(
    page.getByRole("button", { name: "순서 C 그룹 앞으로" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  expect(await values()).toEqual(["순서 C", "순서 A", "순서 B"]);
  await expect(
    page.getByRole("button", { name: "순서 C 그룹 뒤로" }),
  ).toBeFocused();
  await expect(editors.first().locator(".artist-order-number")).toHaveText("1");

  // The new order is saved.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const headers = {
          "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
        };
        const { state } = await (await fetch("/api/state", { headers })).json();
        return state.categories.map((c: any) => c.name);
      }),
    )
    .toEqual(["순서 C", "순서 A", "순서 B"]);

  await page.evaluate(async (categories) => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    state.categories = categories;
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
  }, original);
});

test("random artist tag order mode syncs across pages, persists, and sorts previews by weight", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "주 메뉴" }).waitFor();
  const original = await page.evaluate(async () => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    const before = {
      categories: structuredClone(state.categories),
      fixed_artists: structuredClone(state.generation.fixed_artists),
      artist_order: state.generation.artist_order ?? "random",
    };
    const base = state.categories[0];
    state.categories = [
      {
        ...base,
        name: "강한 작가",
        tags: ["artist:heavy"],
        disabled_tags: [],
        min_weight: 1.5,
        max_weight: 1.5,
        granule: 0.1,
        all_artists: true,
      },
      {
        ...base,
        name: "약한 작가",
        tags: ["artist:light"],
        disabled_tags: [],
        min_weight: 0.4,
        max_weight: 0.4,
        granule: 0.1,
        all_artists: true,
      },
      {
        ...base,
        name: "중간 작가",
        tags: ["artist:mid"],
        disabled_tags: [],
        min_weight: 0.9,
        max_weight: 0.9,
        granule: 0.1,
        all_artists: true,
      },
    ];
    state.generation.fixed_artists = [];
    state.generation.artist_order = "random";
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
    return before;
  });

  await page.reload();
  const nav = page.getByRole("navigation", { name: "주 메뉴" });
  const orderSelect = page.getByRole("combobox", {
    name: "태그 순서",
    exact: true,
  });
  await expect(orderSelect).toHaveValue("random");

  // Select ascending in Studio left panel and verify preview order.
  await orderSelect.selectOption("weight_asc");
  await expect(page.locator(".save-status")).toHaveText("자동 저장됨");
  await page
    .getByRole("button", { name: "프롬프트 미리보기", exact: true })
    .click();
  const ascPrompt = await page
    .locator(".modal .prompt-text")
    .first()
    .textContent();
  expect(ascPrompt!.indexOf("artist:light")).toBeLessThan(
    ascPrompt!.indexOf("artist:mid"),
  );
  expect(ascPrompt!.indexOf("artist:mid")).toBeLessThan(
    ascPrompt!.indexOf("artist:heavy"),
  );
  await page.getByRole("button", { name: "미리보기 닫기" }).click();

  // Artists page reflects ascending and can switch to descending.
  await nav.getByRole("button", { name: "작가", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "가중치 오름차순", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "가중치 내림차순", exact: true })
    .click();
  await expect(page.locator(".save-status")).toHaveText("자동 저장됨");

  // Reload preserves descending across both pages and preview.
  await page.reload();
  await expect(orderSelect).toHaveValue("weight_desc");
  await page
    .getByRole("button", { name: "프롬프트 미리보기", exact: true })
    .click();
  const descPrompt = await page
    .locator(".modal .prompt-text")
    .first()
    .textContent();
  expect(descPrompt!.indexOf("artist:heavy")).toBeLessThan(
    descPrompt!.indexOf("artist:mid"),
  );
  expect(descPrompt!.indexOf("artist:mid")).toBeLessThan(
    descPrompt!.indexOf("artist:light"),
  );
  await page.getByRole("button", { name: "미리보기 닫기" }).click();

  await page.evaluate(async (before) => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    state.categories = before.categories;
    state.generation.fixed_artists = before.fixed_artists;
    state.generation.artist_order = before.artist_order;
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
  }, original);
});

test("underscore spaces option batch-converts tags and allows manual bulk overrides when off", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "주 메뉴" }).waitFor();
  const original = await page.evaluate(async () => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    const before = {
      categories: structuredClone(state.categories),
      fixed_artists: structuredClone(state.generation.fixed_artists),
    };
    state.categories = [
      {
        ...state.categories[0],
        name: "치환 테스트",
        tags: ["artist:alpha beta", "artist:gamma delta"],
        disabled_tags: ["artist:gamma delta"],
        all_artists: true,
        underscore_spaces: false,
      },
    ];
    state.generation.fixed_artists = [];
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
    return before;
  });

  await page.reload();
  const nav = page.getByRole("navigation", { name: "주 메뉴" });
  await nav.getByRole("button", { name: "작가", exact: true }).click();
  const editor = page.locator(".artist-editor").first();
  const toggle = editor.getByLabel("공백을 언더바(_)로 치환");
  await expect(toggle).not.toBeChecked();

  // Turn ON: batch-converts existing tags and preserves disabled tag state.
  await toggle.check();
  await expect(editor.getByLabel("작가 태그 1", { exact: true })).toHaveValue(
    "artist:alpha_beta",
  );
  await expect(editor.getByLabel("작가 태그 2", { exact: true })).toHaveValue(
    "artist:gamma_delta",
  );
  await expect(
    editor.getByRole("switch", { name: "artist:gamma_delta 사용" }),
  ).not.toBeChecked();

  // Newly added tag while ON also replaces spaces with underscores.
  await editor.getByLabel("작가 태그 추가").fill("artist:new artist");
  await editor.getByRole("button", { name: "추가", exact: true }).click();
  await expect(editor.getByLabel("작가 태그 3", { exact: true })).toHaveValue(
    "artist:new_artist",
  );
  await expect(page.locator(".save-status")).toHaveText("자동 저장됨");

  // Reload keeps option ON and converted tags.
  await page.reload();
  await nav.getByRole("button", { name: "작가", exact: true }).click();
  await expect(toggle).toBeChecked();
  await expect(editor.getByLabel("작가 태그 1", { exact: true })).toHaveValue(
    "artist:alpha_beta",
  );

  // Turn OFF and manually mix space + underscore via "텍스트로 편집".
  await toggle.uncheck();
  await editor
    .getByRole("button", { name: "텍스트로 편집", exact: true })
    .click();
  await editor
    .getByRole("textbox", { name: "작가 태그", exact: true })
    .fill("artist:alpha beta\nartist:gamma_delta");
  await editor
    .getByRole("button", { name: "목록으로 보기", exact: true })
    .click();
  await expect(page.locator(".save-status")).toHaveText("자동 저장됨");

  await page.reload();
  await nav.getByRole("button", { name: "작가", exact: true }).click();
  await expect(toggle).not.toBeChecked();
  await expect(editor.getByLabel("작가 태그 1", { exact: true })).toHaveValue(
    "artist:alpha beta",
  );
  await expect(editor.getByLabel("작가 태그 2", { exact: true })).toHaveValue(
    "artist:gamma_delta",
  );

  // Verify preview includes exact user-specified tags.
  await nav.getByRole("button", { name: "작업실", exact: true }).click();
  await page
    .getByRole("button", { name: "프롬프트 미리보기", exact: true })
    .click();
  const preview = await page
    .locator(".modal .prompt-text")
    .first()
    .textContent();
  expect(preview).toContain("artist:alpha beta");
  expect(preview).not.toContain("artist:alpha_beta");
  await page.getByRole("button", { name: "미리보기 닫기" }).click();

  await page.evaluate(async (before) => {
    const headers = {
      "Content-Type": "application/json",
      "X-NAI-ACLAB-Token": (window as any).__NAI_ACLAB_TOKEN__,
    };
    const { state } = await (await fetch("/api/state", { headers })).json();
    state.categories = before.categories;
    state.generation.fixed_artists = before.fixed_artists;
    await fetch("/api/state", {
      method: "POST",
      headers,
      body: JSON.stringify({ state }),
    });
  }, original);
});
