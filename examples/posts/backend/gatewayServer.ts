import { ServiceGateway } from '../../../packages/gateway/src/gateway'
import { WebSocketGatewayServer } from '../../../packages/gateway/src/webSocketGatewayServer'
import * as fs from 'fs'
import * as path from 'path'
import * as yaml from 'js-yaml'
import * as http from 'http'

/**
 * Gateway with Service Self-Registration & MessagePack Compression
 * 
 * This is a standalone gateway server that:
 * 1. Listens on ws://localhost:4000
 * 2. Services register themselves when they start
 * 3. Clients connect and make requests
 * 4. Gateway automatically routes to registered services
 * 5. MessagePack middleware on clients handles compression transparently
 * 6. Uses gateway-config.yaml to map service names to versions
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

  // Load gateway configuration
  let allProfiles = new Map<string, any>()
  let activeProfile = 'default'
  
  const configPath = path.join(__dirname, '../gateway-config.yaml')
  if (fs.existsSync(configPath)) {
    try {
      const configContent = fs.readFileSync(configPath, 'utf8')
      const config: any = yaml.load(configContent)
      
      if (config) {
        // Get the active profile
        activeProfile = config.activeProfile || 'default'
        const profileConfig = config.profiles?.[activeProfile]
        
        // Store all profiles for API exposure
        if (config.profiles) {
          allProfiles = new Map(Object.entries(config.profiles))
        }
        
        // Set available profiles on the gateway
        gateway.setAvailableProfiles(allProfiles, activeProfile)
        
        if (profileConfig && profileConfig.services) {
          console.log(`📋 Gateway Configuration Loaded (profile: "${activeProfile}")`)
          console.log(`   ${profileConfig.description}\n`)
          
          for (const [serviceName, serviceConfig] of Object.entries(profileConfig.services)) {
            const version = (serviceConfig as any).defaultVersion || '1.0.0'
            gateway.setServiceVersion(serviceName, version)
            console.log(`  ✓ ${serviceName} → v${version}`)
          }
          console.log()
        }
      }
    } catch (error) {
      console.warn('⚠️  Failed to load gateway config:', (error as any).message)
    }
  } else {
    console.warn(`⚠️  No gateway-config.yaml found at ${configPath}`)
  }

  console.log('📡 Listening on ws://localhost:4000')
  console.log('⏳ Waiting for services to register...\n')

  // Start the WebSocket gateway server (MessagePack-based)
  // Note: clients use BinaryWebSocketRpcTransport for transparent compression
  const gatewayServer = new WebSocketGatewayServer(gateway, 4000)
  await gatewayServer.start()

  // Start HTTP server for profile/version management APIs
  const httpServer = http.createServer((req, res) => {
    // Enable CORS
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

    if (req.method === 'OPTIONS') {
      res.writeHead(200)
      res.end()
      return
    }

    // GET /api/profiles - List available profiles
    if (req.method === 'GET' && req.url === '/api/profiles') {
      const profileInfo = gateway.getAvailableProfiles()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(profileInfo, null, 2))
      return
    }

    // GET /api/registry - Get complete service registry
    if (req.method === 'GET' && req.url === '/api/registry') {
      const registry = gateway.getServiceRegistry()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(registry, null, 2))
      return
    }

    // GET /api/registry/services - Get all registered services
    if (req.method === 'GET' && req.url === '/api/registry/services') {
      const registry = gateway.getServiceRegistry()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(registry.services, null, 2))
      return
    }

    // GET /api/registry/services/:serviceKey - Get details about a specific service
    if (req.method === 'GET' && req.url?.startsWith('/api/registry/services/')) {
      const serviceKey = req.url.substring('/api/registry/services/'.length).split('?')[0]
      const details = gateway.getServiceDetails(decodeURIComponent(serviceKey))
      if (details) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify(details, null, 2))
      } else {
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'Service not found' }, null, 2))
      }
      return
    }

    // GET /api/registry/methods - Get method to service routing
    if (req.method === 'GET' && req.url === '/api/registry/methods') {
      const routing = gateway.getMethodRouting()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(routing, null, 2))
      return
    }

    // GET /api/registry/health - Get gateway health status
    if (req.method === 'GET' && req.url === '/api/registry/health') {
      const registry = gateway.getServiceRegistry()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({
        status: 'healthy',
        servicesRunning: registry.summary.total,
        currentProfile: registry.summary.activeProfiles.find(p => p.current)?.name || 'unknown',
        timestamp: new Date().toISOString()
      }, null, 2))
      return
    }

    // POST /api/profiles/switch - Switch to a different profile
    if (req.method === 'POST' && req.url?.startsWith('/api/profiles/switch')) {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk.toString()
      })
      req.on('end', () => {
        try {
          const data = JSON.parse(body)
          const success = gateway.switchProfile(data.profile)
          if (success) {
            console.log(`✓ Switched to profile: ${data.profile}`)
            res.writeHead(200, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: true, profile: data.profile }, null, 2))
          } else {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, error: 'Invalid profile' }, null, 2))
          }
        } catch (error) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: false, error: (error as any).message }, null, 2))
        }
      })
      return
    }

    // 404
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found' }))
  })

  httpServer.listen(4001, () => {
    console.log('📡 HTTP API Listening on http://localhost:4001')
    console.log('   GET  /api/profiles              - List available profiles')
    console.log('   POST /api/profiles/switch       - Switch profile')
    console.log('   GET  /api/registry              - Get complete service registry')
    console.log('   GET  /api/registry/services     - Get all registered services')
    console.log('   GET  /api/registry/services/:key - Get details about a service')
    console.log('   GET  /api/registry/methods      - Get method routing info')
    console.log('   GET  /api/registry/health       - Get gateway health status\n')
  })

  // Make gateway available globally for service registration
  ;(globalThis as any).RAFT_GATEWAY = gateway

  console.log('✓ Gateway ready for service registration')
  console.log('\nServices will register themselves on startup.')
  console.log('Clients can connect to ws://localhost:4000\n')

  // Graceful shutdown
  const shutdown = () => {
    console.log('\n\n🛑 Gateway shutting down...')
    gatewayServer.shutdown()
    httpServer.close()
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
