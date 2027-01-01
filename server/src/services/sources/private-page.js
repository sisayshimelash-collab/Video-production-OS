'use strict';

/**
 * Opens a page in the browser's in-memory (incognito) context.
 *
 * With request interception on, Chrome holds the first request of a normal page until that profile's network
 * files are on disk. On a slow or busy disk that took over 20 s, so page loads timed out and the recorders
 * silently dropped their clips. An in-memory context has no files to wait for.
 *
 * One context per browser, so cookies (e.g. a consent choice) carry over between pages. Closing the browser
 * closes it.
 */
const contexts = new WeakMap(); // browser -> Promise<BrowserContext>

async function newPrivatePage(browser) {
  if (!contexts.has(browser)) {
    const created = browser.createBrowserContext();
    contexts.set(browser, created);
    created.catch(() => contexts.delete(browser)); // a failed attempt must not stick
  }
  return (await contexts.get(browser)).newPage();
}

module.exports = { newPrivatePage };
