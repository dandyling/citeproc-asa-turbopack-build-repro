// Smoke test: verifies the repro still reproduces the bug.
//   1. dev mode → bibliography renders, no error
//   2. prod build (default turbopackMinify) → TypeError reading '2' from page_mangler
//   3. prod build with experimental.turbopackMinify=false → bibliography renders
//
// Run with: node test.cjs

const { spawn, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const puppeteer = require('puppeteer')

const PORT = 3210
const URL = `http://localhost:${PORT}/`
const EXPECTED_ERR = /Cannot read properties of null \(reading '2'\)/
const EXPECTED_STACK = /page_mangler/
const CONFIG_PATH = path.join(__dirname, 'next.config.ts')
const ORIGINAL_CONFIG = fs.readFileSync(CONFIG_PATH, 'utf8')

function startServer(cmd, args) {
    const proc = spawn(cmd, args, {
        env: { ...process.env, PORT: String(PORT) },
        stdio: ['ignore', 'pipe', 'pipe']
    })
    return new Promise((resolve, reject) => {
        let stderr = ''
        const onLine = (buf) => {
            const s = buf.toString()
            stderr += s
            if (/Ready in|started server on/i.test(s)) resolve(proc)
        }
        proc.stdout.on('data', onLine)
        proc.stderr.on('data', onLine)
        proc.on('exit', (code) => {
            if (code !== 0)
                reject(new Error(`server exited early: ${stderr}`))
        })
        setTimeout(
            () =>
                reject(
                    new Error(`server did not become ready:\n${stderr}`)
                ),
            120000
        )
    })
}

async function probe() {
    const browser = await puppeteer.launch({ headless: 'new' })
    const page = await browser.newPage()
    await page.goto(URL, { waitUntil: 'networkidle0', timeout: 30000 })
    await new Promise((r) => setTimeout(r, 1500))
    const errText = await page
        .$eval('pre[style*="red"]', (el) => el.textContent)
        .catch(() => '')
    const outText = await page
        .$eval('pre:not([style*="red"])', (el) => el.textContent)
        .catch(() => '')
    await browser.close()
    return { errText, outText }
}

async function kill(proc) {
    if (!proc || proc.exitCode !== null) return
    proc.kill('SIGTERM')
    await new Promise((r) => setTimeout(r, 500))
    if (proc.exitCode === null) proc.kill('SIGKILL')
}

function build() {
    execSync('npx next build', { stdio: 'inherit' })
}

function setConfig(turbopackMinify) {
    const replacement =
        turbopackMinify === false
            ? `const nextConfig: NextConfig = {\n    experimental: { turbopackMinify: false }\n}\n`
            : `const nextConfig: NextConfig = {\n    // default — turbopackMinify on\n}\n`
    const next = ORIGINAL_CONFIG.replace(
        /const nextConfig: NextConfig = \{[\s\S]*?\n\}\n/,
        replacement
    )
    fs.writeFileSync(CONFIG_PATH, next)
}

function restoreConfig() {
    fs.writeFileSync(CONFIG_PATH, ORIGINAL_CONFIG)
}

async function run() {
    let dev, prod
    let failed = false
    try {
        // Step 1: dev mode
        console.log('--- 1. dev mode ---')
        dev = await startServer('npx', ['next', 'dev', '-p', String(PORT)])
        let r = await probe()
        if (r.errText && r.errText.trim() !== '(none)') {
            console.error(`FAIL dev: unexpected error in DOM:\n${r.errText}`)
            failed = true
        } else if (!/Doe, Jane\. 2024/.test(r.outText)) {
            console.error(
                `FAIL dev: bibliography did not render:\n${r.outText}`
            )
            failed = true
        } else {
            console.log('OK dev: bibliography rendered without error')
        }
        await kill(dev)

        // Step 2: prod with default turbopackMinify (= true)
        console.log('--- 2. prod (default turbopackMinify) ---')
        build()
        prod = await startServer('npx', [
            'next',
            'start',
            '-p',
            String(PORT)
        ])
        r = await probe()
        if (
            !EXPECTED_ERR.test(r.errText) ||
            !EXPECTED_STACK.test(r.errText)
        ) {
            console.error(
                `FAIL prod: expected TypeError with page_mangler stack frame.\n` +
                    `Error block:\n${r.errText}\nOutput block:\n${r.outText}`
            )
            failed = true
        } else {
            console.log(
                'OK prod: bug still reproduces (TypeError at page_mangler)'
            )
        }
        await kill(prod)

        // Step 3: prod with experimental.turbopackMinify = false
        console.log('--- 3. prod (turbopackMinify=false) ---')
        setConfig(false)
        try {
            build()
            prod = await startServer('npx', [
                'next',
                'start',
                '-p',
                String(PORT)
            ])
            r = await probe()
            if (r.errText && r.errText.trim() !== '(none)') {
                console.error(
                    `FAIL prod-no-minify: unexpected error in DOM:\n${r.errText}`
                )
                failed = true
            } else if (!/Doe, Jane\. 2024/.test(r.outText)) {
                console.error(
                    `FAIL prod-no-minify: bibliography did not render:\n${r.outText}`
                )
                failed = true
            } else {
                console.log(
                    'OK prod-no-minify: bibliography rendered without error'
                )
            }
        } finally {
            restoreConfig()
        }
    } catch (e) {
        console.error('test runner error:', e)
        failed = true
    } finally {
        await kill(dev)
        await kill(prod)
        restoreConfig()
    }
    process.exit(failed ? 1 : 0)
}

run()
