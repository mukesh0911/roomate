// Run against an empty local demo-nestmate project, with Vite in emulator
// mode and the callable server running. Only writes test fixtures. Never
// clear a shared database. Use fresh emulators between runs.
const assert = require("node:assert/strict");
const { createRequire } = require("node:module");
const { randomUUID } = require("node:crypto");
const { chromium } = require("@playwright/test");
const local = createRequire(require.resolve("../app/functions/package.json"));
const port = (value, fallback) => {
  const n = Number(value || fallback);
  assert.ok(Number.isInteger(n) && n > 0 && n < 65536);
  return String(n);
};
const vitePort = port(process.env.CONTACT_TEST_PORT, 3014);
const authPort = port(process.env.VITE_FIREBASE_AUTH_EMULATOR_PORT, 19080);
const firestorePort = port(process.env.VITE_FIRESTORE_EMULATOR_PORT, 18180);
const functionsPort = port(
  process.env.VITE_FIREBASE_FUNCTIONS_EMULATOR_PORT,
  19501,
);
process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:" + firestorePort;
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:" + authPort;
const { initializeApp, deleteApp } = local("firebase-admin/app");
const { getFirestore, FieldValue } = local("firebase-admin/firestore");
const projectId = "demo-nestmate";
const origin = "http://127.0.0.1:" + vitePort;
const run = randomUUID().slice(0, 8);
const listing = "home-" + run;
const names = ["Arun", "Bala", "Chitra", "Divya"];
const roles = ["team_up", "team_up", "have_room", "find_room"];

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  const app = initializeApp({ projectId });
  const db = getFirestore(app);
  const capture = async (tab, name) => {
    if (!process.env.EVIDENCE) return;
    await tab.evaluate(() => document.fonts.ready);
    await tab.screenshot({
      path: process.env.EVIDENCE + "/" + name + ".png",
      animations: "disabled",
    });
  };
  const start = performance.now();
  const pass = (label) =>
    console.log(
      "PASS",
      label,
      Math.round(performance.now() - start),
      "ms elapsed",
    );
  try {
    const source = await (await fetch(origin + "/src/lib/firebase.ts")).text();
    const modules = ["auth", "firestore"].map(
      (key) =>
        source.match(
          new RegExp('from "([^"]+/firebase_' + key + '[.]js[^"]*)"'),
        )[1],
    );
    const users = await Promise.all(
      names.map(async (name, i) => {
        const context = await browser.newContext({
          viewport: { width: i % 2 ? 390 : 1440, height: 900 },
          serviceWorkers: "block",
        });
        const page = await context.newPage();
        await context.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (
            url.hostname !== "127.0.0.1" ||
            ![vitePort, firestorePort, authPort, functionsPort].includes(
              url.port,
            )
          )
            return route.abort();
          return route.continue();
        });
        await page.goto(origin + "/@vite/client");
        const uid = await page.evaluate(
          async ({ modules, email, password }) => {
            const f = await import("/src/lib/firebase.ts");
            if (
              f.auth.app.options.projectId !== "demo-nestmate" ||
              !f.auth.emulatorConfig
            )
              throw Error("Local emulators required");
            const auth = await import(modules[0]);
            const fs = await import(modules[1]);
            const { user } = await auth.createUserWithEmailAndPassword(
              f.auth,
              email,
              password,
            );
            window.api = await import("/src/lib/nestmateBackend.ts");
            window.readDoc = async (path) =>
              (await fs.getDocFromServer(fs.doc(f.db, path))).data();
            window.alerts = [];
            window.watch = () =>
              api.subscribeLiveNotifications(user.uid, (list) => {
                window.alerts = list;
              });
            return user.uid;
          },
          {
            modules,
            email: name + "-" + run + "@example.test",
            password: randomUUID(),
          },
        );
        await db.doc("users/" + uid).set({
          name,
          city: "Chennai",
          localities: ["Adyar"],
          bio: "Looking for a quiet home",
          status: "active",
          role: i === 2 ? "owner" : "seeker",
          onboardingComplete: true,
          intentOnboardingComplete: true,
          isVerified: i === 2,
          budget: 16000,
          roommateDiscoveryEnabled: i !== 3,
          roommateDiscoveryConsentVersion: 1,
          ...(i <= 1
            ? {
                preferredRoomTypes: ["Private room"],
                occupancyPreference: "single",
                personalLifestyle: {
                  version: 1,
                  answers: {
                    diet: i ? "veg" : "nonveg",
                    smoking: "no",
                    drinking: "no",
                    sleep: "early",
                    cleanliness: "tidy",
                    guests: i ? "often" : "rarely",
                  },
                },
              }
            : {}),
          notificationPreferences: { emailAlerts: false },
          housingPreferences: {
            activeIntents: [roles[i]],
            preferredCities: ["Chennai"],
            preferredLocalities: ["Adyar"],
            budgetMax: 16000,
            ...(i === 2 ? { associatedListingId: listing } : {}),
          },
        });
        await page.evaluate(() => {
          watch();
        });
        return {
          page,
          uid,
          ui: async (path) => {
            const tab = await context.newPage();
            tab.on("pageerror", (error) =>
              console.error("UI exception", error.message),
            );
            tab.setDefaultTimeout(12000);
            await tab.goto(origin + path);
            return tab;
          },
          call: (fn, ...args) =>
            page.evaluate(
              ([fn, args]) =>
                api[fn](...args).catch((e) => {
                  throw Error(e.code + " " + e.message);
                }),
              [fn, args],
            ),
          read: (path) =>
            page.evaluate(
              (path) =>
                readDoc(path).catch((e) => {
                  throw Error(e.code);
                }),
              path,
            ),
          alert: async (id) => {
            await page.waitForFunction(
              (id) => alerts.some((a) => a.id === id),
              id,
              { timeout: 12000 },
            );
            return page.evaluate((id) => alerts.find((a) => a.id === id), id);
          },
        };
      }),
    );
    const [a, b, c, d] = users;
    assert.equal(new Set(users.map((u) => u.uid)).size, 4);
    pass("four isolated Firebase Auth sessions");
    await db.doc("listings/" + listing).set({
      ownerId: c.uid,
      title: "Adyar private room",
      city: "Chennai",
      locality: "Adyar",
      roomType: "Private room",
      monthlyRent: 12345,
      deposit: 15000,
      status: "active",
      publicationVersion: 2,
      contentApprovedVersion: "v1",
      ownerVerified: true,
      isLiveInRoom: true,
      lastConfirmedAt: FieldValue.serverTimestamp(),
    });
    const people = await a.call("fetchBoundedExploreRoommates", {
      currentUid: a.uid,
      city: "Chennai",
      pageSize: 48,
    });
    const find = (u) => people.roommates.find((p) => p.uid === u.uid);
    assert.ok(find(b)?.resolvedIntent.isTeamUpSeeker);
    assert.equal(find(c)?.associatedListingId, listing);
    assert.ok(!find(a) && !find(d));
    assert.equal((await d.call("fetchPlaceByIdBackend", listing)).rent, 12345);
    pass("roommate visibility, selected live-in home and rent");
    const request = () =>
      a.call("sendConnectionRequestBackend", b.uid, null, {
        note: "Shall we look together?",
      });
    const [team, inbox] = await Promise.all([
      a.ui("/roommates"),
      b.ui("/notifications"),
    ]);
    const button = team
      .locator("article[data-r]")
      .filter({ hasText: "Bala" })
      .locator("[data-conn]");
    await button.waitFor();
    await capture(team, "01-team");

    const mobileTeam = await b.ui("/roommates");
    await mobileTeam
      .locator("article[data-r]")
      .filter({ hasText: "Arun" })
      .waitFor();
    await capture(mobileTeam, "08-mobileteam");
    await mobileTeam
      .locator("article[data-r] .t")
      .filter({ hasText: "Arun" })
      .click();
    await mobileTeam.locator(".rd .rbar").waitFor();
    await capture(mobileTeam, "09-detail");
    assert.match(await mobileTeam.locator(".rd .rbar").innerText(), /90%/);
    await mobileTeam.close();
    const fitPage = await a.ui("/roommates");
    await fitPage.locator(".person-fit").first().click();
    await fitPage.locator("#nm-modal-score").waitFor();
    console.log(
      "Breakdown",
      await fitPage.locator("#nm-modal-score").innerText(),
    );
    await capture(fitPage, "11-breakdown");
    await fitPage.close();
    assert.equal((await button.innerText()).trim(), "Connect");
    await button.click();
    await team.locator("#contact-send").waitFor();
    assert.equal(
      (
        await db
          .collection("connections")
          .where("fromUserId", "==", a.uid)
          .get()
      ).size,
      0,
    );
    await team.locator("#contact-send").click();
    await b.page.waitForFunction(
      (uid) => alerts.some((n) => n.ty === "req" && n.fromUserId === uid),
      a.uid,
      { timeout: 10000 },
    );
    const id = await b.page.evaluate(
      (uid) =>
        alerts.find((n) => n.ty === "req" && n.fromUserId === uid).connectionId,
      a.uid,
    );
    assert.ok(id);
    assert.equal((await b.read("connections/" + id)).purpose, "look_together");
    pass("desktop Team Up button delivered a live request");
    assert.equal(await request(), id);
    assert.equal((await b.alert(id + "_pending")).fromUserId, a.uid);
    await assert.rejects(
      d.call("updateConnectionStatusBackend", id, "accepted"),
      /recipient|permission/i,
    );
    await inbox.locator("[data-na=Accepted]").waitFor();
    await capture(inbox, "02-request");
    const wide = await b.ui("/notifications");
    await wide.setViewportSize({ width: 1440, height: 900 });
    await wide.locator("[data-na=Accepted]").first().waitFor();
    await capture(wide, "10-wide");
    await wide.locator('[data-nfl="1"]').click();
    await wide.locator('[data-nfl="1"][aria-pressed=true]').waitFor();
    assert.equal(await wide.locator(".profile-note").count(), 0);
    await wide.close();
    await inbox
      .locator('[data-nt="' + id + '_pending"] [data-na=Accepted]')
      .click();
    const { roomId } = await a.alert(id + "_accepted");
    assert.equal(
      (await b.call("updateConnectionStatusBackend", id, "accepted")).roomId,
      roomId,
    );
    await Promise.all([team.close(), inbox.close()]);
    pass("mobile Accept button and repeated decision reuse one chat");
    assert.equal((await a.alert(id + "_accepted")).roomId, roomId);
    assert.ok(roomId);
    assert.equal((await b.read("notifications/" + id + "_pending")).read, true);
    pass("Team Up request, duplicate retry, recipient decision and two alerts");
    const room = "chatRooms/" + roomId;
    const send = (u, key, text) =>
      u.call("sendMessageBackend", roomId, text, "", key);
    await send(a, "first", "Hello Bala");
    await send(a, "first", "Hello Bala");
    await assert.rejects(
      a.call(
        "sendMessageBackend",
        roomId,
        "Hello Bala",
        "",
        "first",
        "tour_proposal",
      ),
      /retry does not match/,
    );
    const notice = roomId + "_first";
    assert.equal((await b.alert(notice)).roomId, roomId);
    assert.equal((await b.read(room)).unreadBy[b.uid], 1);
    assert.equal(
      (await b.read(room + "/messages/first")).content,
      "Hello Bala",
    );
    await send(a, "second", "Adyar?");
    assert.equal(
      await b.call("markConversationReadBackend", roomId, "first"),
      false,
    );
    assert.equal((await b.read(room)).unreadBy[b.uid], 2);
    assert.equal(
      await b.call("markConversationReadBackend", roomId, "second"),
      true,
    );
    await b.call("markVisibleAlertsReadBackend", [notice, roomId + "_second"]);
    assert.equal((await b.read(room)).unreadBy[b.uid], 0);
    assert.equal((await b.read("notifications/" + notice)).read, true);
    await send(b, "reply", "Yes");
    assert.equal((await a.alert(roomId + "_reply")).fromUserId, b.uid);
    pass(
      "two-way chat, retry deduplication, stale read protection and bell sync",
    );
    await assert.rejects(c.read(room + "/messages/first"), /permission/i);
    await assert.rejects(d.read("notifications/" + notice), /permission/i);
    pass("unrelated accounts denied access");
    const offerArgs = [
      b.uid,
      listing,
      { note: "Adyar room available", purpose: "room_offer" },
    ];
    await assert.rejects(c.call("sendContactRequest", ...offerArgs), /offer/i);
    const privacyOffers = await b.ui("/settings");
    await privacyOffers.click('[data-st="1"]');
    await privacyOffers.locator("[data-room-offers]").click();
    await privacyOffers
      .locator('[data-room-offers][aria-pressed="true"]')
      .waitFor();
    await privacyOffers.close();
    assert.equal((await b.read("users/" + b.uid)).acceptRoomOffers, true);
    await assert.rejects(a.call("sendContactRequest", ...offerArgs), /offer/i);
    const hostView = await c.ui("/roommates");
    const offerButton = hostView
      .locator("article[data-r]")
      .filter({ hasText: "Bala" })
      .locator("[data-conn]");
    try {
      await offerButton.waitFor({ timeout: 7000 });
      console.log("Offer action", await offerButton.innerText());
      await offerButton.click();
      await hostView.locator("#contact-home").selectOption(listing);
      await hostView.locator("#contact-send").click();
      await b.page.waitForFunction(
        (id) => alerts.some((n) => n.listingId === id && n.ty === "req"),
        listing,
        { timeout: 8000 },
      );
    } catch (err) {
      console.log(
        "Offer UI",
        (await hostView.locator("body").innerText()).slice(-350),
      );
      throw err;
    }
    await hostView.close();
    const offer = await c.call("sendContactRequest", ...offerArgs);
    assert.ok(offer.reused);
    assert.equal(
      (await b.read("connections/" + offer.connectionId)).purpose,
      "room_offer",
    );
    await b.call("updateUserProfileBackend", { acceptRoomOffers: false });
    await assert.rejects(
      b.call("updateConnectionStatusBackend", offer.connectionId, "accepted"),
      /offer/i,
    );
    await b.call("updateUserProfileBackend", { acceptRoomOffers: true });
    const offeredChat = await b.call(
      "updateConnectionStatusBackend",
      offer.connectionId,
      "accepted",
    );
    await b.call(
      "sendMessageBackend",
      offeredChat.roomId,
      "Interested in your room",
      "",
      "offerchat",
    );
    pass(
      "offer consent, host ownership, review, delivery, duplicate, revocation and acceptance",
    );
    const [home, host] = await Promise.all([
      d.ui("/explore?room=" + listing),
      c.ui("/notifications"),
    ]);
    await home
      .locator('[data-apply-place="' + listing + '"]:visible')
      .first()
      .click();
    await home.fill("#app-note", "Can I visit?");
    await capture(home, "03-apply");
    await home.click("[data-app-submit]");
    await c.page.waitForFunction(
      (id) => alerts.some((n) => n.listingId === id && n.ty === "app"),
      listing,
      { timeout: 12000 },
    );
    const application = await c.page.evaluate(
      (id) => alerts.find((n) => n.listingId === id && n.ty === "app"),
      listing,
    );
    assert.ok(application.roomId && application.applicationId);
    assert.notEqual(application.roomId, roomId);
    assert.equal(
      (await c.alert(application.applicationId + "_pending")).applicationId,
      application.applicationId,
    );
    await host.locator('[data-nt="' + application.id + '"]').click();
    const select = host.locator(
      '[data-app-act="selected"][data-app-id="' +
        application.applicationId +
        '"]',
    );
    await select.waitFor();
    await capture(host, "04-host");
    await select.click();
    await d.alert(application.applicationId + "_selected");
    assert.equal(
      (await d.read("chatRooms/" + application.roomId)).unlocked,
      true,
    );
    const tracking = await d.ui("/explore?room=" + listing);
    await tracking.locator("[data-review-app]:visible").first().click();
    await tracking
      .locator("#cfb")
      .getByText(/Status.*selected/i)
      .waitFor();
    assert.equal(
      (
        await db
          .collection("connections")
          .where("fromUserId", "==", d.uid)
          .get()
      ).size,
      0,
    );
    await Promise.all([tracking.close(), home.close(), host.close()]);
    assert.equal(
      (await c.read("notifications/" + application.applicationId + "_pending"))
        .read,
      true,
    );
    assert.equal(
      (await d.alert(application.applicationId + "_selected")).roomId,
      application.roomId,
    );
    await c.call(
      "sendMessageBackend",
      application.roomId,
      "Visit tomorrow?",
      "",
      "visit",
    );
    assert.equal(
      (await d.alert(application.roomId + "_visit")).fromUserId,
      c.uid,
    );
    for (const u of [a, b])
      assert.equal(
        await u.page.evaluate(
          (id) => alerts.some((n) => n.roomId === id),
          application.roomId,
        ),
        false,
      );
    pass(
      "application, host selection, separate chat and isolated notifications",
    );
    const other = await a.call("sendConnectionRequestBackend", c.uid, listing, {
      note: "Is your place available?",
    });
    await c.call("updateConnectionStatusBackend", other, "rejected");
    assert.equal((await a.alert(other + "_rejected")).fromUserId, c.uid);
    assert.equal(
      (await c.read("notifications/" + other + "_pending")).read,
      true,
    );
    pass("declined listing inquiry resolves only its own alert");
    for (const [id, monthlyRent] of [
      ["budget", 12000],
      ["higher", 22000],
      ["partial", 15000],
    ]) {
      await db
        .doc("listings/" + id + "-" + run)
        .set({
          ownerId: c.uid,
          title: id + " home",
          city: "Chennai",
          locality: "Adyar",
          roomType: "Private room",
          monthlyRent,
          deposit: 15000,
          status: "active",
          publicationVersion: 2,
          contentApprovedVersion: "v1",
          ownerVerified: true,
          isLiveInRoom: false,
          preferredGender: "Any",
          ...(id === "partial" ? {} : { occupancy: "single" }),
          lastConfirmedAt: FieldValue.serverTimestamp(),
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
    }
    const ownerPage = await c.ui("/explore?tab=rooms");
    const owned = ownerPage
      .locator("article[data-i]")
      .filter({ hasText: "budget home" });
    await owned.getByText("Your listing").waitFor();
    await owned.getByText("budget home", { exact: true }).click();
    await ownerPage.locator(".rd").waitFor();
    assert.equal(await ownerPage.locator(".rd .mh").count(), 0);
    await ownerPage.close();
    pass("owner card and details omit self-comparison");
    for (const member of [a, b]) {
      for (const route of ["/explore", "/explore?tab=rooms"]) {
        const tab = await member.ui(route);
        const badge = (t) =>
          tab
            .locator("article[data-i]")
            .filter({ hasText: t + " home" })
            .locator(".room-score");
        await badge("budget")
          .waitFor({ timeout: 6500 })
          .catch(async (e) => {
            console.log(await tab.locator("body").innerText());
            throw e;
          });
        const scores = await Promise.all(
          ["budget", "higher", "partial"].map((t) => badge(t).innerText()),
        );
        console.log("Room scores", scores);
        assert.deepEqual(scores, [
          "100% match",
          "69% match",
          "Limited match data",
        ]);
        await capture(
          tab,
          "room-" +
            (route.includes("?") ? "Rooms" : "All") +
            "-" +
            tab.viewportSize().width,
        );
        for (const t of ["higher", "partial"]) {
          await badge(t).click();
          await tab.waitForSelector("#nm-modal-score");
          assert.equal(
            await tab.innerText("#nm-modal-score"),
            t === "higher" ? "69%" : "100%",
          );
          assert.equal(
            await tab.locator("#nm-score-rules-text").isVisible(),
            false,
          );
          assert.equal(
            await tab.textContent("#nm-modal-score-label"),
            t === "higher" ? "Match" : "Estimate",
          );
          await tab.keyboard.press("Escape");
          await tab.waitForSelector("#nm-modal-score", {
            state: "hidden",
            timeout: 2000,
          });
        }
        await tab.close();
        pass("room cards and modal " + route + " " + tab.viewportSize().width);
      }
    }
  } finally {
    await browser.close();
    await deleteApp(app);
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
