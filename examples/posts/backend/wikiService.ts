import { startService, applyAuthMiddleware } from '../../../packages/runtime/src/index'

/**
 * Wiki Service - Markdown-based documentation system
 * 
 * Serves wiki pages as markdown content with mermaid diagram support
 * Stores wiki pages in memory (could be extended with persistence)
 * 
 * Methods:
 * - listPages() - Get all wiki pages
 * - getPage(slug) - Get specific page content
 * - createPage(slug, title, content) - Create new wiki page
 * - updatePage(slug, content) - Update existing page
 * - deletePage(slug) - Delete a page
 */

interface WikiPage {
  slug: string
  title: string
  content: string
  createdAt: string
  updatedAt: string
}

class WikiService {
  private pages: Map<string, WikiPage> = new Map()

  constructor() {
    // Initialize with some example pages
    this.initializeExamplePages()
  }

  private initializeExamplePages(): void {
    // Architecture page
    this.pages.set('architecture', {
      slug: 'architecture',
      title: 'System Architecture',
      content: `# System Architecture

## Overview

tsMesh is a service mesh implementation with the following components:

\`\`\`mermaid
graph TB
    A["Client Browser"]
    B["WebSocket Gateway"]
    C["User Service v1/v2"]
    D["Login Service"]
    E["Post Service"]
    F["Comment Service"]
    G["Telemetry Service"]
    
    A -->|JSON-RPC| B
    B --> C
    B --> D
    B --> E
    B --> F
    B --> G
    
    C --> G
    D --> G
    E --> G
    F --> G
\`\`\`

## Service Versions

- **User Service**: v1.0.0 (basic operations), v2.0.0 (with search)
- **Login Service**: v1.0.0
- **Post Service**: v1.0.0
- **Comment Service**: v1.0.0
- **Telemetry Service**: v1.0.0

## Communication Flow

1. Client connects to Gateway via WebSocket
2. Client sends JSON-RPC requests
3. Gateway routes to appropriate service version
4. Service processes and responds
5. Services report metrics to Telemetry Service
`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })

    // Getting Started page
    this.pages.set('getting-started', {
      slug: 'getting-started',
      title: 'Getting Started',
      content: `# Getting Started with tsMesh

## Prerequisites

- Node.js 18+
- npm or yarn

## Installation

\`\`\`bash
npm install
\`\`\`

## Starting Services

Run in separate terminals:

\`\`\`bash
# Terminal 1: Start Gateway
npx tsx examples/posts/backend/gatewayServer.ts

# Terminal 2: Start User Service v1
npx tsx examples/posts/backend/userService.ts

# Terminal 3: Start User Service v2
npx tsx examples/posts/backend/userServiceV2.ts

# Terminal 4: Start Login Service
npx tsx examples/posts/backend/loginService.ts

# Terminal 5: Start Post Service
npx tsx examples/posts/backend/postService.ts

# Terminal 6: Start Comment Service
npx tsx examples/posts/backend/commentService.ts

# Terminal 7: Start Telemetry Service
npx tsx examples/posts/backend/telemetryService.ts
\`\`\`

## Access the UI

Open http://localhost:3000 in your browser.

## Features

- 📊 **Telemetry**: Real-time service metrics and monitoring
- ⚙️ **Configuration**: View gateway configuration and service versions
- 🔍 **Service Discovery**: See all registered services and methods
- 🔄 **Service Versioning**: Route to different service versions
- 📝 **Feed**: User authentication and post management
`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })

    // Telemetry page
    this.pages.set('telemetry', {
      slug: 'telemetry',
      title: 'Telemetry System',
      content: `# Telemetry System

## Overview

The telemetry system provides real-time monitoring of all service calls.

## Data Collection

Services automatically track:
- Request count per method
- Success/failure rates
- Latency (min, max, average)
- Total duration

## Chart Types

### Requests Over Time
Shows total requests across all services per 1-second window.

### Latency Over Time
Shows average latency per 1-second window.

### Service Comparison
Shows per-service request counts with color-coded legend.

## Rolling Window

Each data point represents a 1-second window:
- Window count = current total - previous total
- No cumulative totals on the charts
- Fresh metrics every second

## Filtering

The telemetry service itself is excluded from charts and displays.
Only business services (user, post, comment, login) are shown.
`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })
  }

  /**
   * List all wiki pages
   */
  async listPages(): Promise<Array<{ slug: string; title: string; updatedAt: string }>> {
    return Array.from(this.pages.values()).map(page => ({
      slug: page.slug,
      title: page.title,
      updatedAt: page.updatedAt
    }))
  }

  /**
   * Get a specific page by slug
   */
  async getPage(params: { slug: string }): Promise<WikiPage | null> {
    const page = this.pages.get(params.slug)
    if (!page) {
      return null
    }
    return page
  }

  /**
   * Create a new wiki page
   */
  async createPage(params: { slug: string; title: string; content: string }): Promise<WikiPage> {
    if (this.pages.has(params.slug)) {
      throw new Error(`Page "${params.slug}" already exists`)
    }

    const page: WikiPage = {
      slug: params.slug,
      title: params.title,
      content: params.content,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }

    this.pages.set(params.slug, page)
    return page
  }

  /**
   * Update an existing wiki page
   */
  async updatePage(params: { slug: string; content: string }): Promise<WikiPage> {
    const page = this.pages.get(params.slug)
    if (!page) {
      throw new Error(`Page "${params.slug}" not found`)
    }

    page.content = params.content
    page.updatedAt = new Date().toISOString()
    this.pages.set(params.slug, page)
    return page
  }

  /**
   * Delete a wiki page
   */
  async deletePage(params: { slug: string }): Promise<{ success: boolean }> {
    if (!this.pages.has(params.slug)) {
      throw new Error(`Page "${params.slug}" not found`)
    }

    this.pages.delete(params.slug)
    return { success: true }
  }

  /**
   * Get auth configuration for this service
   */
  getAuthConfig(): Array<{ method: string; roles: string[] }> {
    return [
      {
        method: 'listPages',
        roles: [] // Public
      },
      {
        method: 'getPage',
        roles: [] // Public
      },
      {
        method: 'createPage',
        roles: ['admin'] // Admin only
      },
      {
        method: 'updatePage',
        roles: ['admin'] // Admin only
      },
      {
        method: 'deletePage',
        roles: ['admin'] // Admin only
      }
    ]
  }
}

// Create and export the singleton wiki service
const wikiService = new WikiService()

// Apply auth middleware if available
applyAuthMiddleware(wikiService, wikiService.getAuthConfig())

// Start the service
startService('wiki', wikiService, { version: '1.0.0' }).catch((err) => {
  console.error('Failed to start Wiki Service:', err)
  setTimeout(() => process.exit(1), 500)
})

export { WikiService, wikiService }
