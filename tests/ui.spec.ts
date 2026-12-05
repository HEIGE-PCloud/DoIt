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

test("desktop search expands and styles its results", async ({ page }) => {
  await page.goto("/");
  const input = page.locator("#search-input-desktop");
  await expect(input).toHaveCSS("width", "40px");
  await page.locator("#search-toggle-desktop").click();
  await expect(input).toHaveCSS("width", "384px");
  await expect(input).toHaveAttribute("role", "combobox");

  await input.fill("Sample article");
  const dropdown = page.locator("#search-dropdown-desktop");
  const result = dropdown.locator('a[href="/sample/#"]');
  await expect(result).toBeVisible();
  await expect(result.locator(".suggestion-title")).toHaveCSS("font-weight", "700");
  await expect(dropdown.locator(".dropdown-menu")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await result.click();
  await expect(page).toHaveURL(/\/sample\/#?$/);
  await expect(page.getByRole("heading", { name: "Sample article", level: 1 })).toBeVisible();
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
