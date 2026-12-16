/**
 * Expose a function to the page if it does not exist
 *
 * NOTE:
 * Rewrite it to 'upsertFunction' after updating Puppeteer to 20.6 or higher
 * using page.removeExposedFunction
 * https://pptr.dev/api/puppeteer.page.removeexposedfunction
 *
 * @param {object} page - Puppeteer Page instance
 * @param {string} name
 * @param {Function} fn
 */
async function exposeFunctionIfAbsent(page, name, fn) {
    const exist = await page.evaluate((name) => {
        return !!window[name];
    }, name);
    if (exist) {
        return;
    }
    await page.exposeFunction(name, fn);
}

let puppeteerPromise = null;

/**
 * Loads puppeteer (ESM) lazily with a dynamic import, so requiring the
 * library never triggers Node's ExperimentalWarning for require() of an
 * ES module. The same promise is shared by every caller, but a rejection
 * is never cached (panel A1-5): a transient import failure is retried by
 * the next caller instead of poisoning the process for its whole life.
 * @param {Function} [importModule] - Importer, injectable for tests
 * @returns {Promise<object>} The puppeteer default export
 */
function loadPuppeteer(importModule = () => import('puppeteer')) {
    if (!puppeteerPromise) {
        puppeteerPromise = importModule().then(
            (m) => m.default,
            (err) => {
                puppeteerPromise = null;
                throw err;
            },
        );
    }
    return puppeteerPromise;
}

module.exports = { exposeFunctionIfAbsent, loadPuppeteer };
