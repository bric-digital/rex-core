import check from 'check-types'

import { Temporal, toTemporalInstant } from '@js-temporal/polyfill'

declare global {
  interface Date {
    toTemporalInstant(): Temporal.Instant;
  }
}

Date.prototype.toTemporalInstant = toTemporalInstant as unknown as typeof Date.prototype.toTemporalInstant

export class DateString {
  value:Temporal.Instant|null = null
  originalValue:string = ''

  constructor(value:any) { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (check.number(value)) {
      // ChatGPT (and others) emit epoch-seconds as floats with sub-millisecond
      // precision (e.g. 1777570208.089697). fromEpochMilliseconds requires an
      // integer, so route through nanoseconds to preserve microsecond precision.
      const nanos = BigInt(Math.round(value * 1e9))
      this.value = Temporal.Instant.fromEpochNanoseconds(nanos)
      this.originalValue = `number:${value}`
    } else if (check.date(value)) {
      const legacyDate = (value as Date)

      this.value = legacyDate.toTemporalInstant()
      this.originalValue = `date:${value}`
    } else {
      try {
        this.value = Temporal.Instant.from(value)
        this.originalValue = `other:${value}`
      } catch {
        console.log(`[rex-core / DateString] Unable to parse ${value} of type "${typeof value}".`)
        this.originalValue = `${value}`
        this.value = null
      }
    }
  }

  toJSON() {
    if (this.value !== null) {
      return this.value.toString()
    }

    return this.originalValue
  }

  timestamp(): number {
    if (this.value === null) {
      throw new Error('Cannot convert a null Temporal.Instant to a timestamp.');
    }

    return this.value.epochMilliseconds
  }
}

export class REXStackOperator<T> {
  private stack:T[] = []

  push(...elements:T[]) {
    this.stack.push(...elements)
  }

  run(operation:(item:T) => Promise<void>): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const processNext = () => {
        if (this.stack.length === 0) {
          resolve()
        } else {
          const item:T|undefined = this.stack.pop()

          if (item !== undefined) {
            try {
              operation(item)
                .then(() => {
                  processNext()
                })
                .catch((err) => {
                  reject(err)
                })
            } catch (err) {
              reject(err)
            }
          } else {
            processNext()
          }
        }
      }

      processNext()
    })
  }
}

export interface REXError {
    message: string,
    error?: Error
}

export interface REXMessage {
  messageType: string,
}

export interface REXMessageResponse {
    messageType: string,
    handler: string,
    outcome: 'success'|'error'|'no-handler'|'timeout',
    error?: REXError,
    responses?: REXMessageResponse[]
}

export interface REXWaitForConfigurationMessage extends REXMessage {
  messageType: 'waitForConfiguration',
  timeoutMs: number
}

export interface REXWaitForConfigurationMessageResponse extends REXMessageResponse {
  messageType: 'waitForConfiguration',
  configuration: REXConfiguration
}

export interface REXPersistentEventMessage extends REXMessage {
  messageType: 'persistEvent',
  name: string,
  source: string,
  when: DateString,
  payload: any, // eslint-disable-line @typescript-eslint/no-explicit-any
}

export interface REXPersistentEventMessageResponse extends REXMessageResponse {
  messageType: 'persistEvent'
}

export interface REXUpdateConfigurationMessage extends REXMessage {
  messageType: 'updateConfiguration',
  configuration: REXConfiguration
}

export interface REXRefreshConfigurationMessage extends REXMessage {
  messageType: 'refreshConfiguration',
  configuration: REXConfiguration
}

export interface REXSetIdentifierMessage extends REXMessage {
  messageType: 'setIdentifier',
  identifier: string
}

export interface REXGetIdentifierMessage extends REXMessage {
  messageType: 'getIdentifier'
}

export interface REXGetIdentifierMessageResponse extends REXMessageResponse {
  messageType: 'getIdentifier'
  identifier: string
}

export interface REXLoadPageScriptMessage extends REXMessage {
  messageType: 'loadPageScript'
}

export interface REXGetInstallTimestampMessage extends REXMessage {
  messageType: 'getInstallTimestamp'
}

export interface REXGetInstallTimestampMessageResponse extends REXMessageResponse {
  messageType: 'getInstallTimestamp',
  installed: number
}

export interface REXOpenWindowMessage extends REXMessage {
  messageType: 'openWindow'
}

export interface REXOpenWindowMessageResponse extends REXMessageResponse {
  messageType: 'openWindow'
}

export interface REXFetchValueMessage extends REXMessage {
  messageType: 'fetchValue',
  key: string
}
export interface REXFetchValueMessageResponse extends REXMessageResponse {
  messageType: 'fetchValue',
  key: string,
  value: any, // eslint-disable-line @typescript-eslint/no-explicit-any
}

export interface REXStoreValueMessage extends REXMessage {
  messageType: 'storeValue',
  key: string,
  value: any, // eslint-disable-line @typescript-eslint/no-explicit-any
}

export interface REXStoreValueMessageResponse extends REXMessageResponse {
  messageType: 'storeValue',
  created?: boolean,
  key: string,
  value: any, // eslint-disable-line @typescript-eslint/no-explicit-any
}

export interface REXSetContextMessage extends REXMessage {
  messageType: 'setConfigurationContext',
  context: {
    [key: string]: string | null
  }
}

export interface REXSetContextMessageResponse extends REXMessageResponse {
  messageType: 'setConfigurationContext',
  context: {
    [key: string]: string
  }
}

export interface REXNoHandlerMessageResponse extends REXMessageResponse {
  outcome: 'no-handler'
}

export interface REXFetchContextMessage extends REXMessage {
  messageType: 'fetchConfigurationContext',
}

export interface REXFetchContextMessageResponse extends REXMessageResponse {
  messageType: 'fetchConfigurationContext',
  context: {
    [key: string]: string
  }
}

export interface REXLoadInitialConfigurationMessage extends REXMessage {
  messageType: 'loadInitialConfiguration',
  configuration: REXConfiguration
}

export interface REXUIDefinition {
  title:string,
  identifier:string,
  depends_on:string[]
  load_dynamic?:boolean
}

export interface REXConfiguration {
  ui:REXUIDefinition[],
  configuration_url:string,
  [key: string]: any // eslint-disable-line @typescript-eslint/no-explicit-any
}
