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
  // Look for URLs in the output
  const urlMatch = output.match(/https:\/\/[a-zA-Z0-9-]+\.(trycloudflare\.com|cfargotunnel\.com)/);
  return urlMatch ? urlMatch[0] : null;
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
        const url = extractTunnelUrl(output);
        if (url) {
          webUrl = url;
          webResolved = true;
          log(`\n✓ Web tunnel ready: ${webUrl}`, 'green');
          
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
  if (hasCloudflared) {
    await startTunnels();
  } else {
    log('\n⚠️  Skipping tunnel setup (cloudflared not found)', 'yellow');
  }
  
  log('\n✅ All services started!', 'green');
  log('\n📝 Services running:', 'bright');
  log('  • Next.js: http://localhost:3000', 'cyan');
  log('  • WebSocket: ws://localhost:8080', 'cyan');
  if (hasCloudflared) {
    log('  • Cloudflare tunnels active', 'cyan');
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

