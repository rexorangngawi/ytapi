import { spawnSync } from 'node:child_process';

async function resolveFfmpeg() {
  if (process.env.FFMPEG_PATH) return { bin: process.env.FFMPEG_PATH, source: 'custom path' };
  try {
    const mod = await import('ffmpeg-static');
    if (mod.default) return { bin: mod.default, source: 'bundled' };
  } catch {}
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  return probe.error ? { bin: null, source: null } : { bin: 'ffmpeg', source: 'system' };
}

const resolved = await resolveFfmpeg();
export const FFMPEG_BIN = resolved.bin;
export const FFMPEG_SOURCE = resolved.source;
