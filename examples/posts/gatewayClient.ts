import { BinaryWebSocketRpcTransport } from '../../packages/transports/src/index'
import { RetryMiddleware, MiddlewareTransport, setAuthContext, AuthTokenMiddleware } from '../../packages/runtime/src/index'
import { createLoginServiceProxy } from './proxies/loginProxy'
import { createUserServiceProxyV1, createUserServiceProxyV2, type IUserServiceV2 } from './proxies/userProxy'
import { createPostServiceProxy } from './proxies/postProxy'
import { createCommentServiceProxy } from './proxies/commentProxy'

/**
 * Dynamic Gateway Client with Service Versioning & MessagePack Binary Transport
 * 
 * Connects to a single gateway endpoint.
 * All services are discovered and routed automatically by the gateway.
 * Uses BinaryWebSocketRpcTransport for automatic MessagePack wire compression.
 * 
 * Demonstrates service versioning:
 * - If gateway profile uses user@1.0.0 → use createUserServiceProxyV1
 * - If gateway profile uses user@2.0.0 → use createUserServiceProxyV2 (includes searchUsers)
 * 
 * Client doesn't know about individual service endpoints, only the gateway!
 * All messages are automatically compressed transparently via binary transport.
 * 
 * Retry middleware is automatically applied to all service calls,
 * so transient failures (like "Service not available") are automatically retried.
 */

async function testDynamicGatewayClient() {
  console.log('📱 Testing Dynamic Gateway Client with MessagePack Binary Transport\n')
  console.log('Connecting to gateway on ws://localhost:4000...')
  console.log('💾 Using BinaryWebSocketRpcTransport for automatic compression\n')

  // Single connection to gateway (with MessagePack binary transport)
  const baseTransport = new BinaryWebSocketRpcTransport('ws://localhost:4000')

  // Note: on error we will exit immediately to avoid the example stalling.

  try {
    // Connect first
    await baseTransport.connect()
    console.log('✓ Connected to gateway')
    console.log('⏳ Waiting for services to register (up to 10 seconds)...\n')

    // Fetch active profile from gateway to determine service versions
    let activeProfile = 'default'
    try {
      const profileResponse = await fetch('http://localhost:4001/api/profiles')
      const profileData = await profileResponse.json()
      activeProfile = profileData.activeProfile || 'default'
      console.log(`📋 Gateway Profile: "${activeProfile}"`)
      console.log(`   Available profiles: ${Object.keys(profileData.profiles || {}).join(', ')}\n`)
    } catch (e) {
      console.log('⚠️  Could not fetch profile info, using default\n')
    }

    // Wrap transport with middleware for resilience and auth token passing
    // BinaryWebSocketRpcTransport already handles MessagePack compression transparently
    const gatewayTransport = new MiddlewareTransport(baseTransport, [
      new AuthTokenMiddleware(),  // Automatically attach auth token to all requests
      new RetryMiddleware(10, 500, 10000)  // Retry on failure
    ])

    // Create proxies for each service
    // All requests go through the single gateway endpoint with MessagePack compression and retry logic
    const loginService = createLoginServiceProxy(gatewayTransport)
    
    // Use version-appropriate proxy based on active profile
    const userService = activeProfile === 'v2' 
      ? createUserServiceProxyV2(gatewayTransport)
      : createUserServiceProxyV1(gatewayTransport)
    
    const postService = createPostServiceProxy(gatewayTransport)
    const commentService = createCommentServiceProxy(gatewayTransport)

    // Give services a moment to complete registration before making requests
    await new Promise(r => setTimeout(r, 1000))

    // ===== AUTHENTICATION DEMO =====
    console.log('🔐 Authentication & Authorization Demo\n')
    console.log('Available Users:')
    console.log('  - alice (password: password123, role: admin)')
    console.log('  - bob (password: password456, role: user)\n')
    
    // Step 0: Attempt failed login
    console.log('Step 0: Attempt invalid login\n')
    try {
      await loginService.login({ username: 'alice', password: 'wrongpassword' })
      console.log('✗ Should have failed')
    } catch (e: any) {
      console.log('✓ Expected error:', e.message)
    }
    
    console.log()
    
    // Step 1: Login as admin
    console.log('Step 1: Login as admin (alice)\n')
    const adminLogin = await loginService.login({ username: 'alice', password: 'password123' })
    console.log('✓ Admin login successful!')
    console.log('  Username:', adminLogin.username)
    console.log('  Roles:', adminLogin.roles.join(', '))
    console.log('  Token:', adminLogin.token.slice(0, 30) + '...\n')
    
    // Set auth context with admin token for subsequent calls
    setAuthContext({
      userId: adminLogin.userId,
      username: adminLogin.username,
      roles: adminLogin.roles,
    })
    
    console.log('\n✓ Auth context set for admin\n')

    // Step 2: Admin calls listAll (should work - admin has access)
    console.log('Step 2: Admin calling user.listAll() - should succeed\n')
    const allUsers = await userService.listAll({})
    console.log('✓ Admin retrieved all users:')
    allUsers.forEach((u: any) => console.log(`  - ${u.name} (${u.email})`))
    console.log()

    // Step 3: Demo version-specific features
    if (activeProfile === 'v2') {
      console.log('Step 3: Demonstrating User Service V2 Feature - Search\n')
      const versionedService = userService as IUserServiceV2
      const searchResults = await versionedService.searchUsers({ query: 'alice' })
      console.log('✓ Search results for "alice":')
      searchResults.forEach((u: any) => console.log(`  - ${u.name} (${u.email})`))
      console.log()
    } else {
      console.log('Step 3: User Service V1 active (no search available)\n')
      console.log('   Tip: Switch to "v2" profile in gateway-config.yaml to enable searchUsers\n')
    }

    // Step 4: Login as regular user
    console.log('Step 4: Login as regular user (bob)\n')
    const userLogin = await loginService.login({ username: 'bob', password: 'password456' })
    console.log('✓ User login successful!')
    console.log('  Username:', userLogin.username)
    console.log('  Roles:', userLogin.roles.join(', '))
    console.log('  Token:', userLogin.token.slice(0, 30) + '...\n')
    
    setAuthContext({
      userId: userLogin.userId,
      username: userLogin.username,
      roles: userLogin.roles,
    })
    
    console.log('✓ Auth context updated to user role\n')

    // Step 5: User tries listAll (should fail - only admin can list)
    console.log('Step 5: Regular user attempting user.listAll() - should be DENIED\n')
    try {
      await userService.listAll({})
      console.log('✗ Unexpected success')
    } catch (e: any) {
      console.log('✓ Expected error:', e.message)
    }

    // Step 6: User can call getById (user role has access)
    console.log('\nStep 6: Regular user calling user.getById(1) - should SUCCEED\n')
    try {
      const user = await userService.getById({ id: 1 })
      console.log('✓ User retrieved specific user:', (user as any).name)
    } catch (e: any) {
      console.log('✗ Unexpected error:', e.message)
    }

    // Post service calls (for all roles)
    console.log('\n--- Post Service (via gateway) ---\n')

    const post = await postService.getById({ id: 1 })
    console.log('postService.getById({ id: 1 }):', post)

    const userPosts = await postService.getByUserId({ userId: 1 })
    console.log('postService.getByUserId({ userId: 1 }):', userPosts)

    const newPost = await postService.create({
      title: 'Dynamic Discovery',
      content: 'Discovered via gateway',
      userId: 1
    })
    console.log('postService.create(...):', newPost)

    // Comment service calls
    console.log('\n--- Comment Service (via gateway) ---\n')

    const comment = await commentService.getById({ id: 1 })
    console.log('commentService.getById({ id: 1 }):', comment)

    const postComments = await commentService.getByPostId({ postId: 1 })
    console.log('commentService.getByPostId({ postId: 1 }):', postComments)

    const newComment = await commentService.create({
      content: 'Awesome gateway!',
      postId: 1,
      userId: 1
    })
    console.log('commentService.create(...):', newComment)

    console.log('\n✓ All tests completed!')
    console.log('✓ All requests routed through single gateway endpoint')
    console.log('✓ Services discovered automatically by gateway')
    console.log('✓ Version-appropriate proxy used based on gateway profile')
    console.log('✓ Retry middleware automatically handled transient failures')
  } catch (error) {
    console.error('Error:', error)
    // Exit immediately with non-zero status to ensure the example runner doesn't stall.
    process.exit(1)
  } finally {
    // Force exit after a short timeout to ensure the example never stalls
    const forceExitTimer = setTimeout(() => process.exit(0), 1000)

    // Fire-and-forget: attempt to ask the gateway to shut down
    ;(async () => {
      try {
        const wsMod = await import('ws')
        const WebSocket = (wsMod as any).WebSocket || (wsMod as any).default || wsMod
        const ctrl = new WebSocket('ws://localhost:4000')
        ctrl.onopen = () => {
          try {
            ctrl.send(JSON.stringify({ type: 'shutdown' }))
          } catch (_) {}
          try { ctrl.close() } catch (_) {}
        }
        ctrl.onerror = () => {
          try { ctrl.close() } catch (_) {}
        }
        // Safety: close the control socket after 500ms if still open
        setTimeout(() => {
          try { ctrl.close() } catch (_) {}
        }, 500)
      } catch (err) {
        // ignore any errors attempting to signal shutdown
      }

      try {
        // Attempt a graceful disconnect but do not block final exit
        await Promise.race([
          baseTransport.disconnect(),
          new Promise<void>((res) => setTimeout(res, 400))
        ])
      } catch (err) {
        // ignore disconnect errors
      }

      // If cleanup finished quickly, clear the force exit timer and exit now
      clearTimeout(forceExitTimer)
      process.exit(0)
    })()
  }
}

testDynamicGatewayClient().catch((err) => {
  console.error('Failed to run client:', err)
  process.exit(1)
})
