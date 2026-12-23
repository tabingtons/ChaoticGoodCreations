import TelemetryDeck from "@telemetrydeck/sdk";

const APP_ID = "C3D89652-51B1-44C3-9D3A-1B99E66B1E12";

// App Store IDs whose links count as App Store clicks. Kip's page also counts
// any App Store link on it, so nothing here needs changing when Kip launches.
const APP_STORE_IDS = {
  "6760719322": "keepsake",
  "6837875183": "glanta"
};


// ------------------------------------------------------------
// Anonymous session identity
// ------------------------------------------------------------

function getSessionUserID() {
  const storageKey = "keepsakeTelemetrySessionID";

  let userID = sessionStorage.getItem(storageKey);

  if (!userID) {
    userID = crypto.randomUUID();
    sessionStorage.setItem(storageKey, userID);
  }

  return userID;
}


// ------------------------------------------------------------
// Initialise TelemetryDeck
// ------------------------------------------------------------

const td = new TelemetryDeck({
  appID: APP_ID,
  clientUser: getSessionUserID()
});


// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

// Which app the page belongs to, so one website app can report on each of them
function getPageApp() {
  const match = window.location.pathname.match(/^\/(glanta|kip)(\/|$)/);

  return match ? match[1] : "keepsake";
}


function getPageSource() {
  const path = window.location.pathname;

  if (getPageApp() !== "keepsake") {
    return path.includes("/press") ? "presskit" : "homepage";
  }

  if (path.includes("/journal/articles/")) {
    return "article";
  }

  if (path.includes("/journal/")) {
    return "journal";
  }

  if (path.includes("/presskit/")) {
    return "presskit";
  }

  if (path === "/friends/" || path.startsWith("/friends/")) {
    return "friends";
  }

  if (path === "/keepsake/" || path.startsWith("/keepsake/")) {
    return "homepage";
  }

  return "other";
}


function getArticleSlug() {
  const match = window.location.pathname.match(
    /\/journal\/articles\/([^/]+)\/?/
  );

  return match ? match[1] : null;
}


// The app an App Store link points to, or null if it isn't one we count
function getAppStoreLinkApp(link) {
  try {
    const url = new URL(link.href);
    const match = url.pathname.match(/\/id(\d+)$/);

    if (url.hostname !== "apps.apple.com" || !match) {
      return null;
    }

    return APP_STORE_IDS[match[1]] || (getPageApp() === "kip" ? "kip" : null);
  } catch {
    return null;
  }
}


// ------------------------------------------------------------
// Visit attribution (how the visitor arrived)
//
// Stored for the browser session only, and sent as plain campaign
// values. No personal data: UTM values that we set ourselves, and the
// referring site's hostname only (never the full URL).
// ------------------------------------------------------------

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content"];

function getAttribution() {
  const storageKey = "keepsakeAttribution";

  try {
    const stored = sessionStorage.getItem(storageKey);

    if (stored) {
      return JSON.parse(stored);
    }
  } catch {
    // Fall through and rebuild
  }

  const attribution = {};
  const query = new URLSearchParams(window.location.search);

  UTM_KEYS.forEach(key => {
    const value = query.get(key);

    if (value) {
      attribution[key] = value.slice(0, 60);
    }
  });

  try {
    if (document.referrer) {
      const referrerHost = new URL(document.referrer).hostname;

      if (referrerHost && referrerHost !== window.location.hostname) {
        attribution.referrer = referrerHost.replace(/^www\./, "");
      }
    }
  } catch {
    // Ignore malformed referrers
  }

  attribution.landing = window.location.pathname;

  try {
    sessionStorage.setItem(storageKey, JSON.stringify(attribution));
  } catch {
    // Session storage unavailable; the values still apply to this page
  }

  return attribution;
}


function baseParameters() {
  const parameters = {
    app: getPageApp(),
    source: getPageSource(),
    path: window.location.pathname,
    ...getAttribution()
  };

  const article = getArticleSlug();

  if (article) {
    parameters.article = article;
  }

  return parameters;
}


function sendSignal(type, extra = {}) {
  try {
    return td.signal(type, { ...baseParameters(), ...extra });
  } catch (error) {
    console.warn(`TelemetryDeck ${type} failed:`, error);
    return Promise.resolve();
  }
}


// ------------------------------------------------------------
// Click tracking that waits briefly for the signal before leaving
// the page (so same-tab navigation does not cancel it)
// ------------------------------------------------------------

async function trackThenNavigate(link, type, extra) {
  try {
    await Promise.race([
      sendSignal(type, extra),
      new Promise(resolve => setTimeout(resolve, 600))
    ]);
  } catch (error) {
    console.warn(`TelemetryDeck ${type} failed:`, error);
  }

  window.location.href = link.href;
}


function isModifiedClick(event, link) {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    link.target === "_blank"
  );
}


// ------------------------------------------------------------
// Click handling (delegated, so it also covers header and footer
// content that is loaded after the page)
// ------------------------------------------------------------

function journalDestination(link) {
  try {
    const url = new URL(link.href);
    const match = url.pathname.match(/\/journal\/articles\/([^/]+)\/?/);

    return match ? match[1] : "index";
  } catch {
    return "unknown";
  }
}


function isJournalLink(link) {
  try {
    return new URL(link.href).pathname.startsWith("/keepsake/journal");
  } catch {
    return false;
  }
}


document.addEventListener("click", event => {

  const link = event.target.closest("a[href]");

  if (!link) {
    return;
  }

  // Friends of Keepsake
  if (link.dataset.friend) {
    td.signal("Website.friend.click", {
      friend: link.dataset.friend,
      destination: link.dataset.destination || "unknown",
      source: getPageSource(),
      path: window.location.pathname
    });

    return;
  }

  // Social links
  if (link.dataset.social) {
    sendSignal("Website.social.click", {
      network: link.dataset.social
    });

    return;
  }

  // App Store links
  const linkApp = getAppStoreLinkApp(link);

  if (linkApp) {
    const extra = {
      app: linkApp,
      placement: link.dataset.placement || "unknown",
      ct: new URL(link.href).searchParams.get("ct") || "none"
    };

    // Preserve normal behaviour for modifier-clicks/new tabs
    if (isModifiedClick(event, link)) {
      sendSignal("Website.appStore.click", extra);
      return;
    }

    event.preventDefault();
    trackThenNavigate(link, "Website.appStore.click", extra);

    return;
  }

  // Journal links (navigation, cards, related articles)
  if (isJournalLink(link)) {
    const extra = {
      destination: journalDestination(link),
      placement: link.dataset.placement || "link"
    };

    if (isModifiedClick(event, link)) {
      sendSignal("Website.journal.click", extra);
      return;
    }

    event.preventDefault();
    trackThenNavigate(link, "Website.journal.click", extra);
  }

});


// ------------------------------------------------------------
// FAQ opens
// ------------------------------------------------------------

document.addEventListener("toggle", event => {

  const item = event.target;

  if (
    item instanceof HTMLDetailsElement &&
    item.open &&
    item.dataset.faq
  ) {
    sendSignal("Website.faq.open", {
      question: item.dataset.faq
    });
  }

}, true);


// ------------------------------------------------------------
// Pricing region changes (which regions visitors look at)
// ------------------------------------------------------------

document.addEventListener("change", event => {

  const select = event.target;

  if (select && select.id === "pricing-region-select") {
    sendSignal("Website.pricing.region", {
      region: select.value
    });
  }

});


// ------------------------------------------------------------
// Email sign-up outcomes (placement and result only; the email
// address is never sent to analytics)
// ------------------------------------------------------------

document.addEventListener("keepsake:email", event => {

  const detail = event.detail || {};

  sendSignal("Website.email.submit", {
    placement: detail.placement || "unknown",
    result: detail.result || "unknown"
  });

});
