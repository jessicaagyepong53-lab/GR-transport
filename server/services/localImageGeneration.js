const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { AppError } = require('../utils/errors');

const IMAGE_SIZE = 512;
const MAX_IMAGE_BYTES = 16 * 1024 * 1024;
const STARTUP_TIMEOUT_MS = 45000;
const GENERATION_TIMEOUT_MS = 10 * 60 * 1000;

function resolvePaths(env = process.env, platform = process.platform) {
  const localData = env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share');
  const home = env.GR_TRANSPORT_IMAGE_HOME ||
    path.join(localData, 'GR-Transport', 'image-gen');
  return {
    serverPath: env.GR_TRANSPORT_SD_SERVER_PATH ||
      path.join(home, 'runtime', platform === 'win32' ? 'sd-server.exe' : 'sd-server'),
    modelPath: env.GR_TRANSPORT_SD_MODEL_PATH ||
      path.join(home, 'models', 'sdxs-512-q8_0.gguf'),
    outputDir: env.GR_TRANSPORT_IMAGE_OUTPUT_DIR ||
      path.join(home, 'generated'),
    backend: env.GR_TRANSPORT_SD_BACKEND || 'cpu'
  };
}

function reserveLoopbackPort() {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const { port } = listener.address();
      listener.close(error => error ? reject(error) : resolve(port));
    });
  });
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

function assertImageId(imageId) {
  if (typeof imageId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(imageId)) {
    throw new AppError('Invalid generated image id', 400);
  }
}

function createLocalImageGenerator(options = {}) {
  const fileSystem = options.fs || fs;
  const spawnProcess = options.spawn || spawn;
  const fetchImpl = options.fetch || ((...args) => global.fetch(...args));
  const paths = options.paths || resolvePaths(options.env, options.platform);
  let serverProcess = null;
  let serverUrl = null;
  let serverStartup = null;

  async function checkInstallation() {
    for (const [label, filePath] of [
      ['runtime', paths.serverPath],
      ['model', paths.modelPath]
    ]) {
      try {
        await fileSystem.access(filePath);
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
        throw new AppError(
          `Local image generation is not installed (${label} missing). Run scripts\\install-local-image-generator.ps1 on the computer running GR-Transport.`,
          503
        );
      }
    }
  }

  async function startServer() {
    await checkInstallation();
    const port = await reserveLoopbackPort();
    const address = `http://127.0.0.1:${port}`;
    let startupError = null;
    let stderr = '';
    const child = spawnProcess(paths.serverPath, [
      '--listen-ip', '127.0.0.1',
      '--listen-port', String(port),
      '--model', paths.modelPath,
      '--backend', paths.backend
    ], {
      cwd: path.dirname(paths.serverPath),
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe']
    });
    serverProcess = child;
    child.stderr?.on('data', chunk => {
      stderr = (stderr + chunk.toString()).slice(-4000);
    });
    child.once('error', error => { startupError = error; });
    child.once('exit', () => {
      if (serverProcess === child) {
        serverProcess = null;
        serverUrl = null;
      }
    });

    const deadline = Date.now() + STARTUP_TIMEOUT_MS;
    let lastError = null;
    while (Date.now() < deadline) {
      if (startupError || child.exitCode !== null) {
        const detail = startupError?.message || stderr.trim();
        throw new AppError(
          `The local image generator could not start${detail ? `: ${detail.slice(-500)}` : ''}`,
          503
        );
      }
      try {
        const response = await fetchImpl(`${address}/sdcpp/v1/capabilities`, {
          signal: AbortSignal.timeout(1000)
        });
        if (response.ok) {
          serverUrl = address;
          return address;
        }
        lastError = new Error(`HTTP ${response.status}`);
      } catch (error) {
        lastError = error;
      }
      await delay(250);
    }
    child.kill();
    serverProcess = null;
    const detail = stderr.trim() || lastError?.message;
    throw new AppError(
      `The local image generator did not become ready${detail ? `: ${detail.slice(-500)}` : ''}`,
      503
    );
  }

  async function ensureServer() {
    if (serverProcess && serverProcess.exitCode === null && serverUrl) return serverUrl;
    if (!serverStartup) {
      serverStartup = startServer().finally(() => { serverStartup = null; });
    }
    return serverStartup;
  }

  async function generateImage(prompt) {
    await checkInstallation();
    const address = await ensureServer();
    let response;
    try {
      response = await fetchImpl(`${address}/sdapi/v1/txt2img`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          width: IMAGE_SIZE,
          height: IMAGE_SIZE,
          steps: 1,
          cfg_scale: 1,
          seed: -1,
          batch_size: 1
        }),
        signal: AbortSignal.timeout(GENERATION_TIMEOUT_MS)
      });
    } catch (error) {
      throw new AppError(
        `The local image generator could not be reached${error?.message ? `: ${error.message}` : ''}`,
        503
      );
    }
    if (!response.ok) {
      const detail = (await response.text()).trim();
      throw new AppError(
        `Local image generation failed${detail ? `: ${detail.slice(0, 500)}` : ` (HTTP ${response.status})`}`,
        502
      );
    }

    let result;
    try {
      result = await response.json();
    } catch {
      throw new AppError('The local image generator returned an unreadable response', 502);
    }
    const encodedImage = result?.images?.[0];
    if (typeof encodedImage !== 'string') {
      throw new AppError('The local image generator returned no image', 502);
    }
    const base64 = encodedImage.replace(/^data:image\/png;base64,/i, '');
    if (!base64 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
      throw new AppError('The local image generator returned invalid image data', 502);
    }
    const image = Buffer.from(base64, 'base64');
    if (image.length > MAX_IMAGE_BYTES) {
      throw new AppError('The generated image exceeds the local storage limit', 502);
    }
    if (!image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
      throw new AppError('The local image generator did not return a PNG image', 502);
    }

    const imageId = randomUUID();
    await fileSystem.mkdir(paths.outputDir, { recursive: true });
    await fileSystem.writeFile(path.join(paths.outputDir, `${imageId}.png`), image, { flag: 'wx' });
    return { imageId, width: IMAGE_SIZE, height: IMAGE_SIZE };
  }

  async function readImage(imageId) {
    assertImageId(imageId);
    try {
      return await fileSystem.readFile(path.join(paths.outputDir, `${imageId}.png`));
    } catch (error) {
      if (error.code === 'ENOENT') throw new AppError('Generated image not found', 404);
      throw error;
    }
  }

  async function deleteImage(imageId) {
    assertImageId(imageId);
    await fileSystem.rm(path.join(paths.outputDir, `${imageId}.png`), { force: true });
  }

  function stop() {
    if (serverProcess && serverProcess.exitCode === null) serverProcess.kill();
    serverProcess = null;
    serverUrl = null;
  }

  return { generateImage, readImage, deleteImage, stop };
}

const localImageGenerator = createLocalImageGenerator();
process.once('exit', localImageGenerator.stop);

module.exports = { createLocalImageGenerator, localImageGenerator, resolvePaths };
