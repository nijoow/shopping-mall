import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRESETS, modelAsset, presetConfig } from '../src/domain/catalog.ts';

const dir = mkdtempSync(path.join(os.tmpdir(), 'colorway-posters-'));
try {
  const jobs = ['runner', 'low'].flatMap(model =>
    PRESETS.filter(p => p.id !== 'original').map(p => {
      const config = presetConfig(model, p.id);
      return {
        name: model + '-v' + config.modelVersion + '-' + p.id,
        file: 'public' + modelAsset(config),
        colors: config.colors,
      };
    }),
  );
  const source = path.join(dir, 'colors.json');
  writeFileSync(source, JSON.stringify(jobs));
  execFileSync(
    process.env.BLENDER || 'blender',
    [
      '-b',
      '-t',
      '4',
      '--python-exit-code',
      '1',
      '--python',
      'scripts/build-colorway-posters.py',
      '--',
      source,
      dir,
    ],
    { stdio: 'inherit' },
  );
  for (const job of jobs) {
    execFileSync(process.env.IMAGE_CONVERT || 'convert', [
      path.join(dir, job.name + '.png'),
      '-quality',
      '88',
      'public/editorial/' + job.name + '.webp',
    ]);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
