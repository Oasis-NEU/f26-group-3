import { expect, test } from "@playwright/test";
import { FRONTEND, insertMatch, pageAs, resetMatching, runDrop, sql } from "./helpers";

// Seeded students: Ana(1) Bo(2) cafe | Cy(3) Di(4) Ed(5) study | Fay(6) Gus(7) concert | Hal(8) london cafe.
test.beforeEach(() => resetMatching());

test("logged-out visitors are sent to /login", async ({ page }) => {
  await page.goto(`${FRONTEND}/quests`);
  await expect(page).toHaveURL(/\/login/);
});

test("no matches yet: friendly empty state", async ({ context }) => {
  const ana = await pageAs(context, 1);
  await ana.goto(`${FRONTEND}/quests`);
  await expect(ana.getByRole("heading", { name: "hey Ana 👋" })).toBeVisible();
  await expect(ana.getByText("no matches yet")).toBeVisible();
});

test("a drop shows Ana her cafe match, with contact details hidden", async ({ context }) => {
  // Cafe pair + study trio match. The concert pair doesn't: concerts need a shared concert.
  expect((await runDrop()).saved).toBe(2);
  const ana = await pageAs(context, 1);
  await ana.goto(`${FRONTEND}/quests`);
  const card = ana.getByRole("article", { name: "cafe hopping with Bo" });
  await expect(card).toBeVisible();
  await expect(card).not.toContainText("northeastern.edu");
  await expect(ana.getByRole("article")).toHaveCount(1);
});

test("pair: accept, wait, then both see each other's username and email", async ({ context }) => {
  insertMatch("cafe", [1, 2], null, "{fenway}");
  const ana = await pageAs(context, 1);
  const bo = await pageAs(context, 2);

  await ana.goto(`${FRONTEND}/quests`);
  const card = ana.getByRole("article", { name: "cafe hopping with Bo" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("2nd year · Boston");
  await expect(card).toContainText("fenway");
  await expect(card).not.toContainText("@user2");
  await expect(card).not.toContainText("northeastern.edu");

  await card.getByRole("button", { name: "accept" }).click();
  await expect(card).toContainText("waiting on Bo");
  await expect(card.getByRole("button", { name: "accept" })).toHaveCount(0);

  await bo.goto(`${FRONTEND}/quests`);
  const boCard = bo.getByRole("article", { name: "cafe hopping with Ana" });
  await expect(boCard).not.toContainText("northeastern.edu");
  await boCard.getByRole("button", { name: "accept" }).click();
  await expect(boCard).toContainText("you're matched");
  await expect(boCard).toContainText("@user1");
  await expect(boCard.getByRole("link", { name: "user1@northeastern.edu" })).toHaveAttribute("href", "mailto:user1@northeastern.edu");

  await ana.reload();
  await expect(card).toContainText("you're matched");
  await expect(card).toContainText("@user2");
});

test("skipping removes the quest for you and for the other person", async ({ context }) => {
  insertMatch("cafe", [1, 2]);
  const ana = await pageAs(context, 1);
  const bo = await pageAs(context, 2);
  await ana.goto(`${FRONTEND}/quests`);
  await bo.goto(`${FRONTEND}/quests`);

  await ana.getByRole("button", { name: "skip" }).click();
  await expect(ana.getByText("no matches yet")).toBeVisible();
  await bo.reload();
  await expect(bo.getByText("no matches yet")).toBeVisible();
});

test("answering a quest the other person already skipped shows a message and refreshes", async ({ context }) => {
  insertMatch("cafe", [1, 2]);
  const ana = await pageAs(context, 1);
  const bo = await pageAs(context, 2);
  await ana.goto(`${FRONTEND}/quests`);
  await bo.goto(`${FRONTEND}/quests`);
  await expect(bo.getByRole("button", { name: "accept" })).toBeVisible(); // Bo has loaded the quest

  await ana.getByRole("button", { name: "skip" }).click();
  await expect(ana.getByText("no matches yet")).toBeVisible();
  await bo.getByRole("button", { name: "accept" }).click(); // Bo's page is stale
  await expect(bo.getByText("no matches yet")).toBeVisible(); // reloaded after the 409
});

test("widened-year note is shown on the card", async ({ context }) => {
  insertMatch("cafe", [1, 2], "We widened your year range to find this match.");
  const ana = await pageAs(context, 1);
  await ana.goto(`${FRONTEND}/quests`);
  await expect(ana.getByText("We widened your year range to find this match.")).toBeVisible();
});

test("study group of 3: needs everyone before contact details appear", async ({ context }) => {
  insertMatch("study", [3, 4, 5], null, "{CS3500}");
  const [cy, di, ed] = [await pageAs(context, 3), await pageAs(context, 4), await pageAs(context, 5)];
  for (const [page, who] of [[cy, "Di and Ed"], [di, "Cy and Ed"]] as const) {
    await page.goto(`${FRONTEND}/quests`);
    const card = page.getByRole("article", { name: `study groups with ${who}` });
    await card.getByRole("button", { name: "accept" }).click();
    await expect(card).toContainText("waiting on");
    await expect(card).not.toContainText("northeastern.edu");
  }
  await ed.goto(`${FRONTEND}/quests`);
  const edCard = ed.getByRole("article", { name: "study groups with Cy and Di" });
  await expect(edCard).toContainText("CS3500");
  await edCard.getByRole("button", { name: "accept" }).click();
  await expect(edCard).toContainText("you're matched");
  await expect(edCard).toContainText("@user3");
  await expect(edCard).toContainText("@user4");
});

test("preferences: set times, who to meet and courses, save, and they persist", async ({ context }) => {
  const cy = await pageAs(context, 3);
  await cy.goto(`${FRONTEND}/profile`);
  await expect(cy.getByRole("heading", { name: "matching preferences" })).toBeVisible();

  await cy.getByRole("button", { name: "mon evening" }).click();
  await cy.getByRole("button", { name: "sat afternoon" }).click();
  await cy.getByRole("button", { name: "woman", exact: true }).click();
  await cy.getByRole("button", { name: "3rd", exact: true }).click();
  await cy.getByRole("button", { name: "small group (3–4)" }).click();

  await cy.getByLabel("course code").fill("computer science");
  await cy.getByRole("button", { name: "add", exact: true }).click();
  await expect(cy.getByText("course codes look like CS3500.")).toBeVisible();
  await cy.getByLabel("course code").fill("cs3500");
  await cy.getByLabel("course code").press("Enter");
  await expect(cy.getByRole("button", { name: "remove CS3500" })).toBeVisible();

  await cy.getByRole("button", { name: "save preferences" }).click();
  await expect(cy.getByText("saved ✓")).toBeVisible();

  await cy.reload();
  await expect(cy.getByRole("button", { name: "mon evening" })).toHaveAttribute("aria-pressed", "true");
  await expect(cy.getByRole("button", { name: "mon morning" })).toHaveAttribute("aria-pressed", "false");
  await expect(cy.getByRole("button", { name: "woman", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(cy.getByRole("button", { name: "small group (3–4)" })).toHaveAttribute("aria-pressed", "true");
  await expect(cy.getByRole("button", { name: "remove CS3500" })).toBeVisible();

  expect(sql("select string_agg(slot, ',' order by slot) from user_availability where user_id='00000000-0000-0000-0000-000000000003'")).toBe("mon:evening,sat:afternoon");
  expect(sql("select detail from user_interest_details where user_id='00000000-0000-0000-0000-000000000003'")).toBe("CS3500");
});

test("unpicking and saving removes a preference", async ({ context }) => {
  const ana = await pageAs(context, 1);
  await ana.goto(`${FRONTEND}/profile`);
  await ana.getByRole("button", { name: "tue morning" }).click();
  await ana.getByRole("button", { name: "save preferences" }).click();
  await expect(ana.getByText("saved ✓")).toBeVisible();
  await ana.getByRole("button", { name: "tue morning" }).click();
  await ana.getByRole("button", { name: "save preferences" }).click();
  await expect(ana.getByText("saved ✓")).toBeVisible();
  expect(sql("select count(*) from user_availability where user_id='00000000-0000-0000-0000-000000000001'")).toBe("0");
});

test("end to end: concert buddies match once both pick the same concert in the UI", async ({ context }) => {
  await runDrop();
  expect(sql("select count(*) from matches where category = 'concert'")).toBe("0");
  sql("truncate matches cascade");

  for (const n of [6, 7]) {
    const page = await pageAs(context, n);
    await page.goto(`${FRONTEND}/profile`);
    await page.getByRole("button", { name: "indie night" }).click();
    await expect(page.getByRole("button", { name: "indie night" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "save preferences" }).click();
    await expect(page.getByText("saved ✓")).toBeVisible();
  }

  expect((await runDrop()).saved).toBe(3);
  const fay = await pageAs(context, 6);
  await fay.goto(`${FRONTEND}/quests`);
  const card = fay.getByRole("article", { name: "concert buddies with Gus" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("indie-night");
});
