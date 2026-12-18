// @ts-nocheck

import { test, expect } from './fixtures';

// rex-core passes a message it does not handle to the registered modules, newest first.
// A page must get the reply of a module that is not the newest one.
test('a page gets the reply of an earlier-registered module', async ({ serviceWorker, page, extensionId }) => {
  await serviceWorker.evaluate(() => {
    self.registerREXModule({
      setup: () => {},
      moduleName: () => 'rex-test-replier',
      handleMessage: (message, sender, sendResponse) => {
        if (message.messageType !== 'rexTestEcho') {
          return false
        }

        setTimeout(() => {
          sendResponse({ messageType: 'rexTestEcho', handler: 'rex-test-replier', outcome: 'success' })
        }, 100)

        return true
      }
    })

    self.registerREXModule({
      setup: () => {},
      moduleName: () => 'rex-test-bystander',
      handleMessage: () => false
    })
  })

  await page.goto(`chrome-extension://${extensionId}/index.html`)

  const reply = await page.evaluate(() => chrome.runtime.sendMessage({ messageType: 'rexTestEcho' }))

  expect(reply).toEqual([{ messageType: 'rexTestEcho', handler: 'rex-test-replier', outcome: 'success' }])
})
