/**
 * Binary WebSocket RPC Transport
 * 
 * Enhanced WebSocket transport that automatically uses MessagePack compression
 * for wire transmission. All messages are packed before sending and unpacked
 * before processing, completely transparently to the application.
 */

import { pack, unpack } from 'msgpackr'
import { Transport, RpcRequest, RpcResponse } from './types'

/**
 * BinaryWebSocketRpcTransport - WebSocket with automatic MessagePack compression
 * 
 * Usage:
 * ```typescript
 * // Drop-in replacement for WebSocketRpcTransport
 * const transport = new BinaryWebSocketRpcTransport('ws://localhost:4000')
 * const userService = createServiceProxy(transport, 'user')
 * // All messages are automatically compressed with MessagePack!
 * ```
 * 
 * Benefits over JSON:
 * - ~30-50% smaller message size
 * - Faster encoding/decoding
 * - Binary wire format
 * - Completely transparent to application code
 */
export class BinaryWebSocketRpcTransport implements Transport {
  private url: string
  private ws: WebSocket | null = null
  private pendingRequests: Map<string | number, (response: RpcResponse) => void> = new Map()
  private subscriptions: Map<string | number, (data: RpcResponse) => void> = new Map()
  private reconnectAttempts = 0
  private maxReconnectAttempts = 5
  private reconnectDelay = 1000
  private maxInitialConnectAttempts = 10
  private stats = { packedMessages: 0, unpackedMessages: 0, totalBytesIn: 0, totalBytesOut: 0 }
  private debug: boolean

  constructor(url: string, debug: boolean = false) {
    this.url = url
    this.debug = debug
  }

  async connect(retries = this.maxInitialConnectAttempts): Promise<void> {
    return new Promise((resolve, reject) => {
      let completed = false

      const attemptConnect = () => {
        if (completed) return

        try {
          console.log(`[BinaryWebSocket] Attempting to connect to ${this.url}...`)
          this.ws = new WebSocket(this.url)
          // Set binary type to handle ArrayBuffer messages
          this.ws.binaryType = 'arraybuffer'

          const attemptTimeout = setTimeout(() => {
            if (completed) return
            console.log(`[BinaryWebSocket] Connection attempt timed out (no open event within 3s)`)
            this.ws?.close()
            this.ws = null
            if (retries > 0) {
              retries--
              setTimeout(attemptConnect, 500)
            } else {
              completed = true
              reject(new Error(`Failed to connect to ${this.url} after ${this.maxInitialConnectAttempts} attempts`))
            }
          }, 3000)

          this.ws.onopen = () => {
            if (completed) return
            clearTimeout(attemptTimeout)
            completed = true
            console.log(`[BinaryWebSocket] Connected to ${this.url}`)
            this.reconnectAttempts = 0
            resolve()
          }

          this.ws.onmessage = (event: MessageEvent) => {
            try {
              // Handle both text (JSON) and binary (MessagePack) frames
              let response: RpcResponse
              if (event.data instanceof ArrayBuffer) {
                // Binary frame - unpack MessagePack
                const unpacked = unpack(new Uint8Array(event.data))
                response = unpacked as RpcResponse
                this.stats.totalBytesIn += event.data.byteLength
                this.stats.unpackedMessages++
                if (this.debug) {
                  console.log(
                    `[BinaryWebSocket] Received ${event.data.byteLength} bytes (packed), unpacked id: ${response.id}`
                  )
                }
              } else {
                // Text frame - parse JSON (fallback for compatibility)
                response = JSON.parse(event.data as string)
              }

              const id = response.id
              if (id === null) return

              // Check if this is a subscription update
              if (this.subscriptions.has(id)) {
                const callback = this.subscriptions.get(id)
                if (callback) callback(response)
              } else if (this.pendingRequests.has(id)) {
                const callback = this.pendingRequests.get(id)
                if (callback) callback(response)
                this.pendingRequests.delete(id)
              }
            } catch (error) {
              console.error('[BinaryWebSocket] Failed to parse message:', error)
            }
          }

          this.ws.onerror = (error: Event) => {
            if (completed) return
            clearTimeout(attemptTimeout)
            if (retries > 0) {
              retries--
              console.log(
                `[BinaryWebSocket] Error occurred, retrying... (${this.maxInitialConnectAttempts - retries}/${this.maxInitialConnectAttempts})`
              )
              setTimeout(attemptConnect, 500)
            } else {
              completed = true
              console.error('[BinaryWebSocket] Connection error:', error)
              reject(new Error('WebSocket connection error'))
            }
          }

          this.ws.onclose = () => {
            console.log(`[BinaryWebSocket] Disconnected from ${this.url}`)
            this.ws = null
            if (!completed) {
              completed = true
              this.attemptReconnect()
            }
          }
        } catch (error) {
          if (completed) return
          if (retries > 0) {
            retries--
            setTimeout(attemptConnect, 500)
          } else {
            completed = true
            reject(error)
          }
        }
      }

      attemptConnect()
    })
  }

  async disconnect(): Promise<void> {
    if (this.ws) {
      this.ws.close()
      this.ws = null
    }
    this.pendingRequests.clear()
    this.subscriptions.clear()
  }

  async call<T = unknown>(request: RpcRequest): Promise<RpcResponse<T>> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket is not connected'))
        return
      }

      if (request.id === null) {
        reject(new Error('Request ID cannot be null for non-notification calls'))
        return
      }

      const timeout = setTimeout(() => {
        this.pendingRequests.delete(request.id as string | number)
        reject(new Error(`Request timeout for id: ${request.id}`))
      }, 30000)

      this.pendingRequests.set(request.id, (response: RpcResponse) => {
        clearTimeout(timeout)
        resolve(response as RpcResponse<T>)
      })

      try {
        // Pack the request to MessagePack binary
        const packed = pack(request)
        this.ws.send(packed)
        this.stats.totalBytesOut += packed.byteLength
        this.stats.packedMessages++

        if (this.debug) {
          const jsonSize = JSON.stringify(request).length
          const ratio = ((packed.byteLength / jsonSize) * 100).toFixed(1)
          console.log(
            `[BinaryWebSocket] Sent ${jsonSize} bytes (JSON) → ${packed.byteLength} bytes (packed) [${ratio}%]`
          )
        }
      } catch (error) {
        this.pendingRequests.delete(request.id as string | number)
        clearTimeout(timeout)
        reject(error)
      }
    })
  }

  async batchCall<T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]> {
    if (requests.length === 0) {
      return []
    }

    const responses = await Promise.all(requests.map((req) => this.call<T>(req)))
    return responses
  }

  subscribe(request: RpcRequest, callback: (data: RpcResponse) => void): () => void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket is not connected')
    }

    if (request.id === null) {
      throw new Error('Request ID cannot be null for subscriptions')
    }

    this.subscriptions.set(request.id as string | number, callback)

    try {
      const packed = pack(request)
      this.ws.send(packed)
    } catch (error) {
      this.subscriptions.delete(request.id as string | number)
      throw error
    }

    return () => {
      this.subscriptions.delete(request.id as string | number)
    }
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN
  }

  getStats() {
    return {
      ...this.stats,
      compressionRatio:
        this.stats.totalBytesOut > 0
          ? ((this.stats.totalBytesOut / this.stats.totalBytesIn) * 100).toFixed(1)
          : 'N/A',
      avgMessageSizeIn:
        this.stats.unpackedMessages > 0 ? (this.stats.totalBytesIn / this.stats.unpackedMessages).toFixed(1) : 'N/A',
      avgMessageSizeOut:
        this.stats.packedMessages > 0 ? (this.stats.totalBytesOut / this.stats.packedMessages).toFixed(1) : 'N/A'
    }
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++
      setTimeout(() => {
        console.log(`Attempting to reconnect... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`)
        this.connect().catch((error) => console.error('Reconnection failed:', error))
      }, this.reconnectDelay * this.reconnectAttempts)
    }
  }
}
