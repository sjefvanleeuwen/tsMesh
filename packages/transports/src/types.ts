/**
 * RPC Request/Response types
 */
export interface RpcRequest {
  jsonrpc: '2.0'
  method: string
  params?: Record<string, unknown> | unknown[]
  id: string | number | null
}

export interface RpcResponse<T = unknown> {
  jsonrpc: '2.0'
  result?: T
  error?: RpcError
  id: string | number | null
}

export interface RpcError {
  code: number
  message: string
  data?: unknown
}

/**
 * Abstract Transport interface
 */
export interface Transport {
  /**
   * Send an RPC request and return the response
   */
  call<T = unknown>(request: RpcRequest): Promise<RpcResponse<T>>

  /**
   * Batch send multiple RPC requests
   */
  batchCall<T = unknown>(requests: RpcRequest[]): Promise<RpcResponse<T>[]>

  /**
   * Connect to the transport (if applicable)
   */
  connect?(): Promise<void>

  /**
   * Disconnect from the transport (if applicable)
   */
  disconnect?(): Promise<void>
}
