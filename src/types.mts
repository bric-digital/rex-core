export interface REXError {
    message: string
}

export interface REXMessage {
  messageType: string
}

export interface REXMessageResponse {
  messageType: string,
  outcome: 'success'|'error'|'no-handler',
  error?: REXError
}
