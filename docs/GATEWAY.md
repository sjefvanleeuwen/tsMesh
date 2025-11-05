# Gateway Layer (`@tsmesh/gateway`)

Service discovery and automatic request routing.

## Overview

The gateway is the central hub in a tsMesh deployment. It maintains a registry of available services and automatically routes requests based on method names. Services register themselves with zero configuration - no manual routing rules needed.

## Architecture

### Core Components

```mermaid
graph TB
    ServiceA["Service A<br/>user"]
    ServiceB["Service B<br/>post"]
    ServiceC["Service C<br/>comment"]
    
    Reg["Service Registry<br/>(In-Memory Map)"]
    Router["Router<br/>method → service"]
    
    ServiceA -->|register<br/>ws socket| Reg
    ServiceB -->|register<br/>ws socket| Reg
    ServiceC -->|register<br/>ws socket| Reg
    
    ClientReq["Client Request<br/>user.getById"]
    
    ClientReq -->|route| Router
    Router -->|lookup| Reg
    Router -->|send to| ServiceA
    ServiceA -->|response| Router
    Router -->|send to| ClientReq
    
    style ServiceA fill:#f3e5f5
    style ServiceB fill:#f3e5f5
    style ServiceC fill:#f3e5f5
    style Reg fill:#fff3e0
    style Router fill:#e1f5ff
    style ClientReq fill:#c8e6c9
```

### Request Routing

```mermaid
sequenceDiagram
    participant Client
    participant Gateway
    participant Registry
    participant UserService
    
    Client->>Gateway: RPC call: user.getById
    Gateway->>Gateway: Parse method
    Gateway->>Gateway: Split on '.'
    Gateway->>Registry: Lookup 'user'
    Registry-->>Gateway: Socket reference
    Gateway->>UserService: Forward RPC request
    UserService->>UserService: Execute getById()
    UserService->>Gateway: Return response
    Gateway->>Client: Return result
```

## ServiceGateway

In-memory service registry and router.

### Registration

Services register via `registerService()`:

```typescript
gateway.registerService({
  serviceName: 'user',
  methodNames: ['getById', 'listAll', 'create'],
  transport: userTransport
})
```

**Registry State After Registration:**

```typescript
gateway.serviceSockets = {
  'user': { socket: WebSocket, format: 'msgpack' },
  'post': { socket: WebSocket, format: 'msgpack' },
  'comment': { socket: WebSocket, format: 'msgpack' }
}
```

### Routing Logic

```mermaid
graph TD
    Request["Incoming RPC Request<br/>{ method: 'user.getById', ... }"]
    Parse["Split method<br/>user . getById"]
    ServiceName["Service name: 'user'"]
    Lookup["Lookup in registry"]
    Found{"Found?"}
    Route["Route to service"]
    Error["Error: Service<br/>not available"]
    
    Request --> Parse
    Parse --> ServiceName
    ServiceName --> Lookup
    Lookup --> Found
    Found -->|yes| Route
    Found -->|no| Error
    
    style Request fill:#e1f5ff
    style Parse fill:#fff3e0
    style ServiceName fill:#fff3e0
    style Lookup fill:#fff3e0
    style Found fill:#fff3e0
    style Route fill:#c8e6c9
    style Error fill:#ffcdd2
```

### Methods

```typescript
export class ServiceGateway {
  // Register a service
  registerService(registration: ServiceRegistration): void
  
  // Unregister (called when service disconnects)
  unregisterService(serviceName: string): void
  
  // Query registry
  listServices(): string[]
  getServiceMethods(serviceName: string): string[]
  
  // Statistics
  getStats(): GatewayStats
}

interface ServiceRegistration {
  serviceName: string
  methodNames: string[]
  transport: Transport
}

interface GatewayStats {
  serviceCount: number
  totalMethods: number
  requestCounts: Map<string, number>
  uptime: number
}
```

## WebSocketGatewayServer

WebSocket listener for both services and clients.

### Initialization

```typescript
const gateway = new ServiceGateway()
const server = new WebSocketGatewayServer(gateway, 4000)
await server.start()

// Gateway listens on ws://localhost:4000
// Services connect and self-register
// Clients connect and make RPC calls
```

### Connection Handling

```mermaid
graph TD
    Connect["New WebSocket<br/>Connection"]
    Msg["First Message"]
    IsReg{"Is register<br/>message?"}
    AsService["Handle as<br/>Service"]
    AsClient["Handle as<br/>Client"]
    
    Connect --> Msg
    Msg --> IsReg
    IsReg -->|yes<br/>type=register| AsService
    IsReg -->|no<br/>method=...| AsClient
    
    style Connect fill:#e1f5ff
    style Msg fill:#fff3e0
    style IsReg fill:#fff3e0
    style AsService fill:#c8e6c9
    style AsClient fill:#c8e6c9
```

### Service Registration Flow

```mermaid
sequenceDiagram
    participant Service
    participant Server as WebSocket Server
    participant Registry
    
    Service->>Server: Connect (WebSocket handshake)
    Server-->>Service: Connected
    
    Service->>Server: Send registration message<br/>{ type: 'register',<br/>serviceName: 'user',<br/>methods: [...] }
    
    Server->>Server: Parse binary MessagePack
    Server->>Server: Validate registration
    Server->>Registry: Add service entry
    Registry-->>Server: Acknowledged
    
    Server->>Server: Store service socket
    Note over Server: Now routes user.* calls to this socket
```

### Client Request Flow

```mermaid
sequenceDiagram
    participant Client
    participant Server as WebSocket Server
    participant Registry
    participant Service
    
    Client->>Server: Connect (WebSocket handshake)
    Server-->>Client: Connected
    
    Client->>Server: Send RPC call<br/>{ method: 'user.getById',<br/>params: {...} }
    
    Server->>Server: Parse binary MessagePack
    Server->>Server: Extract method 'user.getById'
    Server->>Server: Route to 'user'
    Server->>Registry: Lookup 'user' service
    Registry-->>Server: Service socket
    
    Server->>Service: Forward RPC call
    Service->>Service: Execute method
    Service->>Server: Send response<br/>{ result: {...} }
    
    Server->>Server: Parse response
    Server->>Server: Pack as binary
    Server->>Client: Return response
```

### Error Handling

**Service Not Found:**

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32601,
    "message": "Service not available: user"
  },
  "id": 1
}
```

**Timeout:**

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32000,
    "message": "Service timeout after 5000ms"
  },
  "id": 1
}
```

**Forward to Service Failed:**

```json
{
  "jsonrpc": "2.0",
  "error": {
    "code": -32603,
    "message": "Failed to forward to service"
  },
  "id": 1
}
```

## Binary Protocol

All gateway communication uses MessagePack binary format.

### Registration Message (Service → Gateway)

```typescript
{
  type: 'register',
  serviceName: 'user',
  methods: ['getById', 'listAll', 'create']
}
```

**Binary Encoding:**

```
d4 (fixmap with 3 keys)
  a4 type      (str, 4 bytes)
  c8 register  (str value)
  aa serviceName
  a4 user
  a7 methods
  93 (array, 3 elements)
    a6 getById
    a7 listAll
    a6 create
```

### RPC Request (Client → Gateway → Service)

```typescript
{
  jsonrpc: '2.0',
  method: 'user.getById',
  params: { id: 1 },
  id: 1
}
```

**Routed to service:** `user` service socket receives request

### RPC Response (Service → Gateway → Client)

```typescript
{
  jsonrpc: '2.0',
  result: { id: 1, name: 'Alice', email: 'alice@example.com' },
  id: 1
}
```

**Returned to client:** Same format as sent

## Advanced Features

### Service Discovery

Query available services:

```typescript
const gateway = new ServiceGateway()

// After services register
const services = gateway.listServices()
// → ['user', 'post', 'comment']

const userMethods = gateway.getServiceMethods('user')
// → ['getById', 'listAll', 'create']

const stats = gateway.getStats()
// → { serviceCount: 3, totalMethods: 9, requestCounts: {...}, uptime: 12345 }
```

### Request Correlation

Each request has a unique ID for matching responses:

```mermaid
graph LR
    Client["Client"]
    GW["Gateway"]
    Svc["Service"]
    
    Client -->|id: 1<br/>method: user.getById| GW
    GW -->|id: 1| Svc
    Svc -->|id: 1<br/>result: ...| GW
    GW -->|id: 1<br/>result: ...| Client
    
    style Client fill:#e1f5ff
    style GW fill:#fff3e0
    style Svc fill:#f3e5f5
```

### Timeout Protection

Each routed request has a timeout (default 5 seconds):

```typescript
// Gateway code
const TIMEOUT_MS = 5000

return await new Promise((resolve) => {
  const onMessage = (raw: Buffer | string) => {
    // If response matches request ID, resolve
    if (msg && msg.id === request.id) {
      cleanup()
      resolve(msg)
    }
  }
  
  setTimeout(() => {
    // Timeout - return error
    cleanup()
    resolve({
      jsonrpc: '2.0',
      error: { code: -32000, message: `Service timeout after ${TIMEOUT_MS}ms` },
      id: request.id
    })
  }, TIMEOUT_MS)
})
```

### Service Disconnection Handling

When a service disconnects:

```mermaid
graph TD
    Disconnect["Service Socket<br/>Closes"]
    Detect["Gateway Detects<br/>onclose event"]
    Lookup["Find service<br/>in registry"]
    Remove["Remove from<br/>registry"]
    Cleanup["Stop routing<br/>to service"]
    Error["Subsequent requests<br/>get 'not available'"]
    
    Disconnect --> Detect
    Detect --> Lookup
    Lookup --> Remove
    Remove --> Cleanup
    Cleanup --> Error
    
    style Disconnect fill:#ffcdd2
    style Detect fill:#fff3e0
    style Lookup fill:#fff3e0
    style Remove fill:#fff3e0
    style Cleanup fill:#fff3e0
    style Error fill:#ffcdd2
```

## Multi-Gateway Deployment

Multiple gateways for high availability:

```mermaid
graph TB
    Client1["Client 1"]
    Client2["Client 2"]
    Client3["Client 3"]
    
    GW1["Gateway 1<br/>Port 4000"]
    GW2["Gateway 2<br/>Port 4001"]
    
    Service1["User Service"]
    Service2["Post Service"]
    Service3["Comment Service"]
    
    Client1 -->|connect| GW1
    Client2 -->|connect| GW2
    Client3 -->|connect| GW1
    
    Service1 -->|register| GW1
    Service1 -->|register| GW2
    
    Service2 -->|register| GW1
    Service2 -->|register| GW2
    
    Service3 -->|register| GW1
    Service3 -->|register| GW2
    
    style GW1 fill:#fff3e0
    style GW2 fill:#fff3e0
    style Client1 fill:#e1f5ff
    style Client2 fill:#e1f5ff
    style Client3 fill:#e1f5ff
    style Service1 fill:#f3e5f5
    style Service2 fill:#f3e5f5
    style Service3 fill:#f3e5f5
```

Each gateway maintains its own registry. Services register with all gateways. Clients connect to any gateway.

## API Reference

### ServiceGateway

```typescript
export class ServiceGateway {
  registerService(registration: ServiceRegistration): void
  unregisterService(serviceName: string): void
  listServices(): string[]
  getServiceMethods(serviceName: string): string[]
  getStats(): GatewayStats
}

export interface ServiceRegistration {
  serviceName: string
  methodNames: string[]
  transport: Transport
}

export interface GatewayStats {
  serviceCount: number
  totalMethods: number
  requestCounts: Map<string, number>
  uptime: number
}
```

### WebSocketGatewayServer

```typescript
export class WebSocketGatewayServer {
  constructor(gateway: ServiceGateway, port?: number)
  
  async start(): Promise<void>
  shutdown(): void
}
```

## Performance Characteristics

### Throughput

- **Single gateway**: 1000+ requests/second per CPU core
- **Request routing**: O(1) hash lookup
- **Per-request overhead**: <1ms

### Memory

- **Per service**: ~1KB registry entry
- **Per client connection**: ~50KB WebSocket overhead
- **Scalability**: 10,000+ concurrent clients per gateway

### Latency

- **Gateway routing**: <0.5ms
- **MessagePack serialization**: <1ms
- **Network transmission**: 10-50ms (network dependent)
- **Service processing**: Application dependent
- **Total round-trip**: 10-100ms typical

## Best Practices

### 1. Service Naming

Use clear, lowercase service names:

```typescript
// ✅ Good
await startService('user', userService)
await startService('post', postService)
await startService('comment', commentService)

// ❌ Avoid
await startService('User_Service', userService)
await startService('myUserService', userService)
await startService('users', userService)  // Singular better
```

### 2. Method Naming

Keep method names short and consistent:

```typescript
// ✅ Good
{
  getById(params: { id: number })
  listAll(params: {})
  create(params: { name: string })
}

// ❌ Avoid
{
  getUserById(params: { id: number })  // Redundant with service name
  getAllUsers(params: {})
  createNewUser(params: { name: string })
}
```

### 3. Parameter Structure

Always use objects for parameters:

```typescript
// ✅ Good
async getById(params: { id: number }) { }

// ❌ Avoid (variadic not supported)
async getById(id: number) { }
```

### 4. Error Handling

Use standard JSON-RPC 2.0 error codes:

```typescript
// ✅ Good
throw new Error('validation error')  // → -32603 Internal Error

// ❌ Avoid custom codes
// Stick to standard -32000 to -32099 range
```

### 5. Graceful Shutdown

Services should disconnect cleanly:

```typescript
process.on('SIGTERM', async () => {
  await serviceClient.disconnect()
  process.exit(0)
})
```
