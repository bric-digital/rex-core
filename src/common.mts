export function contextConfigurationUrl(configUrlStr:string, context:{ [key: string]: string }, extensionBaseUrl:string):URL {
  const lowerUrlStr = configUrlStr.toLowerCase()

  if (!lowerUrlStr.startsWith('http://') && !lowerUrlStr.startsWith('https://')) {
    return new URL(configUrlStr, extensionBaseUrl)
  }

  const contextUrl = new URL(configUrlStr)

  for (const key of Object.keys(context)) {
    const value = context[key]

    if (value === undefined || contextUrl.searchParams.has(key)) {
      continue
    }

    contextUrl.searchParams.set(key, value)
  }

  return contextUrl
}

export function hash(cleartext:string, algorithm: string|undefined):Promise<string> {
  if (algorithm === undefined) {
    algorithm = 'SHA-256'
  }

  return new Promise<string>((resolve) => {
    const msgUint8 = new TextEncoder().encode(cleartext); // encode as (utf-8) Uint8Array

    crypto.subtle.digest(algorithm, msgUint8).then((hashBuffer) => {
      const hexBytes = new Uint8Array(hashBuffer)

      const hashHex = Array.from(hexBytes, (byte) => 
        byte.toString(16).padStart(2, '0')
      ).join('');      

      resolve(hashHex)
    })
  })
}

export function sha256(cleartext:string):Promise<string> {
  return hash(cleartext, 'SHA-256')
}

export function sha512(cleartext:string):Promise<string> {
  return hash(cleartext, 'SHA-512')
}