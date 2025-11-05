/**
 * MessagePack Middleware
 * 
 * Tracks message compression statistics for MessagePack-encoded messages.
 * Note: Actual packing/unpacking happens in BinaryWebSocketRpcTransport
 */

import { RpcMiddleware } from './middleware'

export class MessagePackMiddleware implements RpcMiddleware {
  private stats = {
    messagesIn: 0,
    messagesOut: 0,
    bytesIn: 0,
    bytesOut: 0
  }

  async onRequest(request: any): Promise<any> {
    this.stats.messagesOut++
    // Request size tracking happens at transport layer
    return request
  }

  async onResponse(response: any): Promise<any> {
    this.stats.messagesIn++
    // Response size tracking happens at transport layer
    return response
  }

  async onError(error: Error): Promise<void> {
    // Just pass through
  }

  getStats() {
    return { ...this.stats }
  }
}
