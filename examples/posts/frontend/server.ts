import http from 'http'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

/**
 * Frontend Web Server
 * 
 * Serves the HTML frontend on http://localhost:3000
 * The frontend connects to the WebSocket gateway on ws://localhost:4000
 * 
 * Uses Node.js built-in http module - no external dependencies needed
 */

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.join(__dirname, '../../../')

const PORT = 3000

// Helper to get MIME type
function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  const mimeTypes: { [key: string]: string } = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.ts': 'application/javascript; charset=utf-8',
    '.json': 'application/json',
    '.css': 'text/css',
    '.txt': 'text/plain',
    '.svg': 'image/svg+xml'
  }
  return mimeTypes[ext] || 'application/octet-stream'
}

// Create HTTP server
const server = http.createServer(async (req, res) => {
  // Set CORS headers for development
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') {
    res.writeHead(200)
    res.end()
    return
  }

  try {
    // Serve login page
    if (req.url === '/' || req.url === '' || req.url === '/login' || req.url === '/login.html') {
      const htmlPath = path.join(__dirname, 'login.html')
      const html = fs.readFileSync(htmlPath, 'utf-8')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }

    // Serve app page (dashboard)
    if (req.url === '/app' || req.url === '/app.html') {
      const htmlPath = path.join(__dirname, 'app.html')
      const html = fs.readFileSync(htmlPath, 'utf-8')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }

    // Serve dashboard at /dashboard
    if (req.url === '/dashboard' || req.url === '/dashboard.html') {
      const htmlPath = path.join(__dirname, 'dashboard.html')
      const html = fs.readFileSync(htmlPath, 'utf-8')
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(html)
      return
    }

    // Serve local frontend JS files (dashboard.js, app.js)
    if (req.url?.startsWith('/') && (req.url.endsWith('.js') || req.url.endsWith('.css'))) {
      const fileName = path.basename(req.url)
      const filePath = path.join(__dirname, fileName)
      
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath)
        const mimeType = getMimeType(filePath)
        res.writeHead(200, { 'Content-Type': mimeType })
        res.end(content)
        return
      }
    }

    // Serve frontend assets (CSS, JS)
    if (req.url?.startsWith('/frontend/')) {
      let filePath = path.join(__dirname, req.url.replace('/frontend/', ''))
      
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath)
        const mimeType = getMimeType(filePath)
        res.writeHead(200, { 'Content-Type': mimeType })
        res.end(content)
        return
      }
    }

    // Serve built packages from dist folders
    if (req.url?.startsWith('/dist/')) {
      let filePath = path.join(rootDir, req.url)
      
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath)
        const mimeType = getMimeType(filePath)
        res.writeHead(200, { 'Content-Type': mimeType })
        res.end(content)
        return
      }
    }

    // Also serve source packages (allow /packages/* to map to dist files)
    if (req.url?.startsWith('/packages/')) {
      let filePath = path.join(rootDir, req.url)
      
      // Try to serve the file if it exists
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath)
        const mimeType = getMimeType(filePath)
        res.writeHead(200, { 'Content-Type': mimeType })
        res.end(content)
        return
      }

      // If requesting .js, try .ts first
      if (filePath.endsWith('.js')) {
        const tsPath = filePath.replace(/\.js$/, '.ts')
        if (fs.existsSync(tsPath)) {
          const content = fs.readFileSync(tsPath, 'utf-8')
          res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' })
          res.end(content)
          return
        }
      }
    }

    // Health check endpoint
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'ok', timestamp: new Date().toISOString() }))
      return
    }

    // 404 for everything else
    res.writeHead(404, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Not found: ' + req.url }))
  } catch (error) {
    console.error('Server error:', error)
    res.writeHead(500, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ error: 'Internal server error' }))
  }
})

// Start the server
server.listen(PORT, () => {
  console.log(`\n🌐 Frontend Web Server`)
  console.log(`📄 http://localhost:${PORT}`)
  console.log(`✓ Open this URL in your browser to access the frontend\n`)
})

// Graceful shutdown
const shutdown = () => {
  console.log('\n\n🛑 Frontend Web Server shutting down...')
  server.close(() => {
    console.log('✓ Server closed')
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
