/**
 * Gateway Service Client
 * 
 * Allows services to call other services through the gateway with type safety
 * Maintains a single WebSocket connection for making RPC calls to peer services
 * 
 * Usage:
 * ```typescript
 * const userClient = new GatewayServiceClient<IUserService>('user')
 * const user = await userClient.call('getById', { id: 1 })
 * 
 * // Or access methods directly via proxy:
 * const proxy = userClient.getProxy()
 * const user = await proxy.getById({ id: 1 })
 * ```
 */

export class GatewayServiceClient<T = any> {
  private socket: any
  private messageId = 0
  private pendingRequests: Map<number, { resolve: Function; reject: Function; timeout: NodeJS.Timeout }> = new Map()
  private gatewayUrl: string
  private serviceName: string
  private proxy: T | null = null

  constructor(serviceName: string, gatewayUrl: string = 'ws://localhost:4000') {
    this.serviceName = serviceName
    this.gatewayUrl = gatewayUrl
  }

  /**
   * Get a typed proxy for the service with method autocomplete and type checking
   * 
   * @returns Proxy object with service methods
   */
  getProxy(): T {
    if (!this.proxy) {
      this.proxy = new Proxy({}, {
        get: (_target, method: string | symbol) => {
          return async (params: any) => {
            return this.call(method as string, params)
          }
        }
      }) as T
    }
    return this.proxy
  }

  /**
   * Call a service method through the gateway (raw method call)
   * 
   * @param method - Method name (e.g., 'getById', 'listAll')
   * @param params - Parameters to pass to the method
   * @returns The result from the service method
   */
  async call<R = any>(method: string, params: any): Promise<R> {
    return this.callService(this.serviceName, method, params)
  }

  /**
   * Call a different service method through the gateway
   * 
   * @param serviceName - Name of the service (e.g., 'user', 'post')
   * @param method - Method name (e.g., 'getById', 'listAll')
   * @param params - Parameters to pass to the method
   * @returns The result from the service method
   */
  async callService(serviceName: string, method: string, params: any): Promise<any> {
    if (!this.socket) {
      await this.connect()
    }

    const msgpackr = await import('msgpackr')
    const { Packr } = msgpackr
    const packr = new Packr()

    const id = ++this.messageId
    const request = {
      jsonrpc: '2.0',
      method: `${serviceName}.${method}`,
      params,
      id,
    }

    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(id)
        reject(new Error(`Request timeout calling ${serviceName}.${method}`))
      }, 10000)

      this.pendingRequests.set(id, { resolve, reject, timeout })
      this.socket.send(packr.pack(request))
    })
  }

  /**
   * Close the gateway connection
   */
  close(): void {
    if (this.socket) {
      this.socket.close()
      this.socket = null
    }
  }

  private async connect(): Promise<void> {
    const wsMod = await import('ws')
    const WebSocket = (wsMod as any).WebSocket || (wsMod as any).default || wsMod
    const msgpackr = await import('msgpackr')

    return new Promise((resolve, reject) => {
      const socket = new WebSocket(this.gatewayUrl)
      socket.binaryType = 'arraybuffer'

      socket.on('open', () => {
        console.log(`  → GatewayServiceClient connected to ${this.gatewayUrl}`)
        this.socket = socket
        
        socket.on('message', async (data: any) => {
          try {
            const { unpack } = msgpackr
            const message = unpack(data)
            
            if (message.id && this.pendingRequests.has(message.id)) {
              const { resolve, reject, timeout } = this.pendingRequests.get(message.id)!
              this.pendingRequests.delete(message.id)
              clearTimeout(timeout)
              
              if (message.error) {
                reject(new Error(message.error.message || 'RPC error'))
              } else {
                resolve(message.result)
              }
            }
          } catch (e) {
            console.error('Error processing gateway message:', e)
          }
        })

        socket.on('error', (err: any) => {
          console.error('Gateway connection error:', err)
        })

        resolve()
      })

      socket.on('error', (err: any) => {
        console.error('Failed to connect to gateway:', err)
        reject(err)
      })
    })
  }
}
