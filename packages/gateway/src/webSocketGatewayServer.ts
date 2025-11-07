import { ServiceGateway } from './gateway'

/**
 * WebSocket Gateway Server (socket-based registrations)
 *
 * Protocol (Binary MessagePack over WebSocket):
 * - Service -> Gateway registration:
 *   { type: 'register', serviceName: string, methodNames: string[], version?: string }
 *
 * - Service -> Gateway responses: standard JSON-RPC 2.0 response objects
 *
 * - Client -> Gateway RPC: standard JSON-RPC 2.0 request(s)
 *
 * The gateway keeps two kinds of sockets:
 * - serviceSockets: map serviceKey (name or name@version) -> ws
 * - client sockets: any other connections
 */
export class WebSocketGatewayServer {
  private gateway: ServiceGateway
  private port: number

  // map serviceName -> websocket (all binary MessagePack)
  private serviceSockets: Map<string, any> = new Map()
  private wss: any = null
  private allSockets: Set<any> = new Set()

  constructor(gateway: ServiceGateway, port: number = 4000) {
    this.gateway = gateway
    this.port = port
  }

  async start(): Promise<void> {
    const ws = await import('ws')
    this.wss = new ws.WebSocketServer({ port: this.port })

    console.log(`📡 Dynamic WebSocket Gateway listening on ws://localhost:${this.port}`)
    console.log('🔍 Service Discovery: services should connect and send a register message')

    return new Promise<void>((resolve, reject) => {
      // Attach connection handler IMMEDIATELY (before waiting for listening)
      this.wss.on('connection', (socket: any) => {
        this.allSockets.add(socket)
        console.log(`✓ Connection: total=${this.wss.clients.size}`)

        socket.on('message', async (raw: string | Buffer) => {
          let msg: any
          try {
            // All communication is binary MessagePack
            const msgpackr = await import('msgpackr')
            if (Buffer.isBuffer(raw)) {
              msg = msgpackr.unpack(raw)
            } else if (typeof raw === 'string') {
              // Fallback for text mode (shouldn't happen but be safe)
              try {
                msg = JSON.parse(raw)
              } catch {
                const msgpackr = await import('msgpackr')
                socket.send(msgpackr.pack({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null }))
                return
              }
            }
          } catch (err) {
            try {
              const msgpackr = await import('msgpackr')
              socket.send(msgpackr.pack({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null }))
            } catch (_) {}
            return
          }

          // Service registration
          if (msg && msg.type === 'register' && msg.serviceName && (Array.isArray(msg.methodNames) || Array.isArray(msg.methods))) {
            const serviceName = msg.serviceName
            const version = msg.version
            const methods: string[] = msg.methodNames || msg.methods // Support both old and new field names

            // Service key includes version if provided (e.g., 'user' or 'user@1.0.0')
            const serviceKey = version ? `${serviceName}@${version}` : serviceName

            // Keep socket reference
            this.serviceSockets.set(serviceKey, socket)

            // Register in gateway internal index for stats / discovery
            this.gateway.registerService({ serviceName, version, methodNames: methods, transport: { /* placeholder */ } as any })

            console.log(`✓ Registered service '${serviceKey}' via socket (${methods.length} methods)`)
            console.log(`  Services available: ${Array.from(this.serviceSockets.keys()).join(', ')}`)
            return
          }

          // Allow a client to request gateway shutdown (used by examples to stop the server)
          if (msg && msg.type === 'shutdown') {
            console.log('Received shutdown request from client, shutting down gateway...')
            try {
              this.shutdown()
            } catch (err) {
              console.error('Error while shutting down gateway:', err)
            }
            // Give sockets a moment to close, then exit the process
            setTimeout(() => {
              try { process.exit(0) } catch (_) { /* ignore */ }
            }, 100)
            return
          }

          // Assume incoming is client RPC request (single or batch)
          if (Array.isArray(msg)) {
            // batch
            const responses = await Promise.all(msg.map((req: any) => this.routeRequest(req)))
            this.sendResponse(socket, responses)
          } else if (msg && msg.method) {
            const res = await this.routeRequest(msg)
            this.sendResponse(socket, res)
          } else {
            // Unknown message
            this.sendResponse(socket, { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid Request' }, id: null })
          }
        })

        socket.on('close', () => {
          this.allSockets.delete(socket)
          // remove any service mapping that uses this socket
          for (const [name, s] of this.serviceSockets.entries()) {
            if (s === socket) {
              this.serviceSockets.delete(name)
              this.gateway.unregisterService(name)
              console.log(`Unregistered service '${name}' (socket closed)`)
            }
          }
        })

        socket.on('error', (err: any) => {
          console.error('WebSocket connection error:', err)
        })
      })

      this.wss.on('listening', () => {
        console.log(`✓ Gateway WebSocket server is ready on port ${this.port}`)
        resolve()
      })

      this.wss.on('error', (err: any) => {
        console.error(`Failed to start gateway on port ${this.port}:`, err)
        reject(err)
      })
    })
  }

  shutdown(): void {
    if (this.wss) {
      console.log('🛑 Gateway shutting down, closing all sockets...')
      // Close all connected sockets
      for (const socket of this.allSockets) {
        try {
          socket.terminate ? socket.terminate() : socket.close()
        } catch (_) {
          // ignore
        }
      }
      this.allSockets.clear()
      this.serviceSockets.clear()
      // Close the server synchronously
      try {
        this.wss.close()
        // Force close by clearing clients
        if (this.wss.clients) {
          for (const client of this.wss.clients) {
            try {
              client.terminate ? client.terminate() : client.close()
            } catch (_) {
              // ignore
            }
          }
        }
      } catch (err) {
        console.error('Error closing gateway server:', err)
      }
      this.wss = null
    }
  }

  private sendResponse(socket: any, data: any): void {
    // All responses are binary MessagePack
    import('msgpackr').then((msgpackr) => {
      try {
        socket.send(msgpackr.pack(data))
      } catch (err) {
        console.error('Error sending response:', err)
      }
    }).catch((err) => {
      console.error('Error importing msgpackr:', err)
    })
  }

  private async routeRequest(request: any): Promise<any> {
    // Expect method like 'service.methodName' or 'service@version.methodName'
    if (!request || typeof request.method !== 'string') {
      return { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid Request' }, id: request?.id ?? null }
    }

    const methodName = request.method // full method name like 'user.getById' or 'user@1.0.0.getById'
    
    // Parse the method name carefully to handle versions with dots
    // Look for the pattern: service[@version].methodName
    // We need to find the LAST dot before the method name
    const lastDotIndex = methodName.lastIndexOf('.')
    if (lastDotIndex === -1) {
      return { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid method format' }, id: request.id }
    }
    
    // Try to find the service:
    // 1. First, check if the method maps directly to a versioned service (explicit version in call)
    // 2. If not, extract the service name and try to resolve it via config
    let serviceKey = this.gateway.findServiceForMethod(methodName)
    
    if (!serviceKey) {
      // Extract service name and try to resolve via config
      const serviceNameMatch = methodName.match(/^([^.@]+)(?:@[^.]+)?\./)
      const serviceName = serviceNameMatch ? serviceNameMatch[1] : methodName.split('.')[0]
      
      // Try to resolve the service name through config
      serviceKey = this.gateway.resolveServiceName(serviceName)
    }
    
    if (!serviceKey) {
      const available = Array.from(this.serviceSockets.keys())
      // Extract service name for error message (everything before first dot or @)
      const serviceNameMatch = methodName.match(/^([^.@]+)(?:@[^.]+)?\./)
      const serviceName = serviceNameMatch ? serviceNameMatch[1] : methodName.split('.')[0]
      console.log(`🚨 Request for service '${serviceName}' but not available. Available: ${available.join(', ') || '(none)'}`)
      return { jsonrpc: '2.0', error: { code: -32601, message: `Service not available: ${serviceName}` }, id: request.id }
    }

    const svc = this.serviceSockets.get(serviceKey)
    if (!svc) {
      // Service key found but socket not connected
      const available = Array.from(this.serviceSockets.keys())
      console.log(`🚨 Service '${serviceKey}' registered but socket disconnected. Available: ${available.join(', ') || '(none)'}`)
      return { jsonrpc: '2.0', error: { code: -32000, message: `Service unavailable: ${serviceKey}` }, id: request.id }
    }

    // Forward request to service socket and wait for response with timeout.
    // All communication is binary MessagePack.
    const TIMEOUT_MS = 5000
    return await new Promise((resolve) => {
      let settled = false
      const msgpackr = require('msgpackr')
      
      const cleanup = () => {
        try {
          if (typeof svc.off === 'function') svc.off('message', onMessage)
          else if (typeof svc.removeListener === 'function') svc.removeListener('message', onMessage)
        } catch (_) {
          // ignore
        }
        clearTimeout(timer)
      }

      const onMessage = (raw: Buffer | string) => {
        let msg: any
        try {
          if (Buffer.isBuffer(raw)) {
            msg = msgpackr.unpack(raw)
          } else if (typeof raw === 'string') {
            msg = JSON.parse(raw)
          } else {
            return
          }
        } catch {
          return
        }
        // If this is a response for our id, resolve
        if (msg && msg.id === request.id) {
          if (settled) return
          settled = true
          cleanup()
          resolve(msg)
        }
      }

      svc.on('message', onMessage)

      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        cleanup()
        resolve({ jsonrpc: '2.0', error: { code: -32000, message: `Service timeout after ${TIMEOUT_MS}ms` }, id: request.id })
      }, TIMEOUT_MS)

      // Send the request to service as binary MessagePack
      try {
        svc.send(msgpackr.pack(request))
      } catch (err) {
        if (settled) return
        settled = true
        cleanup()
        resolve({ jsonrpc: '2.0', error: { code: -32603, message: 'Failed to forward to service' }, id: request.id })
      }
    })
  }
}
