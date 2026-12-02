import { test, expect } from './fixtures.js';

test.describe('REX Core: Configuration Context', () => {
  test('Validate identifier verification applies the configuration context.', async ({ page, extensionId }) => {
    await page.waitForTimeout(2500);

    await page.goto(`chrome-extension://${extensionId}/index.html`);

    await expect(page).toHaveTitle(/REX Core Module Loading Test/);

    const requestedUrls = []
    
    page.on('request', (request) => {
      if (request.url().includes('validate-json.json')) {
        requestedUrls.push(request.url())
      }
    })

    const identifier = await page.evaluate(async () => {
      const before = await chrome.storage.local.get(['REXConfiguration', 'rexConfigurationContext'])

      const restore = () => {
        return chrome.storage.local.set({ REXConfiguration: before.REXConfiguration })
          .then(() => {
            if (before.rexConfigurationContext === undefined) {
              return chrome.storage.local.remove('rexConfigurationContext')
            }
            return chrome.storage.local.set({ rexConfigurationContext: before.rexConfigurationContext })
          })
      }

      return new Promise((testResolve) => {
        chrome.runtime.sendMessage({
          'messageType': 'setConfigurationContext',
          'context': { 'study': 'demo-study' }
        }, () => {
          const identifierModule = self.rexCorePlugin.fetchREXModule('REXCoreIdentifierExtensionModule')

          identifierModule.validateIdentifier('context-endpoint', 'http://localhost:3000/validate-json.json?id=<IDENTIFIER>')
            .then((identifier) => {
              restore().then(() => testResolve(identifier))
            })
            .catch((error) => {
              restore().then(() => testResolve(`error: ${error}`))
            })
        })
      })
    })

    expect(identifier).toEqual('context-endpoint')
    expect(requestedUrls.length).toBeGreaterThan(0)

    expect(requestedUrls[0]).toContain('study=demo-study')
    expect(requestedUrls[0]).toContain('id=context-endpoint')
  })
})
