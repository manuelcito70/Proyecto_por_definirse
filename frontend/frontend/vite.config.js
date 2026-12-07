import fs from 'node:fs'
import os from 'node:os'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const require = createRequire(import.meta.url)
// Normaliza junctions/symlinks en Windows (ej. Desktop\cosas -> D:\cosas) para que `vite build` no sobrescriba index.html
const projectRoot = fs.realpathSync(fileURLToPath(new URL('.', import.meta.url)))

const VIRTUAL_IFACE_RE = /vmware|vmnet|virtualbox|vbox|vethernet|hyper-v|wsl|docker|loopback|tailscale|zerotier/i

/**
 * Selecciona la URL de red más probable para dispositivos en la misma LAN/Wi-Fi,
 * evitando adaptadores virtuales (VMware, Hyper-V, VirtualBox) cuando hay uno real.
 */
function pickPrimaryNetworkUrl(networkUrls = []) {
  const ipToIface = new Map()
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const addr of addrs || []) {
      if (addr.family === 'IPv4' && !addr.internal) {
        ipToIface.set(addr.address, name)
      }
    }
  }

  const scoreUrl = (url) => {
    try {
      const host = new URL(url).hostname
      const iface = ipToIface.get(host) || ''
      if (VIRTUAL_IFACE_RE.test(iface) || host === '192.168.56.1') return 0
      if (/wi-?fi|wlan|wireless/i.test(iface)) return 3
      if (/ethernet|en\d|eth\d/i.test(iface)) return 2
      return 1
    } catch {
      return 0
    }
  }

  const bestUrl = [...networkUrls].sort((a, b) => scoreUrl(b) - scoreUrl(a))[0]
  if (!bestUrl) return null
  let ifaceName = 'Red'
  try {
    ifaceName = ipToIface.get(new URL(bestUrl).hostname) || 'Red'
  } catch {
    ifaceName = 'Red'
  }
  return { url: bestUrl, iface: ifaceName }
}

/**
 * Imprime en la terminal el código QR de acceso cada vez que Vite muestra los enlaces.
 */
function terminalQrPlugin() {
  let QRCode = null
  try {
    QRCode = require('qrcode')
  } catch {
    QRCode = null
  }

  const attachQrPrinter = (server) => {
    const originalPrintUrls = server.printUrls.bind(server)
    server.printUrls = () => {
      originalPrintUrls()
      const primary = pickPrimaryNetworkUrl(server.resolvedUrls?.network)
      const targetUrl = primary?.url || server.resolvedUrls?.local?.[0]
      if (!targetUrl) return

      if (!QRCode) {
        console.log('\n  ⚠️  Instala dependencias ("npm install") para ver el QR en la terminal.\n')
        return
      }

      QRCode.toString(targetUrl, { type: 'terminal', small: true }, (err, qr) => {
        if (err || !qr) return
        const etiqueta = primary ? `${primary.iface}` : 'Local'
        console.log(`\n  📱 QR ${etiqueta} para abrir en celular (${targetUrl}):`)
        console.log(qr.split('\n').map((line) => `  ${line}`).join('\n'))
      })
    }
  }

  return {
    name: 'terminal-qr',
    configureServer: attachQrPrinter,
    configurePreviewServer: attachQrPrinter
  }
}

// https://vite.dev/config/
export default defineConfig({
  root: projectRoot,
  plugins: [react(), terminalQrPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      },
      '/uploads': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
})
