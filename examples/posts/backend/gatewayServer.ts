import { ServiceGateway } from '../../../packages/gateway/src/gateway'
import { WebSocketGatewayServer } from '../../../packages/gateway/src/webSocketGatewayServer'

/**
 * Gateway with Service Self-Registration & MessagePack Compression
 * 
 * This is a standalone gateway server that:
 * 1. Listens on ws://localhost:4000
 * 2. Services register themselves when they start
 * 3. Clients connect and make requests
 * 4. Gateway automatically routes to registered services
 * 5. MessagePack middleware on clients handles compression transparently
 * 
 * Services register themselves by calling:
 * gateway.registerService({
 *   serviceName: 'user',
 *   methodNames: ['getById', 'listAll', 'create'],
 *   transport: serviceAdapter.createTransport()
 * })
 */
async function startGateway() {
  console.log('🚀 Starting Service Discovery Gateway\n')

  // Create the gateway
  const gateway = new ServiceGateway()

  console.log('📡 Listening on ws://localhost:4000')
  console.log('⏳ Waiting for services to register...\n')

  // Start the WebSocket gateway server (MessagePack-based)
  // Note: clients use BinaryWebSocketRpcTransport for transparent compression
  const gatewayServer = new WebSocketGatewayServer(gateway, 4000)
  await gatewayServer.start()

  // Make gateway available globally for service registration
  ;(globalThis as any).RAFT_GATEWAY = gateway

  console.log('✓ Gateway ready for service registration')
  console.log('\nServices will register themselves on startup.')
  console.log('Clients can connect to ws://localhost:4000\n')

  // Graceful shutdown
  const shutdown = () => {
    console.log('\n\n🛑 Gateway shutting down...')
    gatewayServer.shutdown()
    // Force exit after 500ms to prevent hanging
    setTimeout(() => process.exit(0), 500)
  }

  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err)
    shutdown()
  })

  // Keep the gateway process alive indefinitely until SIGINT/SIGTERM
  await new Promise<void>(() => {
    // Never resolve - just keep the event loop running
  })
}

startGateway().catch((err: any) => {
  console.error('Failed to start Gateway:', err)
  process.exit(1)
})
