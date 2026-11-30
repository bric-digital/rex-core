import { type REXConfiguration } from "./common.mjs"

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
        console.log(`[rex-types / DateString] Unable to parse ${value} of type "${typeof value}".`)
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

export interface REXError {
    message: string,
    error?: Error
}

export interface REXMessage {
    messageType: string
}

export interface REXMessageResponse {
    messageType: string,
    outcome: 'success'|'error'|'no-handler'|'timeout',
    error?: REXError
}

export interface REXWaitForConfigurationMessage extends REXMessage {
    timeoutMs: number
}

export interface REXWaitForConfigurationMessageResponse extends REXMessageResponse {
    configuration: REXConfiguration // TODO: Revisit if this can be more strongly typed.
}

export interface REXPersistentEventMessage extends REXMessage {
    name: string,
    source: string,
    when: DateString,
    payload: any,
}

export interface REXPersistentEventMessageResponse extends REXMessageResponse {
    destinations: string[]
}
