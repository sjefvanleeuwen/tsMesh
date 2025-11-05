# Advanced Example - Multi-Service Architecture# Advanced Example - Dynamic Service Discovery Gateway



Complete working example demonstrating tsMesh with 3 independent services, a gateway, and a client.## Overview



## OverviewThis example demonstrates **true dynamic service discovery** with automatic routing:



``````

┌─────────────────────────────────────────────────────────────┐┌──────────────────────────────────────────────────────────────────┐

│                   Gateway Server (Port 4000)                ││                                                                  │

│                                                              ││  Client → Gateway (Single Endpoint: ws://localhost:4000)        │

│  Routes all requests based on method prefix:                ││                          ↓                                       │

│  - user.*      → User Service                               ││  Gateway Discovers & Routes Automatically                       │

│  - post.*      → Post Service                               ││  ┌─────────────────────────────────────────────────────────┐   │

│  - comment.*   → Comment Service                            ││  │ Services Register Themselves When Started:             │   │

└──────┬──────────────┬──────────────┬──────────────────────┘│  │  • User Service registers with methods:                │   │

       │              │              ││  │    - user.getById, user.listAll, user.create          │   │

       ↓              ↓              ↓│  │  • Post Service registers with methods:                │   │

┌────────────┐ ┌────────────┐ ┌──────────────┐│  │    - post.getById, post.getByUserId, post.create      │   │

│ User       │ │ Post       │ │ Comment      ││  │  • Comment Service registers with methods:             │   │

│ Service    │ │ Service    │ │ Service      ││  │    - comment.getById, comment.getByPostId, create    │   │

│            │ │            │ │              ││  └─────────────────────────────────────────────────────────┘   │

│ getById    │ │ getById    │ │ getById      ││                                                                  │

│ listAll    │ │ getByUserId│ │ getByPostId  │└──────────────────────────────────────────────────────────────────┘

│ create     │ │ create     │ │ create       │```

└────────────┘ └────────────┘ └──────────────┘

       ↑              ↑              ↑## Key Architecture

       │              │              │

       └──────────────┼──────────────┘✅ **Services Self-Register** - No gateway configuration needed

                      │✅ **Single Client Endpoint** - Client only knows about gateway

                      ↓✅ **Type-Safe Proxies** - Interface-based method calls

             ┌──────────────────┐✅ **Automatic Discovery** - Gateway routes by method name prefix

             │ Client           │✅ **Dynamic Scaling** - Add/remove services without changes

             │                  │

             │ Gateway-Only     │## How It Works

             │ (Doesn't know    │

             │  service         │### 1. Gateway Starts (Listens for Services)

             │  locations)      │```bash

             └──────────────────┘npm run example  # Starts all: gateway + 3 services + client

``````



## Files**Gateway Server** (`dynamic-gateway-server.ts`):

- Starts WebSocket server on `ws://localhost:4000`

| File | Purpose |- Waits for services to register

|------|---------|- Routes all incoming RPC calls

| **gatewayServer.ts** | Central gateway (service discovery & routing) |

| **userService.ts** | User service (self-registering) |### 2. Services Register Themselves

| **postService.ts** | Post service (self-registering) |

| **commentService.ts** | Comment service (self-registering) |Each service:

| **userProxy.ts** | User service type-safe proxy factory |1. Creates a `ServiceAdapter` from its instance

| **postProxy.ts** | Post service type-safe proxy factory |2. Extracts public method names automatically

| **commentProxy.ts** | Comment service type-safe proxy factory |3. Registers with gateway via global reference

| **gatewayClient.ts** | Client that uses all services |

**User Service** (`dynamic-user-server.ts`):

## How It Works```typescript

// 1. Create service

### 1. Gateway Starts Firstconst userService = new UserService()



```typescript// 2. Create adapter (auto-discovers methods)

// gatewayServer.tsconst adapter = new ServiceAdapter('user', userService)

const gateway = new ServiceGateway()const transport = adapter.createTransport()

const server = new WebSocketGatewayServer(gateway, 4000)

await server.start()// 3. Register with gateway

gateway.registerService({

// Listening on ws://localhost:4000  serviceName: 'user',

// Ready to discover services and route requests  methodNames: ['getById', 'listAll', 'create'],

```  transport

})

### 2. Services Start & Self-Register```



```typescriptSame pattern for Post and Comment services.

// userService.ts

const userService = new UserService()### 3. Client Connects to Gateway Only

await startService('user', userService)

**Gateway Client** (`dynamic-gateway-client.ts`):

// What happens internally:```typescript

// 1. ServiceAdapter discovers methods: ['getById', 'listAll', 'create']// Single connection to gateway

// 2. ServiceClient connects to gatewayconst gatewayTransport = new WebSocketRpcTransport('ws://localhost:4000')

// 3. Sends registration message: { type: 'register', serviceName: 'user', methods: [...] }

// 4. Gateway adds entry to registry: { 'user': { socket, format: 'msgpack' } }// Create proxies (all route through gateway)

```const userService = createServiceProxy<UserService>(gatewayTransport, 'user')

const postService = createServiceProxy<PostService>(gatewayTransport, 'post')

Same for Post and Comment services. Each registers independently.const commentService = createServiceProxy<CommentService>(gatewayTransport, 'comment')



### 3. Client Connects & Makes RPC Calls// Calls look local, gateway routes automatically

const user = await userService.getById({ id: 1 })        // → user.getById

```typescriptconst post = await postService.create({ ... })           // → post.create

// gatewayClient.tsconst comments = await commentService.getByPostId({...}) // → comment.getByPostId

const transport = new BinaryWebSocketRpcTransport('ws://localhost:4000')```

const userService = createUserServiceProxy(transport)

### 4. Gateway Routes Automatically

const user = await userService.getById({ id: 1 })

Gateway method routing:

// What happens internally:- `user.*` → User Service

// 1. Proxy intercepts call: userService.getById({ id: 1 })- `post.*` → Post Service

// 2. Creates RPC request: { method: 'user.getById', params: { id: 1 } }- `comment.*` → Comment Service

// 3. Serializes with MessagePack to binary

// 4. Sends via WebSocket to gatewayAll based on the method name prefix!

// 5. Gateway receives binary frame

// 6. Deserializes and parses: method = 'user.getById'## Files

// 7. Splits on '.': service = 'user', method = 'getById'

// 8. Looks up 'user' in registry → finds User Service socket| File | Purpose |

// 9. Forwards RPC call to User Service|------|---------|

// 10. User Service executes getById(1)| `dynamic-gateway-server.ts` | Gateway that routes requests |

// 11. User Service sends response back to gateway| `dynamic-user-server.ts` | User service (self-registers) |

// 12. Gateway forwards response to client| `dynamic-post-server.ts` | Post service (self-registers) |

// 13. Client deserializes and returns typed result| `dynamic-comment-server.ts` | Comment service (self-registers) |

```| `dynamic-gateway-client.ts` | Client (connects to gateway only) |

| `userServiceProxy.ts` | User service interface and proxy factory |

### 4. All Communication is Binary MessagePack| `postServiceProxy.ts` | Post service interface and proxy factory |

| `commentServiceProxy.ts` | Comment service interface and proxy factory |

No JSON anywhere in the system - everything is efficient binary frames.| `startService.ts` | Service startup factory (reusable) |



## Data Models## Running the Example



### User Service```bash

# Start everything (gateway + all services + client)

```typescriptnpm run example

export interface User {```

  id: number

  name: stringOutput shows:

  email: string1. Gateway starting and listening

}2. Each service registering its methods

3. Client connecting to gateway

export interface IUserService {4. All RPC calls working through the gateway

  getById(params: { id: number }): Promise<User | { error: string }>

  listAll(params: {}): Promise<User[]>## Key Benefits

  create(params: { name: string; email: string }): Promise<User>

}### For Developers

- **Type-Safe** - Full TypeScript validation

// Pre-populated data- **Simple** - Services auto-register, no config

[- **Local-Looking** - Proxy pattern hides RPC details

  { id: 1, name: 'Alice', email: 'alice@example.com' },- **Dynamic** - Add/remove services at runtime

  { id: 2, name: 'Bob', email: 'bob@example.com' },

  { id: 3, name: 'Charlie', email: 'charlie@example.com' }### For Architecture

]- **Decoupled** - Services don't know about each other

```- **Scalable** - Gateway can handle routing, balancing, etc.

- **Observable** - Gateway knows all registered services

### Post Service- **Extensible** - Services auto-discover and self-register



```typescript## Service Adapter Pattern

export interface Post {

  id: numberThe `ServiceAdapter` (from `@tsmesh/runtime`) enables any service to become RPC-capable:

  title: string

  content: string```typescript

  userId: numberimport { ServiceAdapter } from '@tsmesh/runtime'

}

// Any service instance becomes a Transport

export interface IPostService {const adapter = new ServiceAdapter('myservice', myServiceInstance)

  getById(params: { id: number }): Promise<Post>

  getByUserId(params: { userId: number }): Promise<Post[]>// Gets all public methods automatically

  create(params: { title: string; content: string; userId: number }): Promise<Post>const methods = adapter.getMethodNames()

}// → ['method1', 'method2', 'method3']



// Pre-populated data// Create transport for gateway

[const transport = adapter.createTransport()

  { id: 1, title: 'First Post', content: 'Hello World', userId: 1 },

  { id: 2, title: 'Second Post', content: 'TypeScript rocks', userId: 1 }// Now the gateway can route to it!

]```

```

## Dynamic Gateway API

### Comment Service

From `@tsmesh/gateway`:

```typescript

export interface Comment {```typescript

  id: numberimport { DynamicServiceGateway } from '@tsmesh/gateway'

  text: string

  postId: numberconst gateway = new DynamicServiceGateway()

  userId: number

}// Services register

gateway.registerService({

export interface ICommentService {  serviceName: 'user',

  getById(params: { id: number }): Promise<Comment>  methodNames: ['getById', 'listAll', 'create'],

  getByPostId(params: { postId: number }): Promise<Comment[]>  transport: userTransport

  create(params: { text: string; postId: number; userId: number }): Promise<Comment>})

}

// Query what's registered

// Pre-populated dataconst services = gateway.listServices()        // ['user', 'post', 'comment']

[const methods = gateway.getServiceMethods('user') // ['getById', 'listAll', 'create']

  { id: 1, text: 'Great post!', postId: 1, userId: 2 },const stats = gateway.getStats()               // Request counts, registration time, etc.

  { id: 2, text: 'Thanks for sharing', postId: 1, userId: 3 }

]// Unregister when needed

```gateway.unregisterService('user')

```

## Running the Example

## Try It

### All at Once

1. **Run:** `npm run example`

```bash2. **Watch** the startup output:

npm run example   - Gateway starts

```   - Services register automatically

   - Client connects and tests all services

This uses `concurrently` to start all 5 processes with 2-second delays:3. **See** all RPC calls routed through single gateway endpoint

1. Gateway Server4. **Note** that client has no knowledge of individual service locations

2. User Service

3. Post Service## Architecture Advantages

4. Comment Service

5. Client (makes RPC calls after services register)| Aspect | Benefit |

|--------|---------|

### Individual Processes (Separate Terminals)| Service Discovery | Automatic via method name prefix |

| Client Configuration | Zero - only knows gateway |

```bash| Service Scaling | Add/remove without client changes |

# Terminal 1: Start gateway| Type Safety | Full TypeScript interfaces |

npx tsx examples/advanced/gatewayServer.ts| API Style | Local method calls (proxy pattern) |

| Gateway Extensibility | Can add caching, rate limiting, etc. |

# Terminal 2: Start user service

npx tsx examples/advanced/userService.ts## Next Steps



# Terminal 3: Start post service1. **Understand** how `ServiceAdapter` works

npx tsx examples/advanced/postService.ts2. **Explore** `DynamicServiceGateway` implementation

3. **Customize** service implementations in each service file

# Terminal 4: Start comment service4. **Deploy** with your own services

npx tsx examples/advanced/commentService.ts

## Documentation References

# Terminal 5: Run client

npx tsx examples/advanced/gatewayClient.ts- **`ServiceAdapter`** - `@tsmesh/runtime`

```- **`DynamicServiceGateway`** - `@tsmesh/gateway`

- **`createServiceProxy`** - `@tsmesh/runtime`

## Expected Output- **`DynamicWebSocketGatewayServer`** - `@tsmesh/gateway`


### Gateway
```
🚀 Starting Service Discovery Gateway

📡 Listening on ws://localhost:4000
⏳ Waiting for services to register...

✓ Gateway WebSocket server is ready on port 4000
✓ Gateway ready for service registration

Services will register themselves on startup.
Clients can connect to ws://localhost:4000

✓ Registered service 'user' via socket (3 methods)
  Services available: user
✓ Registered service 'post' via socket (3 methods)
  Services available: user, post
✓ Registered service 'comment' via socket (3 methods)
  Services available: user, post, comment
```

### User Service
```
🚀 Starting user Service (Self-Registering)

✓ user Service created with 3 methods
  Methods: getById, listAll, create

📡 Connecting to gateway ws://localhost:4000...
🔌 Connected to gateway, sending registration...
✓ Registration sent
```

### Client
```
📱 Testing Dynamic Gateway Client with MessagePack Binary Transport

Connecting to gateway on ws://localhost:4000...
💾 Using BinaryWebSocketRpcTransport for automatic compression

[BinaryWebSocket] Attempting to connect to ws://localhost:4000...
[BinaryWebSocket] Connected to ws://localhost:4000
✓ Connected to gateway
⏳ Waiting for services to register (up to 10 seconds)...

--- User Service (via gateway) ---

userService.getById({ id: 1 }): { id: 1, name: 'Alice', email: 'alice@example.com' }
userService.listAll({}): [ ... ]
userService.create(...): { id: 4, name: 'Frank', email: 'frank@example.com' }

--- Post Service (via gateway) ---

postService.getById({ id: 1 }): { id: 1, title: 'First Post', content: 'Hello World', userId: 1 }
...

--- Comment Service (via gateway) ---

commentService.getById({ id: 1 }): { id: 1, text: 'Great post!', postId: 1, userId: 2 }
...

✓ All tests completed!
✓ All requests routed through single gateway endpoint
✓ Services discovered automatically by gateway
✓ Retry middleware automatically handled transient failures
```

## Key Concepts Demonstrated

### 1. Type Safety

```typescript
// Full IDE autocomplete
const user = await userService.getById({ id: 1 })
                              //↑ autocomplete shows all methods
                                         //↑ autocomplete shows all params
//                                                        ↑ type checking
```

### 2. Self-Registration

Services don't need to be listed in a config file - they register themselves:

```typescript
await startService('user', userService)
// Done! No further config needed
```

### 3. Transparent RPC

Service calls look local even though they're remote:

```typescript
// Looks like a normal function call
const user = await userService.getById({ id: 1 })

// But internally:
// - Built RPC request
// - Serialized to MessagePack binary
// - Sent via WebSocket to gateway
// - Gateway routed to User Service
// - Service executed method
// - Returned via gateway back to client
```

### 4. Middleware Pipeline

All calls automatically flow through middleware:

```typescript
const transport = new MiddlewareTransport(baseTransport, [
  new RetryMiddleware(10, 500, 10000),  // Retry on failure
  new LoggingMiddleware()                // Log all calls
])

// Every call automatically retried if it fails
const user = await userService.getById({ id: 1 })
```

### 5. Single Gateway Endpoint

Client only knows about ONE endpoint (the gateway). All service locations are transparent:

```typescript
// Client connects to gateway only
const transport = new BinaryWebSocketRpcTransport('ws://localhost:4000')

// Doesn't care where services are
// Gateway handles discovery and routing
const user = await userService.getById({ id: 1 })      // → routed to User Service
const posts = await postService.getByUserId({ userId: 1 })  // → routed to Post Service
const comments = await commentService.getByPostId({ postId: 1 })  // → routed to Comment Service
```

## Extending the Example

### Add a New Service

1. Create `newService.ts`:
```typescript
class NewService {
  async method1(params: { arg: string }) { ... }
  async method2(params: { id: number }) { ... }
}

await startService('newservice', new NewService())
```

2. Create `newProxy.ts`:
```typescript
export interface INewService {
  method1(params: { arg: string }): Promise<any>
  method2(params: { id: number }): Promise<any>
}

export const createNewServiceProxy = 
  createServiceProxyFactory<INewService>('newservice')
```

3. Import in client and use:
```typescript
const newService = createNewServiceProxy(transport)
const result = await newService.method1({ arg: 'test' })
```

### Add Middleware

```typescript
// Create custom middleware
class MyMiddleware implements RpcMiddleware {
  onRequest(request) { /* ... */ return undefined }
  onResponse(request, response) { /* ... */ return undefined }
  onError(request, error) { /* ... */ return false }
}

// Add to transport
const transport = new MiddlewareTransport(baseTransport, [
  new MyMiddleware(),
  new RetryMiddleware(3, 1000, 10000)
])
```

## Performance Notes

- **Binary format**: MessagePack reduces payload by ~30% vs JSON
- **Single gateway**: No service-to-service discovery overhead
- **Type checking**: Compile-time safety, no runtime validation needed
- **Middleware**: Chainable, negligible overhead per middleware

## Files to Read

- **[docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md)** - System design
- **[docs/RUNTIME.md](../../docs/RUNTIME.md)** - Proxy pattern details
- **[docs/GATEWAY.md](../../docs/GATEWAY.md)** - Service discovery details
