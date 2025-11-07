export interface TokenPayload {
  userId: string
  username: string
  roles: string[]
  iat: number
  exp: number
}

// Helper functions for base64 encoding/decoding that work in both browser and Node.js
function encodeBase64(str: string): string {
  if (typeof window !== 'undefined' && window.btoa) {
    // Browser environment
    return window.btoa(str)
  } else if (typeof Buffer !== 'undefined') {
    // Node.js environment
    return Buffer.from(str).toString('base64')
  } else {
    throw new Error('No base64 encoding available')
  }
}

function decodeBase64(str: string): string {
  if (typeof window !== 'undefined' && window.atob) {
    // Browser environment
    return window.atob(str)
  } else if (typeof Buffer !== 'undefined') {
    // Node.js environment
    return Buffer.from(str, 'base64').toString('utf8')
  } else {
    throw new Error('No base64 decoding available')
  }
}

export class TokenAuth {
  static issueToken(userId: string, username: string, roles: string[], expirySeconds = 3600): string {
    const payload: TokenPayload = {
      userId,
      username,
      roles,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + expirySeconds,
    }
    const json = JSON.stringify(payload)
    return encodeBase64(json)
  }

  static verifyToken(token: string): TokenPayload | null {
    try {
      const json = decodeBase64(token)
      const payload = JSON.parse(json) as TokenPayload
      if (payload.exp < Math.floor(Date.now() / 1000)) {
        return null
      }
      return payload
    } catch {
      return null
    }
  }

  static setAuthFromToken(token: string): boolean {
    const payload = this.verifyToken(token)
    if (!payload) return false
    const { setAuthContext } = require('./AuthContext')
    setAuthContext({
      userId: payload.userId,
      username: payload.username,
      roles: payload.roles,
    })
    return true
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) return null
  const match = authHeader.match(/^Bearer\s+(.+)$/i)
  return match ? match[1] : null
}
