import { expect, test as base } from "@playwright/test";

const jobs = [
  {
    id: 1,
    title: "Zebra Film",
    stage: "compact",
    target: { app: "radarr", media_id: 1 },
  },
  {
    id: 2,
    title: "Ámbar Film",
    stage: "review",
    target: { app: "radarr", media_id: 2 },
  },
  {
    id: 3,
    title: "Example Series",
    stage: "ready",
    target: { app: "sonarr", media_id: 3 },
  },
].map((job) => ({
  ...job,
  error_code: null,
  updated_at_ms: 1700000000000 + job.id,
}));

const test = base.extend<{
  upstream: {
    writes: { path: string; body: unknown }[];
    failDetail: boolean;
    grabStatus: null | "uncertain" | "confirmed";
  };
}>({
  upstream: [
    async ({ page, baseURL }, use) => {
      const state = {
        writes: [] as { path: string; body: unknown }[],
        failDetail: false,
        grabStatus: null as null | "uncertain" | "confirmed",
      };
      const unexpected: string[] = [];
      let policy = {
        max_compact_bytes: 4 * 1024 ** 3,
        min_seeders: 2,
        min_resolution: 720,
        max_resolution: 1080,
        radarr_profiles: null,
      };
      let stage = jobs[0].stage;
      await page.context().route("**/*", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        const method = request.method();
        if (url.origin === baseURL) {
          if (!path.startsWith("/api/") && method === "GET")
            return route.continue();
          if (method !== "GET")
            state.writes.push({ path, body: request.postDataJSON() });
          if (method === "PUT" && path === "/api/policy") {
            policy = request.postDataJSON();
            return route.fulfill({ json: policy });
          }
          if (method === "POST" && path === "/api/jobs") {
            stage = "ready";
            return route.fulfill({ json: { id: 1 } });
          }
          if (method === "POST" && path === "/api/jobs/1/cancel") {
            stage = "cancelled";
            return route.fulfill({ json: {} });
          }
          if (method === "POST" && path === "/api/jobs/1/reconcile") {
            state.grabStatus = "confirmed";
            return route.fulfill({ json: {} });
          }
          if (method === "GET") {
            switch (path) {
              case "/api/health":
                return route.fulfill({
                  json: { status: "ok", live_actions_enabled: true },
                });
              case "/api/policy":
                return route.fulfill({ json: policy });
              case "/api/profiles":
                return route.fulfill({
                  json: {
                    services: [
                      {
                        app: "radarr",
                        items: [
                          {
                            id: 11,
                            name: "Fixture Compact",
                            qualities: ["720p"],
                            min_format_score: 0,
                            upgrade_allowed: true,
                          },
                          {
                            id: 12,
                            name: "Fixture Final",
                            qualities: ["1080p"],
                            min_format_score: 0,
                            upgrade_allowed: true,
                          },
                        ],
                      },
                    ],
                  },
                });
              case "/api/library":
                return route.fulfill({
                  json: {
                    items: [{ app: "radarr", id: 1, title: jobs[0].title }],
                  },
                });
              case "/api/jobs":
                return route.fulfill({
                  json: {
                    items: [{ ...jobs[0], stage }, ...jobs.slice(1)],
                    execution_enabled: true,
                  },
                });
              case "/api/jobs/1":
                return state.failDetail
                  ? route.fulfill({
                      status: 503,
                      json: { error_message: "Synthetic refresh failed" },
                    })
                  : route.fulfill({
                      json: {
                        job: { ...jobs[0], stage },
                        execution_allowed: true,
                        events: [],
                        grab_effects: state.grabStatus
                          ? [{ stage: "compact", status: state.grabStatus }]
                          : [],
                        report: {
                          title: jobs[0].title,
                          profile_name: "Fixture Final",
                          initial_profile_name: "Fixture Compact",
                          compact_candidate_id: "fixture",
                          upgrade_candidate_id: null,
                          scope: null,
                          candidates: [
                            {
                              id: "fixture",
                              title: "Fixture release",
                              bytes: 4096,
                              seeds: 5,
                              quality: "720p",
                              format_score: 0,
                              reason: "",
                              native_approved: true,
                            },
                          ],
                        },
                      },
                    });
            }
          }
        }
        unexpected.push(`${method} ${url.origin}${path}`);
        await route.abort("blockedbyclient");
      });
      await use(state);
      expect(unexpected).toEqual([]);
    },
    { auto: true },
  ],
});

test("save profile defaults and analyze, inspect and safely cancel a plan", async ({
  page,
  upstream,
}) => {
  await page.goto("/#/settings");
  await expect(
    page.getByRole("heading", { name: "Download profiles" }),
  ).toBeVisible();
  const profiles = page.getByRole("group", { name: "Movies · Radarr" });
  await profiles.getByLabel("Initial profile · first copy").selectOption("11");
  await profiles
    .getByLabel("Final profile · upgrade target")
    .selectOption("12");
  await page.getByLabel("Maximum size (GiB)").fill("3");
  await page.getByRole("button", { name: "Save policy" }).click();
  await expect(page.getByText("Policy saved")).toBeVisible();
  await page.reload();
  await expect(profiles.getByLabel("Initial profile · first copy")).toHaveValue(
    "11",
  );
  await expect(
    profiles.getByLabel("Final profile · upgrade target"),
  ).toHaveValue("12");
  await expect(page.getByLabel("Maximum size (GiB)")).toHaveValue("3");

  await page.goto("/#/jobs");
  await page.getByLabel(/^Title/).selectOption("radarr:1");
  await page.getByRole("button", { name: "Analyze releases" }).click();
  await expect(page).toHaveURL(/#\/jobs\/1$/);
  await expect(page.getByRole("heading", { name: "Zebra Film" })).toBeVisible();
  await expect(
    page.getByText("Fixture release", { exact: true }),
  ).toBeVisible();

  const cancel = page.getByRole("button", {
    name: "Cancel and release control",
  });
  upstream.failDetail = true;
  await page.getByRole("button", { name: "Refresh plans" }).click();
  await expect(page.getByText(/Actions are disabled until/)).toBeVisible();
  await expect(cancel).toBeDisabled();
  await expect(page.getByRole("button", { name: "Start plan" })).toBeDisabled();
  expect(upstream.writes).toHaveLength(2);

  upstream.failDetail = false;
  await page.getByRole("button", { name: "Refresh plans" }).click();
  await expect(cancel).toBeEnabled();
  await cancel.click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(cancel).toBeDisabled();
  expect(upstream.writes).toEqual([
    {
      path: "/api/policy",
      body: expect.objectContaining({
        radarr_profiles: { initial_id: 11, final_id: 12 },
        max_compact_bytes: 3 * 1024 ** 3,
      }),
    },
    {
      path: "/api/jobs",
      body: { target: { app: "radarr", media_id: 1, episode_ids: [] } },
    },
    { path: "/api/jobs/1/cancel", body: {} },
  ]);
});

test.describe("mobile with blocked browser storage", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test("search, filter and sort history, then switch to Brazilian Portuguese", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      for (const name of ["localStorage", "sessionStorage"]) {
        Object.defineProperty(window, name, {
          get() {
            throw new DOMException("Storage is blocked", "SecurityError");
          },
        });
      }
    });
    await page.goto("/#/jobs");
    const rows = page.getByRole("table").getByRole("row");
    const titles = rows.locator("td:first-child");
    await expect(titles).toHaveText([
      "Example Series",
      "Ámbar Film",
      "Zebra Film",
    ]);
    await page.getByLabel(/^Application/).selectOption("radarr");
    await expect(titles).toHaveText(["Ámbar Film", "Zebra Film"]);
    await page.getByLabel("Sort plans").selectOption("oldest");
    await expect(titles).toHaveText(["Zebra Film", "Ámbar Film"]);
    await page.getByLabel(/^Status/).selectOption("attention");
    await expect(titles).toHaveText(["Ámbar Film"]);
    const search = page.getByRole("searchbox");
    await search.fill("missing");
    await expect(titles).toHaveCount(0);
    await search.fill("ambar");
    await expect(titles).toHaveText(["Ámbar Film"]);
    await page.getByLabel("Language").selectOption("pt-BR");
    await expect(
      page.getByRole("heading", { name: "Planos de execução" }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
    await expect(titles).toHaveText(["Ámbar Film"]);
  });
});

test("check an uncertain Arr request without resending it", async ({
  page,
  upstream,
}) => {
  upstream.grabStatus = "uncertain";
  await page.goto("/#/jobs/1");
  await expect(page.getByText(/Response uncertain/)).toBeVisible();
  const reanalyze = page.getByRole("button", {
    name: "Reanalyze with current defaults",
  });
  await page
    .getByRole("button", { name: "Cancel and release control" })
    .click();
  await expect(page.getByText("Cancelled", { exact: true })).toBeVisible();
  await expect(reanalyze).toBeDisabled();
  await page
    .getByRole("button", { name: "Check Arr queue and history" })
    .click();
  await expect(
    page.getByText(/Confirmed by Arr queue or history/),
  ).toBeVisible();
  await expect(reanalyze).toBeEnabled();
  expect(upstream.writes.map(({ path }) => path)).toEqual([
    "/api/jobs/1/cancel",
    "/api/jobs/1/reconcile",
  ]);
});
