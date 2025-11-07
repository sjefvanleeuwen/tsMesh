/**
 * Service Client
 *
 * Abstracts the common pattern of:
 * 1. Connecting to a gateway over WebSocket
 * 2. Registering a service with method names
 * 3. Handling forwarded JSON-RPC requests
 * 4. Graceful shutdown on signals
 */

export interface ServiceClientOptions {
  serviceName: string
  serviceInstance: any
  gatewayUrl?: string
  version?: string
  onError?: (error: Error) => void
}

export class ServiceClient {
  private serviceName: string
  private serviceInstance: any
  private version?: string
  private gatewayUrl: string
  private socket: any

  constructor(options: ServiceClientOptions) {
    this.serviceName = options.serviceName
    this.serviceInstance = options.serviceInstance
    this.version = options.version
    this.gatewayUrl = options.gatewayUrl || 'ws://localhost:4000'
    if (options.onError) {
      // onError callback available for custom error handling in subclasses
    }
  }

  async start(methodNames: string[]): Promise<void> {
    console.log(`🚀 Starting ${this.serviceName} Service (Self-Registering)\n`)
    console.log(`✓ ${this.serviceName} Service created with ${methodNames.length} methods`)
    console.log(`  Methods: ${methodNames.join(', ')}\n`)

    // Dynamically import WebSocket
    const wsMod = await import('ws')
    const WebSocket = (wsMod as any).WebSocket || (wsMod as any).default || wsMod

    // Setup graceful shutdown BEFORE attempting connection
    this.setupGracefulShutdown()

    console.log(`📡 Connecting to gateway ${this.gatewayUrl}...`)

    // Try to connect with retry/backoff until successful. This avoids
    // services exiting if the gateway isn't ready yet (common in example runs).
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
    const msgpackr = await import('msgpackr')
    let attempt = 0
    let delay = 500

    while (true) {
      attempt++
      const connected = await new Promise<boolean>((resolve) => {
        let settled = false
        const ws = new WebSocket(this.gatewayUrl, { binary: true })

        // Connection timeout for this attempt
        const attemptTimeout = setTimeout(() => {
          if (settled) return
          settled = true
          try {
            ws.close()
          } catch (_) {}
          resolve(false)
        }, 5000)

        ws.onopen = () => {
          if (settled) return
          settled = true
          clearTimeout(attemptTimeout)
          this.socket = ws
          this.socket.binaryType = 'arraybuffer'
          this.socket.on('message', this.handleMessage.bind(this))
          this.socket.on('close', () => {
            console.log(`\n\nGateway socket closed, shutting down ${this.serviceName} Service...`)
            setTimeout(() => process.exit(0), 100)
          })
          resolve(true)
        }

        ws.onerror = () => {
          if (settled) return
          settled = true
          clearTimeout(attemptTimeout)
          try {
            ws.close()
          } catch (_) {}
          resolve(false)
        }
      })

      if (connected) {
        console.log('🔌 Connected to gateway, sending registration...')
        const registerMsg: any = {
          type: 'register',
          serviceName: this.serviceName,
          methodNames: methodNames
        }
        if (this.version) {
          registerMsg.version = this.version
        }
        try {
          this.socket.send(msgpackr.pack(registerMsg))
        } catch (err) {
          console.error('Failed to send registration:', err)
        }
        console.log('✓ Registration sent')
        return
      }

      console.log(`⚠️  Connection attempt ${attempt} failed — retrying in ${delay}ms`)
      await sleep(delay)
      delay = Math.min(5000, delay * 2)
    }
  }

  private async handleMessage(raw: Buffer | ArrayBuffer): Promise<void> {
    try {
      const msgpackr = await import('msgpackr')
      // Convert ArrayBuffer to Uint8Array if needed
      const data = raw instanceof ArrayBuffer ? new Uint8Array(raw) : raw
      const msg = msgpackr.unpack(data)
      
      // Expect JSON-RPC request from gateway
      if (msg && msg.method) {
        const parts = String(msg.method).split('.')
        const method = parts[parts.length - 1]
        const fn = (this.serviceInstance as any)[method]

        if (typeof fn !== 'function') {
          const response = {
            jsonrpc: '2.0',
            error: { code: -32601, message: 'Method not found' },
            id: msg.id
          }
          this.socket.send(msgpackr.pack(response))
          return
        }

        try {
          const result = await fn.call(this.serviceInstance, msg.params || {})
          const response = { jsonrpc: '2.0', result, id: msg.id }
          this.socket.send(msgpackr.pack(response))
        } catch (err: any) {
          const response = {
            jsonrpc: '2.0',
            error: { code: -32603, message: err?.message || 'Internal error' },
            id: msg.id
          }
          this.socket.send(msgpackr.pack(response))
        }
      }
    } catch (err) {
      // ignore malformed messages
    }
  }

  private setupGracefulShutdown(): void {
    const shutdown = (signal: string) => {
      console.log(`\n\n🛑 ${this.serviceName} Service shutting down (${signal})...`)
      try {
        this.socket?.close()
      } catch (_) {
        // ignore
      }
      setTimeout(() => process.exit(0), 100)
    }

    // Use once() to prevent multiple handlers
    process.once('SIGINT', () => shutdown('SIGINT'))
    process.once('SIGTERM', () => shutdown('SIGTERM'))
  }
}
