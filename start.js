#!/usr/bin/env node

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

let nextDevProcess = null;
let wsServerProcess = null;
let tunnelWebProcess = null;
let tunnelWsProcess = null;

// Colors for console output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  red: '\x1b[31m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function checkCloudflared() {
  return new Promise((resolve) => {
    const check = spawn('cloudflared', ['--version'], { shell: true });
    check.on('close', (code) => {
      resolve(code === 0);
    });
    check.on('error', () => {
      resolve(false);
    });
  });
}

function extractTunnelUrl(output) {
  // Look for tunnel URLs in the output - be very specific to avoid upgrade pages
  // Cloudflare tunnel URLs typically look like: https://random-string.trycloudflare.com
  // The actual tunnel URL is usually just the domain with no path
  
  // First, try to find URLs that are JUST the domain (no path at all)
  // These are most likely the actual tunnel URLs
  const domainOnlyPattern = /https:\/\/[a-zA-Z0-9-]+\.(trycloudflare\.com|cfargotunnel\.com)(?:\s|$|"|'|\))/g;
  const domainOnlyMatches = output.match(domainOnlyPattern);
  if (domainOnlyMatches) {
    for (const url of domainOnlyMatches) {
      const cleanUrl = url.trim().replace(/["')\s]+$/, ''); // Remove trailing quotes/parens/whitespace
      // Double-check it's just the domain
      if (cleanUrl.split('/').length === 3) { // protocol + empty + domain
        return cleanUrl;
      }
    }
  }
  
  // If no domain-only URLs found, look for URLs with minimal paths
  // But strictly filter out upgrade/help pages
  const lines = output.split('\n');
  for (const line of lines) {
    const urlMatches = line.match(/https:\/\/[a-zA-Z0-9-]+\.(trycloudflare\.com|cfargotunnel\.com)([^\s"']*)/g);
    if (urlMatches) {
      for (const url of urlMatches) {
        const cleanUrl = url.trim();
        // Strictly reject any URLs with problematic paths
        if (cleanUrl.includes('/upgrade') || 
            cleanUrl.includes('/help') || 
            cleanUrl.includes('/docs') ||
            cleanUrl.includes('/support') ||
            cleanUrl.includes('?') ||
            cleanUrl.includes('&')) {
          continue;
        }
        // Prefer URLs with no path or very short paths
        const urlParts = cleanUrl.split('/');
        if (urlParts.length <= 3) { // Just protocol + domain (no path)
          return cleanUrl;
        }
      }
    }
  }
  
  // Last resort: find any tunnel URL and filter aggressively
  const allUrls = output.match(/https:\/\/[a-zA-Z0-9-]+\.(trycloudflare\.com|cfargotunnel\.com)[^\s"']*/g);
  if (allUrls) {
    const validUrls = allUrls
      .map(url => url.trim())
      .filter(url => {
        const lower = url.toLowerCase();
        return !lower.includes('/upgrade') && 
               !lower.includes('/help') && 
               !lower.includes('/docs') &&
               !lower.includes('/support') &&
               !url.includes('?') &&
               !url.includes('&');
      })
      .sort((a, b) => {
        // Prefer URLs with fewer path segments
        const aParts = a.split('/').length;
        const bParts = b.split('/').length;
        if (aParts !== bParts) return aParts - bParts;
        // If same number of parts, prefer shorter URLs
        return a.length - b.length;
      });
    
    if (validUrls.length > 0) {
      return validUrls[0];
    }
  }
  
  return null;
}

function updateEnvFile(webUrl, wsUrl) {
  const envPath = path.join(process.cwd(), '.env.local');
  let envContent = '';
  
  // Read existing .env.local if it exists
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf8');
  }
  
  // Update or add NEXT_PUBLIC_WS_URL
  if (wsUrl) {
    const wsRegex = /^NEXT_PUBLIC_WS_URL=.*$/m;
    if (wsRegex.test(envContent)) {
      envContent = envContent.replace(wsRegex, `NEXT_PUBLIC_WS_URL=${wsUrl.replace('https://', 'wss://')}`);
    } else {
      envContent += `\nNEXT_PUBLIC_WS_URL=${wsUrl.replace('https://', 'wss://')}\n`;
    }
  }
  
  // Write back to file
  fs.writeFileSync(envPath, envContent.trim() + '\n', 'utf8');
  log(`✓ Updated .env.local with tunnel URLs`, 'green');
}

async function startTunnels() {
  log('\n🌐 Starting Cloudflare tunnels...', 'cyan');
  
  return new Promise((resolve) => {
    let webUrl = null;
    let wsUrl = null;
    let webResolved = false;
    let wsResolved = false;
    
    // Start web tunnel (port 3000)
    tunnelWebProcess = spawn('cloudflared', ['tunnel', '--url', 'http://localhost:3000'], {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    
    tunnelWebProcess.stdout.on('data', (data) => {
      const output = data.toString();
      process.stdout.write(`[Web Tunnel] ${output}`);
      
      if (!webResolved) {
        // Look for the actual tunnel URL - cloudflared usually shows it with "https://"
        // Common patterns in cloudflared output:
        // - "https://xyz.trycloudflare.com" (standalone)
        // - "Visit https://xyz.trycloudflare.com"
        // - "https://xyz.trycloudflare.com is being served"
        const url = extractTunnelUrl(output);
        if (url) {
          webUrl = url;
          webResolved = true;
          log(`\n✓ Web tunnel ready: ${webUrl}`, 'green');
          log(`   📌 This is the correct URL to use (ignore any upgrade/help pages)`, 'cyan');
          
          if (wsResolved) {
            updateEnvFile(webUrl, wsUrl);
            resolve({ webUrl, wsUrl });
          }
        }
      }
    });
    
    tunnelWebProcess.stderr.on('data', (data) => {
      const output = data.toString();
      process.stderr.write(`[Web Tunnel] ${output}`);
      
      if (!webResolved) {
        const url = extractTunnelUrl(output);
        if (url) {
          webUrl = url;
          webResolved = true;
          log(`\n✓ Web tunnel ready: ${webUrl}`, 'green');
          log(`   📌 This is the correct URL to use (ignore any upgrade/help pages)`, 'cyan');
          
          if (wsResolved) {
            updateEnvFile(webUrl, wsUrl);
            resolve({ webUrl, wsUrl });
          }
        }
      }
    });
    
    // Start WebSocket tunnel (port 8080)
    tunnelWsProcess = spawn('cloudflared', ['tunnel', '--url', 'http://localhost:8080'], {
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    
    tunnelWsProcess.stdout.on('data', (data) => {
      const output = data.toString();
      process.stdout.write(`[WS Tunnel] ${output}`);
      
      if (!wsResolved) {
        const url = extractTunnelUrl(output);
        if (url) {
          wsUrl = url;
          wsResolved = true;
          log(`\n✓ WebSocket tunnel ready: ${wsUrl}`, 'green');
          
          if (webResolved) {
            updateEnvFile(webUrl, wsUrl);
            resolve({ webUrl, wsUrl });
          }
        }
      }
    });
    
    tunnelWsProcess.stderr.on('data', (data) => {
      const output = data.toString();
      process.stderr.write(`[WS Tunnel] ${output}`);
      
      if (!wsResolved) {
        const url = extractTunnelUrl(output);
        if (url) {
          wsUrl = url;
          wsResolved = true;
          log(`\n✓ WebSocket tunnel ready: ${wsUrl}`, 'green');
          
          if (webResolved) {
            updateEnvFile(webUrl, wsUrl);
            resolve({ webUrl, wsUrl });
          }
        }
      }
    });
    
    // Timeout after 30 seconds
    setTimeout(() => {
      if (!webResolved || !wsResolved) {
        log('\n⚠️  Tunnel URLs not detected automatically. Please check the output above.', 'yellow');
        log('You may need to manually update .env.local with the tunnel URLs.', 'yellow');
        resolve({ webUrl, wsUrl });
      }
    }, 30000);
  });
}

function cleanup() {
  log('\n\n🛑 Shutting down services...', 'yellow');
  
  if (nextDevProcess) {
    nextDevProcess.kill();
  }
  if (wsServerProcess) {
    wsServerProcess.kill();
  }
  if (tunnelWebProcess) {
    tunnelWebProcess.kill();
  }
  if (tunnelWsProcess) {
    tunnelWsProcess.kill();
  }
  
  log('✓ All services stopped', 'green');
  process.exit(0);
}

async function main() {
  log('🚀 Starting Secruxity...\n', 'bright');
  
  // Check for cloudflared
  const hasCloudflared = await checkCloudflared();
  if (!hasCloudflared) {
    log('⚠️  cloudflared not found. Tunnels will not be started.', 'yellow');
    log('Install from: https://developers.cloudflare.com/cloudflare-one/connections/connect-apps/install-and-setup/installation/', 'yellow');
  }
  
  // Start Next.js dev server
  log('📦 Starting Next.js dev server...', 'cyan');
  nextDevProcess = spawn('npm', ['run', 'dev'], {
    shell: true,
    stdio: 'inherit',
    cwd: process.cwd()
  });
  
  // Wait a bit for Next.js to start
  await new Promise(resolve => setTimeout(resolve, 3000));
  
  // Start WebSocket server
  log('\n🔌 Starting WebSocket server...', 'cyan');
  wsServerProcess = spawn('npm', ['run', 'server'], {
    shell: true,
    stdio: 'inherit',
    cwd: process.cwd()
  });
  
  // Wait a bit for WebSocket server to start
  await new Promise(resolve => setTimeout(resolve, 2000));
  
  // Start tunnels if cloudflared is available
  let tunnelInfo = null;
  if (hasCloudflared) {
    tunnelInfo = await startTunnels();
  } else {
    log('\n⚠️  Skipping tunnel setup (cloudflared not found)', 'yellow');
  }
  
  log('\n✅ All services started!', 'green');
  log('\n📝 Services running:', 'bright');
  log('  • Next.js: http://localhost:3000', 'cyan');
  log('  • WebSocket: ws://localhost:8080', 'cyan');
  
  // Show tunnel URLs if available
  if (tunnelInfo && tunnelInfo.webUrl) {
    log('\n🌐 Tunnel URLs:', 'bright');
    log(`  • Web App: ${tunnelInfo.webUrl}`, 'green');
    if (tunnelInfo.wsUrl && tunnelInfo.wsUrl !== tunnelInfo.webUrl) {
      log(`  • WebSocket: ${tunnelInfo.wsUrl}`, 'green');
    }
    log('\n💡 IMPORTANT: Use the Web App URL above (the one starting with https://)', 'yellow');
    log('   ⚠️  Do NOT use any URLs that lead to upgrade/help pages', 'yellow');
    log('   📌 The correct URL should be just the domain (e.g., https://xyz.trycloudflare.com)', 'cyan');
    log('   🔗 Copy and paste the "Web App" URL above into your browser', 'cyan');
  } else if (hasCloudflared) {
    log('  • Cloudflare tunnels active (check output above for URLs)', 'cyan');
    log('  ⚠️  If you see an "upgrade required" page, look for the actual tunnel URL in the output above', 'yellow');
  }
  
  log('\n💡 Press Ctrl+C to stop all services\n', 'yellow');
  
  // Handle cleanup on exit
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

main().catch((error) => {
  log(`\n❌ Error: ${error.message}`, 'red');
  cleanup();
  process.exit(1);
});

