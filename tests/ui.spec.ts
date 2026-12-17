import { expect, test } from "@playwright/test";

test("Hugo publishes the article and its stylesheets", async ({ request }) => {
  const response = await request.get("/sample/");
  await expect(response).toBeOK();
  const html = await response.text();
  expect(html).toMatch(/<h1\b[^>]*>\s*Sample article\s*<\/h1>/);

  for (const path of ["/css/main.min.css", "/css/style.min.css"]) {
    expect(html).toContain(`href="${path}"`);
    const stylesheet = await request.get(path);
    await expect(stylesheet).toBeOK();
    expect(await stylesheet.text()).not.toBe("");
  }
});

test("image shortcode respects the optimisation setting", async ({ page }) => {
  await page.goto("/images/");
  await expect(page.getByAltText("Inherited")).toHaveAttribute("srcset", /.+/);
  expect(await page.getByAltText("Disabled").getAttribute("srcset")).toBeNull();
  await expect(page.getByAltText("Enabled")).toHaveAttribute("srcset", /.+/);
});

test("mobile navigation opens, closes, and reaches the article", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const toggle = page.locator("#menu-toggle-mobile");
  const articleLink = page.locator("#menu-mobile").getByRole("link", {
    name: "Sample article",
    includeHidden: true,
  });

  await expect(articleLink).toBeHidden();
  await toggle.click();
  await expect(articleLink).toBeVisible();
  await toggle.click();
  await expect(articleLink).toBeHidden();
  await toggle.click();
  await articleLink.click();
  await expect(page).toHaveURL("/sample/");
  await expect(page.getByRole("heading", { name: "Sample article", level: 1 })).toBeVisible();
});

test("the dark theme applies and survives a reload", async ({ page }) => {
  await page.goto("/sample/");
  const root = page.locator("html");
  const body = page.locator("body");
  const switchTheme = page.getByRole("button", { name: "Switch Theme" });

  await expect(root).toHaveCSS("color-scheme", "light");
  await expect(body).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await switchTheme.click();
  await expect(root).toHaveCSS("color-scheme", "dark");
  await expect(body).toHaveCSS("background-color", "rgb(13, 17, 23)");
  await expect(page.locator(".code-block > div").first()).toHaveCSS("background-color", "rgb(17, 34, 51)");
  await expect(page.locator("thead").filter({ has: page.getByRole("columnheader", { name: "Key" }) }))
    .toHaveCSS("background-color", "rgb(17, 34, 51)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#112233");
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(13, 17, 23)");
});

test("the site can override the article heading style", async ({ page }) => {
  await page.goto("/sample/");
  await expect(page.getByRole("heading", { name: "Sample article", level: 1 }))
    .toHaveCSS("text-decoration-line", "underline");
});

test("the style shortcode applies nested rules only to its content", async ({ page }) => {
  await page.goto("/sample/");
  await expect(page.getByText("Scoped text", { exact: true })).toHaveCSS("color", "rgb(1, 2, 3)");
  await expect(page.getByText("Unscoped text", { exact: true })).not.toHaveCSS("color", "rgb(1, 2, 3)");
});

test("Hugo publishes CSS for enabled integrations", async ({ request }) => {
  const page = await request.get("/integrations/");
  await expect(page).toBeOK();
  const html = await page.text();
  expect(html).toMatch(/https:\/\/cdn\.jsdelivr\.net\/npm\/emoji-datasource-google@[\d.]+\/img\/google\/64\//);
  expect((await request.get("/lib/emoji-datasource-google/1f600.png")).status()).toBe(404);

  const styles = {
    "/lib/aplayer/dark.min.css": "var(--bgColor-surface)",
    "/lib/valine/valine.min.css": "var(--bgColor-default)",
  };
  for (const [path, token] of Object.entries(styles)) {
    expect(html).toContain(`href="${path}"`);
    const stylesheet = await request.get(path);
    await expect(stylesheet).toBeOK();
    expect(await stylesheet.text()).toContain(token);
  }
});

test("the site serves icons, Mermaid and MathJax without a CDN", async ({ page }) => {
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1"
    ? route.continue() : route.abort());
  await page.goto("/components/");
  await expect(page.locator(".mermaid svg")).toBeVisible();
  await expect(page.locator("mjx-container mjx-msup")).toBeVisible();
  await expect(page.locator("article svg.icon path").first()).toBeAttached();
});

test("desktop and mobile language selectors open the translated page", async ({ page }) => {
  await page.goto("/sample/");
  await page.locator("#language-select-desktop").selectOption({ label: "Français" });
  await expect(page).toHaveURL("/fr/sample/");
  await expect(page.getByRole("heading", { name: "Article exemple" })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#menu-toggle-mobile").click();
  await page.locator("#language-select-mobile").selectOption({ label: "English" });
  await expect(page).toHaveURL("/sample/");
});

test("desktop search loads on demand and opens an anchored result with the keyboard", async ({ page }) => {
  const searchRequests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.includes("/_search/")) searchRequests.push(request.url());
  });
  await page.goto("/");
  expect(await page.pageErrors()).toEqual([]);
  expect(searchRequests).toEqual([]);

  const input = page.locator("#search-input-desktop");
  await expect(input).toHaveCSS("width", "40px");
  await page.keyboard.press("Control+k");
  await expect(input).toBeFocused();
  await expect(input).toHaveCSS("width", "384px");

  await input.fill("Zebra");
  const dropdown = page.locator("#search-dropdown-desktop");
  const result = dropdown.locator('a[href="/sample/#fixture-details"]');
  await expect(result).toBeVisible();
  await expect(result.locator(".suggestion-title")).toHaveCSS("font-weight", "700");
  await expect(dropdown).toHaveCSS("background-color", "rgb(255, 255, 255)");
  expect(searchRequests.some((url) => url.endsWith("/_search/client.js"))).toBe(true);

  await input.press("ArrowDown");
  await expect(result).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute("aria-activedescendant", "search-option-desktop-0");
  await input.press("Enter");
  await expect(page).toHaveURL("/sample/#fixture-details");
  await expect(page.getByRole("heading", { name: "Fixture details", level: 2 })).toBeVisible();
});

test("search excludes configured content and clears the dropdown on Escape", async ({ page }) => {
  await page.goto("/excluded/");
  await expect(page.getByRole("heading", { name: "Excluded search fixture" })).toBeVisible();
  const toggle = page.locator("#search-toggle-desktop");
  await toggle.click();
  const input = page.locator("#search-input-desktop");
  await input.fill("Silverbirch");
  await expect(page.locator("#search-status-desktop")).toBeVisible();
  await expect(page.locator("#search-list-desktop").getByRole("option")).toHaveCount(0);
  await input.press("Escape");
  await expect(page.locator("#search-dropdown-desktop")).toBeHidden();
  await expect(toggle).toBeFocused();
});

test("mobile search uses the Simplified Chinese index", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/zh-cn/");
  await page.locator("#menu-toggle-mobile").click();
  const input = page.locator("#search-input-mobile");
  await expect(input).toHaveAttribute("data-search-client", "/zh-cn/_search/client.js");
  await input.fill("量子灯塔");
  const result = page.locator('#search-dropdown-mobile a[href="/zh-cn/sample/#optics"]');
  await expect(result).toBeVisible();
  await result.click();
  await expect(page).toHaveURL("/zh-cn/sample/#optics");
});

test("mobile search hides menu items until cancelled", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menuToggle = page.locator("#menu-toggle-mobile");
  const menuLink = page.locator("#menu-mobile").getByRole("link", { name: "Sample article" });
  await menuToggle.click();
  await expect(menuLink).toBeVisible();

  await page.locator("#search-input-mobile").click();
  await expect(menuLink).toBeHidden();
  await page.locator("#search-cancel-mobile").click();
  await menuToggle.click();
  await expect(menuLink).toBeVisible();
});

test("the mobile article uses its full column and the desktop sidebar has room", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sample/");
  const article = page.locator("article.page");
  const staticToc = page.locator("#toc-static");
  const sidebar = page.locator("#toc-auto");

  await expect(staticToc).toBeVisible();
  await expect(sidebar).toBeHidden();
  const columnWidth = await page.locator("main").evaluate((main) => getComputedStyle(main).width);
  await expect(article).toHaveCSS("width", columnWidth);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.reload();
  await expect(sidebar).toBeVisible();
  await expect(staticToc).toBeHidden();
  const articleBox = await article.boundingBox();
  const sidebarBox = await sidebar.boundingBox();
  expect(articleBox!.x + articleBox!.width).toBeLessThan(sidebarBox!.x);
});

test("the code block collapses and copies its source", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/sample/");
  const block = page.locator(".code-block");
  const code = block.locator("pre code");
  const toggle = block.locator(".code-block-button");
  const copy = block.getByTitle("Copy code");

  await expect(code).toHaveCSS("max-height", "0px");
  await expect(copy).toBeHidden();

  await toggle.click();
  await copy.click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toContain('const theme = "DoIt";');
  await toggle.click();
  await expect(code).toHaveCSS("max-height", "0px");
  await expect(copy).toBeHidden();
});

test("admonitions collapse and reopen without losing their content", async ({ page }) => {
  await page.goto("/sample/");
  const note = page.locator(".admonition").filter({ hasText: "Fixture note" });
  const title = note.getByText("Fixture note", { exact: true });
  const content = note.locator(".details-content");

  await expect(note).toHaveCSS("border-left-color", "rgb(68, 138, 255)");
  await expect(content).not.toHaveCSS("max-height", "0px");
  await title.click();
  await expect(content).toHaveCSS("max-height", "0px");
  await title.click();
  await expect(content).not.toHaveCSS("max-height", "0px");
  await expect(content.getByText("formatted text")).toBeVisible();
});

test("tabs start on the configured panel and switch with the keyboard", async ({ page }) => {
  await page.goto("/components/");
  const overview = page.getByRole("tab", { name: "Overview" });
  const details = page.getByRole("tab", { name: "Details" });

  await expect(details).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Details" })).toContainText("The details panel.");
  await expect(page.getByText("The overview panel.")).toBeHidden();

  await details.focus();
  await details.press("ArrowLeft");
  await expect(overview).toBeFocused();
  await expect(overview).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("The details panel.")).toBeHidden();
});

test("Markdown table headers sort the visible rows in both directions", async ({ page }) => {
  await page.goto("/sample/");
  const heading = page.getByRole("columnheader", { name: "Key" });
  const table = page.getByRole("table").filter({ has: heading });
  const names = table.locator("tbody tr td:first-child");

  await expect(names).toHaveText(["Zebra", "Theme"]);
  await heading.click();
  await expect(heading).toHaveAttribute("aria-sort", "ascending");
  await expect(names).toHaveText(["Theme", "Zebra"]);
  await heading.click();
  await expect(heading).toHaveAttribute("aria-sort", "descending");
  await expect(names).toHaveText(["Zebra", "Theme"]);
});

test("desktop table-of-contents links jump to the matching heading", async ({ page }) => {
  await page.goto("/sample/");
  const sidebar = page.locator("#toc-auto");
  await sidebar.getByRole("link", { name: "Fixture details" }).click();
  await expect(page).toHaveURL("/sample/#fixture-details");
  await expect(page.getByRole("heading", { name: "Fixture details" })).toBeInViewport();
});

test("home pagination shows the next set of posts and marks the current page", async ({ page }) => {
  await page.goto("/");
  const summaries = page.locator("main article.summary");
  await expect(summaries.getByRole("heading", { name: "Sample article" })).toBeVisible();
  await expect(summaries.getByRole("heading", { name: "Component examples" })).toHaveCount(0);

  const pagination = page.locator(".pagination");
  await pagination.getByRole("link", { name: "2", exact: true }).click();
  await expect(page).toHaveURL("/page/2/");
  await expect(pagination.locator(".active")).toHaveText("2");
  await expect(summaries.getByRole("heading", { name: "Component examples" })).toBeVisible();
  await expect(summaries.getByRole("heading", { name: "Sample article" })).toHaveCount(0);
});

test("a post tag opens an archive of posts with that tag", async ({ page }) => {
  await page.goto("/sample/");
  await page.locator("#post-footer").getByRole("link", { name: "Fixture tag" }).click();
  await expect(page).toHaveURL("/tags/fixture-tag/");
  const archive = page.locator("main .archive");
  await expect(archive.getByRole("link", { name: "Sample article" })).toBeVisible();
  await expect(archive.getByRole("link", { name: "Component examples" })).toBeVisible();
});

test("recently updated posts use the same layout as the archive", async ({ page }) => {
  await page.goto("/posts/");
  const archive = page.locator("main .archive");
  const heading = archive.getByRole("heading", { name: "Recently Updated", exact: true });
  const updatedRow = archive.locator(".archive-item").filter({ hasText: "2025-01-08" });
  const datedRow = archive.locator(".archive-item").filter({ hasText: "01-02" });

  await expect(heading).toBeVisible();
  await expect(heading).toHaveCSS("margin-top", "24px");
  await expect(updatedRow).toHaveCSS("display", "flex");
  await expect(updatedRow).toHaveCSS("justify-content", "space-between");
  await expect(updatedRow.locator(".archive-item-date")).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(updatedRow.locator(".archive-item-date")).toHaveCSS("text-align", "right");
  await expect(datedRow.getByRole("link", { name: "Revised article" })).toBeVisible();
  await updatedRow.getByRole("link", { name: "Revised article" }).click();
  await expect(page).toHaveURL("/posts/revised/");
});
