import { 
  type REXMessage, 
  type REXMessageResponse, 
  type REXWaitForConfigurationMessage, 
  type REXWaitForConfigurationMessageResponse, 
  type REXUpdateConfigurationMessage,
  type REXSetIdentifierMessage,
  type REXGetIdentifierMessageResponse,
  type REXGetInstallTimestampMessageResponse,
  type REXFetchValueMessage,
  type REXFetchValueMessageResponse,
  type REXStoreValueMessage,
  type REXStoreValueMessageResponse,
  type REXSetContextMessage,
  type REXSetContextMessageResponse,
  type REXFetchContextMessageResponse,
  type REXLoadInitialConfigurationMessage,
  type REXLoadPageScriptMessage,
  type REXNoHandlerMessageResponse,
  type REXConfiguration,
  REXStackOperator,
} from './types.mjs'

import { hash, contextConfigurationUrl } from "./common.mjs"

export interface EventPayload {
  'name':string,
  [key: string]: unknown,
}

export interface REXConfigurationResponse {
  REXConfiguration:REXConfiguration
}

export interface REXIdentifierResponse {
  rexIdentifier:string
}

export class REXServiceWorkerModule {
  instantiationTarget:string

  constructor() {
    if (new.target === REXServiceWorkerModule) {
      throw new Error('Cannot be instantiated')
    }

    this.instantiationTarget = new.target.toString()
  }

  setup() {
    console.log(`TODO: Implement in ${this.instantiationTarget}...`)
  }

  logEvent(event:object) {
    if (event !== undefined) {
      // console.log('REXServiceWorkerModule: implement "logEvent" in subclass...')
    }
  }

  moduleName() {
    return 'REXServiceWorkerModule'
  }

  handleMessage(message:any, sender:any, sendResponse:(response:any) => void):boolean { // eslint-disable-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any
    return false
  }

  toString():string {
    return this.moduleName()
  }

  refreshConfiguration() {
    // Can be overridden by subclasses to activate latest configurations...
  }

  configurationDetails():any {// eslint-disable-line @typescript-eslint/no-explicit-any
    return {
      module_name: {
        enabled: 'Boolean, true if module is active, false otherwise.',
        other_params: 'Add JSON-serializable parameters to extend configuration.'
      }
    }
  }
}

const REX_DATABASE_VERSION = 1

const registeredExtensionModules:REXServiceWorkerModule[] = []

export function registerREXModule(rexModule:REXServiceWorkerModule) {
  if (!registeredExtensionModules.includes(rexModule)) {
    registeredExtensionModules.push(rexModule)

    rexModule.setup()
  }
}

// Resolves a configured configuration_url to a fetchable URL. A rex-config://
// URL points at a configuration bundled in the extension and is rewritten to a
// chrome-extension:// URL, allowing a fully local (serverless) setup with no
// remote fetch. Any other URL is treated as remote and has its <IDENTIFIER>
// token substituted as before.
function resolveConfigurationUrl(configUrlStr:string, identifier:string):string {
  if (configUrlStr.startsWith('rex-config://')) {
    const path = configUrlStr.replace('rex-config://', '').replace(/^\/+/, '')
    const resolved = chrome.runtime.getURL(path)

    console.log(`[rex-core] Using local bundled configuration: ${resolved}`)

    return resolved
  }

  return configUrlStr.replaceAll('<IDENTIFIER>', identifier)
}

const CONFIGURATION_CONTEXT_STORAGE_KEY = 'rexConfigurationContext'

let rexDatabase:IDBDatabase|null = null

const rexCorePlugin = { // TODO rename to "engine" or something...
  openExtensionWindow: () => {
    const optionsUrl = chrome.runtime.getURL('index.html')

    chrome.tabs.query({}, function (extensionTabs) {
      if (extensionTabs !== undefined) {
        for (const extensionTab of extensionTabs) {
          if (optionsUrl === extensionTab.url) {
            chrome.windows.remove(extensionTab.windowId)
          }
        }
      }
    })

    chrome.windows.create({
      height: 480,
      width: 640,
      type: 'panel',
      url: optionsUrl
    })
  },
  toString: () => {
    return 'REX Core Plugin'
  },
  setup: () => {
    console.log(`[rex-core] Running setup...`)

    chrome.runtime.onInstalled.addListener(function (details:object) { // eslint-disable-line @typescript-eslint/no-unused-vars
      // Record the install time once, the first time it is seen. Stored here so
      // every extension has it via the getInstallTimestamp message instead of each
      // study extension recording its own. Set-if-absent so updates/reloads
      // never overwrite the original install timestamp.
      rexCorePlugin.recordInstallTimestamp()

      rexCorePlugin.openExtensionWindow()
    })

    chrome.action.onClicked.addListener(function (tab) { // eslint-disable-line @typescript-eslint/no-unused-vars
      rexCorePlugin.openExtensionWindow()
    })

    chrome.tabs.onUpdated.addListener(function (tabId, changeInfo, tab) {
      if (tab.url !== undefined && (tab.url.startsWith('https://') || tab.url.startsWith('http://'))) {
        chrome.scripting.executeScript({
          target: {
            tabId: tabId,
            allFrames: false // TODO: Review whether this caused any unintended side-effects. Potentially move to configuration.
          },
          func: () => {
            // @ts-expect-error: rexClientScriptLoaded is not defined on the Window object
            if (self.rexClientScriptLoaded === undefined) {
              // @ts-expect-error: rexClientScriptLoaded is not defined on the Window object
              self.rexClientScriptLoaded = Date.now()

              chrome.runtime.sendMessage({
                messageType: 'loadPageScript'
              } as REXLoadPageScriptMessage).then((message) => {
                console.log(`[rex-core] Received message: ${message}`)
              })
            } else {
              // @ts-expect-error: rexClientScriptLoaded is not defined on the Window object
              console.log(`[rex-core] REX content script already loaded. Skipping. (${self.rexClientScriptLoaded})`)
            }
          }
        }, function (result) { // eslint-disable-line @typescript-eslint/no-unused-vars
          console.log('[rex-core] Initial content script sent.')
        })
      }
    })

    chrome.runtime.onMessage.addListener(rexCorePlugin.handleMessage)

    const request = indexedDB.open('rex_db', REX_DATABASE_VERSION)

    request.onerror = (event) => {
      console.error(`[rex-core] Unable to open REX database: ${event}`)
    }

    request.onsuccess = (event) => { // eslint-disable-line @typescript-eslint/no-unused-vars
      rexDatabase = request.result

      console.log(`[rex-core] Successfully opened REX database.`)
    }

    request.onupgradeneeded = (event) => {
      console.log(`[rex-core] Database upgrade required...`)
      // console.log(event)

      rexDatabase = request.result

      switch (event.oldVersion) {
        case 0: {
          const values = rexDatabase.createObjectStore('values')

          values.createIndex('key', 'key', { unique: true })
          values.createIndex('value', 'value', { unique: false })

          console.log(`[rex-core] Successfully upgraded the REX database.`)
        }
      }
    }
  },
  wakeMessages: [] as REXMessage[],
  wakeTimer: 0 as number,
  wakeLimit: 0 as number,
  wakeForMessage: (message:REXMessage) => {
    if (rexCorePlugin.wakeMessages.length === 0) {
      rexCorePlugin.wakeTimer = setInterval(() => {
        chrome.runtime.getPlatformInfo()

        // console.log(`[rex-core] Waiting for completions for: ${JSON.stringify(rexCorePlugin.wakeMessages, null, 2)}`)
      }, 15_000)

      rexCorePlugin.wakeLimit = setTimeout(() => {
        console.log(`[rex-core] Sleeping service worker timed out waiting for completions for: ${JSON.stringify(rexCorePlugin.wakeMessages, null, 2)}`)

        rexCorePlugin.sleepAll()
      }, 5 * 60_000)

      // console.log(`[rex-core] Wake timer and interval set for: ${JSON.stringify(message, null, 2)}`)
    }

    rexCorePlugin.wakeMessages.push(message)
  },
  sleepAll: () => {
    rexCorePlugin.wakeMessages = []

    clearInterval(rexCorePlugin.wakeTimer)
    rexCorePlugin.wakeTimer = 0

    clearTimeout(rexCorePlugin.wakeLimit)
    rexCorePlugin.wakeLimit = 0
  }, 
  sleepForMessage: (message:REXMessage) => {
    // console.log(`[rex-core] Sleeping for: ${JSON.stringify(message, null, 2)}`)

    if (rexCorePlugin.wakeMessages.includes(message)) {
      rexCorePlugin.wakeMessages.splice(rexCorePlugin.wakeMessages.indexOf(message), 1)
    }

    if (rexCorePlugin.wakeMessages.length === 0) {
      // console.log(`[rex-core] All messages responded to. Sleeping service worker.`)

      rexCorePlugin.sleepAll()
    }
  },
  handleMessage: (message:REXMessage, sender:chrome.runtime.MessageSender|null, sendResponse:(response:REXMessageResponse[]) => void):boolean => {
    rexCorePlugin.wakeForMessage(message)

    const originalSendResponse = sendResponse

    sendResponse = function(response:REXMessageResponse[]) {
      rexCorePlugin.sleepForMessage(message)

      // console.log(`[rex-core] Calling original sendResponse...`)

      originalSendResponse(response)
    }

    if (sender !== null && message.messageType === 'loadPageScript') {
      if (sender.tab !== undefined && sender.tab.id) {
        console.log('[rex-core] Loading content script...')

        const tabId:number = sender.tab.id

        chrome.scripting.executeScript({
          target: {
            tabId,
            allFrames: false // TODO: Review whether this caused any unintended side-effects. Potentially move to configuration.
          },
          files: ['/js/browser/bundle.js']
        }, function (result) { // eslint-disable-line @typescript-eslint/no-unused-vars
          sendResponse([{
            messageType: message.messageType,
            outcome: 'success',
            handler: 'rex-core',
          }])
        })
      } else {
        console.log('[rex-core] Unable to load content script.')
      }

      return true
    }

    if (message.messageType == 'loadInitialConfiguration') {
      const loadConfigMessage = message as REXLoadInitialConfigurationMessage

      rexCorePlugin.initializeConfiguration(loadConfigMessage.configuration)
        .then((response:string) => {
          if (response.toLowerCase().startsWith('error')) {
            sendResponse([{
              messageType: message.messageType,
              handler: 'rex-core',
              outcome: 'error',
              error: {
                message: response
              }
            }])
          } else {
            sendResponse([{
              messageType: message.messageType,
              handler: 'rex-core',
              outcome: 'success'
            }])
          }
        })
      return true
    }

    if (message.messageType == 'waitForConfiguration') {
      const configMessage = message as REXWaitForConfigurationMessage

      const start = Date.now()

      const checkConfig = () => {
        const now = Date.now()

        rexCorePlugin.fetchConfiguration()
          .then((configuration:REXConfiguration) => {
            if (configuration === undefined) {
              if (now - start < configMessage.timeoutMs) {
                self.setTimeout(checkConfig, 250)
              } else {
                const errorResponse: REXMessageResponse = {
                  messageType: message.messageType,
                  handler: 'rex-core',
                  outcome: 'timeout',
                  error: {
                    message: `Timeout exceeded: ${configMessage.timeoutMs}`
                  }
                }

                sendResponse([errorResponse])
              }
            } else {
              const configResponse: REXWaitForConfigurationMessageResponse = {
                messageType: 'waitForConfiguration',
                outcome: 'success',
                handler: 'rex-core',
                configuration
              }

              sendResponse([configResponse])
            }
          }).catch((err) => {
            const errorResponse: REXMessageResponse = {
              messageType: message.messageType,
              handler: 'rex-core',
              outcome: 'error',
              error: {
                message: `Error encountered: ${err}`,
                error: err,
              }
            }

            sendResponse([errorResponse])
          })
      }

      checkConfig()

      return true
    }

    if (message.messageType == 'updateConfiguration') {
      const updateMessage = message as REXUpdateConfigurationMessage

      rexCorePlugin.updateConfiguration(updateMessage.configuration)
        .then(() => {
          sendResponse([{
            messageType: message.messageType,
            handler: 'rex-core',
            outcome: 'success'
          }])
        })

      return true
    }

    if (message.messageType === 'setConfigurationContext') {
      const contextMessage = message as REXSetContextMessage

      rexCorePlugin.setConfigurationContext(contextMessage.context)
        .then((context:{ [key: string]: string }) => {
          const setResponse:REXSetContextMessageResponse = {
            messageType: contextMessage.messageType,
            outcome: 'success',
            handler: 'rex-core',
            context
          }

          sendResponse([setResponse])
        })

      return true
    }

    if (message.messageType === 'fetchConfigurationContext') {
      rexCorePlugin.fetchConfigurationContext()
        .then((context:{ [key: string]: string }) => {
          const setResponse:REXFetchContextMessageResponse = {
            messageType: 'fetchConfigurationContext',
            outcome: 'success',
            handler: 'rex-core',
            context
          }
          
          sendResponse([setResponse])
        })

      return true
    }

    if (message.messageType === 'refreshConfiguration') {
      rexCorePlugin.fetchConfiguration()
        .then((configuration:REXConfiguration) => {
          const configUrlStr = configuration['configuration_url'] as string

          chrome.storage.local.get(['rexIdentifier', CONFIGURATION_CONTEXT_STORAGE_KEY])
            .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
              const idResponse:REXIdentifierResponse = response as REXIdentifierResponse
              const identifier = idResponse.rexIdentifier
              const configurationContext = (response[CONFIGURATION_CONTEXT_STORAGE_KEY] as { [key: string]: string } | undefined) ?? {}

              const configUrl:URL = contextConfigurationUrl(resolveConfigurationUrl(configUrlStr, identifier), configurationContext, chrome.runtime.getURL('/'))

              fetch(configUrl)
                .then((response: Response) => {
                  if (response.ok) {
                    response.json().then((jsonData:REXConfiguration) => {
                      if (jsonData === null || jsonData === undefined) {
                        sendResponse([{
                          messageType: message.messageType,
                          handler: 'rex-core',
                          outcome: 'error',
                          error: {
                            message: `Null configuration retrieved from ${configUrl}.`
                          }
                        }])
                      } else {
                        rexCorePlugin.updateConfiguration(jsonData)
                          .then(() => {
                            for (const extensionModule of registeredExtensionModules) {
                              extensionModule.refreshConfiguration()
                            }

                            sendResponse([{
                              messageType: message.messageType,
                              handler: 'rex-core',
                              outcome: 'success'
                            }])
                          })
                      }
                    })
                  } else {
                    sendResponse([{
                      messageType: message.messageType,
                      handler: 'rex-core',
                      outcome: 'error',
                      error: {
                        message: `Received HTTP error code ${response.status} from  ${configUrl}.`
                      }
                    }])
                  }
                })
            })
      })

      return true
    }

    if (message.messageType === 'setIdentifier') {
      const setIdMessage = message as REXSetIdentifierMessage

      chrome.storage.local.set({
        rexIdentifier: setIdMessage.identifier
      }).then(() => {
        sendResponse([{
          messageType: message.messageType,
          handler: 'rex-core',
          outcome: 'success'
        }])
      }).catch((err) => {
        sendResponse([{
          messageType: message.messageType,
          handler: 'rex-core',
          outcome: 'error',
          error: {
            message: `Failed to set identifier: ${err}`,
            error: err
          }
        }])
      })

      return true
    }

    if (message.messageType == 'getIdentifier') {
      chrome.storage.local.get('rexIdentifier')
        .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          const idResponse:REXIdentifierResponse = response as REXIdentifierResponse

          const messageResponse:REXGetIdentifierMessageResponse = {
            messageType: 'getIdentifier',
            handler: 'rex-core',
            outcome: 'success',
            identifier: idResponse.rexIdentifier
          }

          if (messageResponse.identifier === undefined) {
            messageResponse.outcome = 'error'

            messageResponse.error = {
              message: 'REX identifier is undefined and has not yet been set.'
            }
          }
          
          sendResponse([messageResponse])
        })

      return true
    }

    if (message.messageType == 'getInstallTimestamp') {
      chrome.storage.local.get('rexInstallTimestamp')
        .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          if (response.rexInstallTimestamp) {
            const installTimeResponse:REXGetInstallTimestampMessageResponse = {
              messageType: 'getInstallTimestamp',
              handler: 'rex-core',
              outcome: 'success',
              installed: response.rexInstallTimestamp
            }

            sendResponse([installTimeResponse])
          } else {
            sendResponse([{
              messageType: message.messageType,
              handler: 'rex-core',
              outcome: 'error',
              error: {
                message: `Unable to retrieve install time. Value stored: ${response.rexInstallTimestamp}`
              }
            }])
          }
        })

      return true
    }

    if (message.messageType == 'openWindow') {
      rexCorePlugin.openExtensionWindow()

      sendResponse([{
        messageType: message.messageType,
        handler: 'rex-core',
        outcome: 'success',
      }])

      return true
    }

    if (message.messageType == 'fetchValue') {
      // Question: should this be made more general to support non-local key-value stores in the future, a la "logPersistentEvent"?
      const fetchMessage = message as REXFetchValueMessage

      if (rexDatabase !== null) {
        const index = rexDatabase.transaction(['values'], 'readonly')
          .objectStore('values')
          .index('key')

        const cursorRequest = index.openCursor(IDBKeyRange.only(fetchMessage.key));

        cursorRequest.onsuccess = event => {
          if (event.target !== null) {
            const cursor = (event.target as any)['result']// eslint-disable-line @typescript-eslint/no-explicit-any

            if (cursor) {
              const fetchResponse: REXFetchValueMessageResponse = {
                messageType: 'fetchValue',
                handler: 'rex-core',
                outcome: 'success',
                key: fetchMessage.key,
                value: cursor.value.value
              }

              sendResponse([fetchResponse])
            } else {
              sendResponse([{
                messageType: message.messageType,
                handler: 'rex-core',
                outcome: 'error',
                error: {
                  message: `Unable to locate item with key ${fetchMessage.key}`
                }
              }])
            }
          }
        }

        cursorRequest.onerror = event => {
          console.log(`[rex-core] Fetch error for ${fetchMessage.key}...`)
          console.log(event)

          sendResponse([{
            messageType: message.messageType,
            handler: 'rex-core',
            outcome: 'error',
            error: {
              message: `Error encountered fetching item with key ${fetchMessage.key}: ${event}`,
            }
          }])
        }
      } else {
        sendResponse([{
          messageType: message.messageType,
          handler: 'rex-core',
          outcome: 'error',
          error: {
            message: `Unable to open local database to fetch value for ${fetchMessage.key}.`,
          }
        }])
      }

      return true
    }

    if (message.messageType == 'storeValue') {
      const storeMessage = message as REXStoreValueMessage

      if (rexDatabase !== null) {
        const storeResponse: REXStoreValueMessageResponse = {
          messageType: storeMessage.messageType,
          handler: 'rex-core',
          outcome: 'success',
          key: storeMessage.key,
          value: storeMessage.value
        }

        const doInsert = () => {
          storeResponse.created = true

          const newValue = {
            key: storeMessage.key,
            value: storeMessage.value
          }

          if (rexDatabase !== null) {
            const objectStore = rexDatabase.transaction(['values'], 'readwrite').objectStore('values')

            const putRequest = objectStore.put(newValue, newValue.key)

            putRequest.onsuccess = function (putEvent) { // eslint-disable-line @typescript-eslint/no-unused-vars
              sendResponse([storeResponse])
            }

            putRequest.onerror = function (putEvent) {
              console.error(`[rex-core] Value NOT inserted successfully. ${newValue.key} = ${newValue.value}.`)
              console.error(putEvent)

              sendResponse([{
                messageType: message.messageType,
                handler: 'rex-core',
                outcome: 'error',
                error: {
                  message: `Encountered error storing ${storeMessage.key} = ${storeMessage.value}: ${putEvent}`
                }
              }])
            }
          } else {
            sendResponse([{
              messageType: message.messageType,
              handler: 'rex-core',
              outcome: 'error',
              error: {
                message: `Unable to open database to store ${storeMessage.key} = ${storeMessage.value}...`
              }
            }])
          }
        }

        const newValue = {
          key: storeMessage.key,
          value: storeMessage.value
        }

        const index = rexDatabase.transaction(['values'], 'readwrite')
          .objectStore('values')
          .index('key')

        const cursorRequest = index.openCursor(IDBKeyRange.only(storeMessage.key));

        cursorRequest.onsuccess = event => {
          if (event.target !== null) {
            const cursor = (event.target as any)['result']// eslint-disable-line @typescript-eslint/no-explicit-any

            if (cursor === null) {
              doInsert()
            } else {
              storeResponse.created = false

              const updateRequest = cursor.update(newValue)

              updateRequest.onsuccess = function (updateEvent:any) { // eslint-disable-line @typescript-eslint/no-unused-vars, @typescript-eslint/no-explicit-any
                sendResponse([storeResponse])
              }

              updateRequest.onerror = function (updateEvent:any) { // eslint-disable-line @typescript-eslint/no-explicit-any
                console.error(`[rex-core] Value NOT updated successfully. ${storeMessage.key} = ${newValue.value}.`)
                console.error(updateEvent)

                sendResponse([{
                  messageType: message.messageType,
                  handler: 'rex-core',
                  outcome: 'error',
                  error: {
                    message: `Encountered error updating ${storeMessage.key} = ${storeMessage.value}: ${updateEvent}`
                  }
                }])
              }
            }
          }
        }

        cursorRequest.onerror = event => {
          console.log(`[rex-core] Error opening cursor:`)
          console.log(event)

          doInsert()
        }
      } else {
        sendResponse([{
          messageType: message.messageType,
          handler: 'rex-core',
          outcome: 'error',
          error: {
            message: `Unable to open local database to store value for ${storeMessage.key}.`,
          }
        }])
      }

      return true
    }

    let handled:boolean = false
    
    const moduleResponses: REXMessageResponse[] = []

    const modules = new REXStackOperator<REXServiceWorkerModule>()

    modules.push(...registeredExtensionModules)

    modules.run((module:REXServiceWorkerModule) => {
      // TODO: Implement infrastructure here to resume if a module times out for some reason.
      return new Promise<void>((resolve) => {
        const moduleHandled:boolean = module.handleMessage(message, sender, (response:REXMessageResponse) => {
          moduleResponses.push(response)

          resolve()
        })

        if (moduleHandled) {
          handled = true
        } else { // Not expecting a sendResponse call
          resolve()
        }
      })
    }).then(() => {
      if (handled) { // Question: what to return when MULTIPLE modules return a response?
        sendResponse(moduleResponses)
      } else {
        const noHandlerResponse:REXNoHandlerMessageResponse = {
          messageType: message.messageType,
          handler: 'rex-core',
          outcome: 'no-handler',
        }

        sendResponse([noHandlerResponse])
      }
    })

    return true
  },
  initializeConfiguration: (configuration:REXConfiguration): Promise<string> => {
    return new Promise((resolve) => {
      chrome.storage.local.get('REXConfiguration')
        .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          const configResponse:REXConfigurationResponse = response as REXConfigurationResponse

          if ([null, undefined, ''].includes(configResponse.REXConfiguration as any) === false) { // eslint-disable-line @typescript-eslint/no-explicit-any
            resolve('Error: Configuration already initialized.')
          } else {
            chrome.storage.local.set({
              REXConfiguration: configuration
            }).then(() => {
              resolve('Success: Configuration initialized.')
            })
          }
        })
    })
  },
  updateConfiguration: (configuration:REXConfiguration): Promise<void> => {
    return new Promise((resolve) => {
      chrome.storage.local.set({
        REXConfiguration: configuration
      }).then(() => {
        // Configuration can change mid-worker-life without the
        // refreshConfiguration message (e.g. a lifecycle engine applying a
        // phase config). Modules that read configuration once at startup must
        // be told to re-read, or the new configuration sits inert in storage
        // until the next worker restart.
        for (const extensionModule of registeredExtensionModules) {
          extensionModule.refreshConfiguration()
        }

        // TODO: Can this fail?

        resolve()
      })
    })
  },
  fetchConfiguration: ():Promise<REXConfiguration> => {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get('REXConfiguration')
        .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          const idResponse:REXConfigurationResponse = response as REXConfigurationResponse
          resolve(idResponse.REXConfiguration)
        }).catch(() => {
          reject()
        })
    })
  },
  // An install timestamp recorded under the earlier key, rexInstallTime, is kept.
  recordInstallTimestamp: ():Promise<void> => {
    return chrome.storage.local.get(['rexInstallTimestamp', 'rexInstallTime'])
      .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        if (response.rexInstallTimestamp !== undefined) {
          return
        }

        return chrome.storage.local.set({ rexInstallTimestamp: response.rexInstallTime ?? Date.now() })
      })
  },
  generateHash: (cleartext:string, algorithm:string = 'SHA-256'): Promise<string> => {
    return hash(cleartext, algorithm)
  },
  fetchConfigurationContext: ():Promise<{ [key: string]: string }> => {
    return chrome.storage.local.get(CONFIGURATION_CONTEXT_STORAGE_KEY)
      .then((response:{ [name: string]: any; }) => { // eslint-disable-line @typescript-eslint/no-explicit-any
        const storedContext = response[CONFIGURATION_CONTEXT_STORAGE_KEY] as { [key: string]: string } | undefined

        return storedContext ?? {}
      })
  },
  setConfigurationContext: (context:{ [key: string]: string | null }):Promise<{ [key: string]: string }> => {
    return rexCorePlugin.fetchConfigurationContext()
      .then((currentContext) => {
        const updatedContext:{ [key: string]: string } = { ...currentContext }

        for (const key of Object.keys(context ?? {})) {
          const value = context[key]

          if (value === null || value === undefined) {
            delete updatedContext[key]
          } else if (typeof value === 'string') {
            updatedContext[key] = value
          }
        }

        return chrome.storage.local.set({ [CONFIGURATION_CONTEXT_STORAGE_KEY]: updatedContext })
          .then(() => updatedContext)
      })
  }
}

// rexCorePlugin.setup()

export default rexCorePlugin
