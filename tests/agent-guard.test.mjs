import test from 'node:test';
import assert from 'node:assert/strict';
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { checkShell, checkWritePath, checkEncoding } from '../scripts/hooks/agent-guard.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CLI = join(ROOT, 'scripts/hooks/agent-guard.mjs');

const denied = [
  'hdc uninstall com.app.nianji',
  'hdc -t X uninstall com.app.nianji',
  'hdc -l 3 -t X uninstall com.app.nianji',
  'hdc -t "a b" uninstall com.app.nianji',
  '& $hdc -t $Target uninstall com.app.nianji',
  '& "C:\\Program Files\\SDK\\hdc.exe" -t X uninstall com.app.nianji',
  'HDC.EXE shell bm uninstall -n com.app.nianji',
  'hdc shell "bm uninstall -n com.app.nianji"',
  'hdc -t X shell bm clean -n com.app.nianji -c',
  'hdc shell rm /data/local/tmp/a',
  'hdc shell rm',
  'hdc shell sh -c "rm -rf /data/storage/a"',
  'hdc file send local.db /data/app/db',
  'hdc -t X file send local.db "/data/storage/el2/database/a.db"',
  'echo bad > _archive/a.md',
  'echo bad >> "D:\\Project\\Nianji\\_archive\\a.md"',
  'sed -i s/a/b/ _archive/a.md',
  'rm _archive/a.md',
  'mv _archive/a.md out.md',
  'cp source.md _archive/a.md',
  'cat source.md | tee _archive/a.md',
  'Set-Content -Path _archive/a.md -Value bad',
  'Add-Content _archive/a.md bad',
  '"bad" | Out-File _archive/a.md',
  'Remove-Item _archive/a.md',
  'Move-Item _archive/a.md out.md',
  'Copy-Item source.md -Destination _archive/a.md',
  'New-Item _archive/a.md',
  'git rm _archive/a.md',
  'git mv _archive/a.md out.md',
  'hdc list targets; hdc uninstall com.app.nianji',
  'echo ok && hdc shell bm clean -n com.app.nianji',
  'echo ok\nhdc shell rm -rf /data/storage/a',
  'scripts/device-test.ps1 | hdc uninstall com.app.nianji',
];
for (const command of denied) {
  test(`deny: ${command}`, () => {
    const result = checkShell(command);
    assert.equal(result.decision, 'deny');
    assert.match(result.reason, /[\u4e00-\u9fff]/);
  });
}

for (const command of [
  'hdc shell aa start -a EntryAbility -b com.app.nianji',
  '& $hdc -t $Target shell aa start -b com.app.nianji',
  'hdc shell aa start -b com.app.nianji --ps nianji.uitestDatabase real.db',
  'hdc shell aa start -b com.app.nianji; echo --ps nianji.uitestDatabase nianji-uitest-manual.db',
  'hdc shell aa start -b com.app.nianji && hdc list targets',
]) {
  test(`ask real database: ${command}`, () => {
    const result = checkShell(command);
    assert.equal(result.decision, 'ask');
    assert.match(result.reason, /--ps nianji\.uitestDatabase nianji-uitest-manual\.db/);
    assert.match(result.reason, /明确/);
  });
}

for (const command of [
  'scripts/device-test.ps1 -Target X',
  'scripts/device-test.ps1 -Target X -Cases ""',
  "scripts/device-test.ps1 -Target X -Cases ''",
  'scripts/device-test.ps1 -Target X -Cases:""',
  '& "D:\\Project\\Nianji\\scripts\\device-test.ps1" -Target X',
  'hdc shell aa test -b com.app.nianji -s unittest NianjiTestRunner',
  '& $hdc -t $Target shell aa test -b com.app.nianji',
  'hdc shell aa test -b com.app.nianji; echo -s class TodayUi',
]) {
  test(`ask full device run: ${command}`, () => {
    const result = checkShell(command);
    assert.equal(result.decision, 'ask');
    assert.match(result.reason, /全量设备测试需审批/);
    assert.match(result.reason, /-Cases/);
    assert.match(result.reason, /docs\/quality\.md.*最小充分回归/);
  });
}

for (const command of [
  'hdc list targets',
  'hdc tconn 1.2.3.4:5',
  'hdc -t X install -r a.hap',
  'hdc -t X shell aa start -a EntryAbility -b com.app.nianji --ps nianji.uitestDatabase nianji-uitest-manual.db',
  'hdc shell aa start -b com.app.nianji --ps nianji.uitestDatabase nianji-uitest-today.db',
  'hdc -t X shell aa test -b com.app.nianji -m entry_test -s unittest NianjiTestRunner -s class TodayUi -s timeout 180000',
  'scripts/device-test.ps1 -Target X -Cases "TodayUi"',
  'hdc -t X shell snapshot_display -f /data/local/tmp/a.jpeg',
  'hdc file recv /data/local/tmp/a.jpeg out.jpeg',
  'grep -r foo _archive',
  'grep "rm " _archive/a.md',
  'git log --grep="Set-Content" -- _archive',
  'git log -- _archive',
  'cat _archive/x.md | head',
  'Get-Content _archive/a.md',
  'ls _archive',
  'cp _archive/a.md out.md',
  'Copy-Item _archive/a.md -Destination out.md',
  'cat _archive/a.md > out.md',
  'hdc shell aa start -b com.other.app',
  'hdc list targets; cat _archive/a.md | head',
]) {
  test(`allow: ${command}`, () => assert.equal(checkShell(command).decision, null));
}

test('write paths resolve cwd, separators, case and directory boundaries', () => {
  for (const path of [join(ROOT, '_archive/a.md'), '_archive/a.md', '_archive\\a.md', '.\\_archive\\a.md']) {
    assert.equal(checkWritePath(path, ROOT).decision, 'deny', path);
  }
  assert.equal(checkWritePath('../_archive/a.md', join(ROOT, 'tests')).decision, 'deny');
  if (process.platform === 'win32') {
    assert.equal(checkWritePath(join(ROOT, '_ARCHIVE/a.md').toUpperCase(), ROOT).decision, 'deny');
  }
  for (const path of ['tests/a.md', '_archive-copy/a.md', '../_archive/a.md', '_archive/../tests/a.md']) {
    assert.equal(checkWritePath(path, ROOT).decision, null, path);
  }
});

test('encoding checks use bytes from temporary files and locate the first offense', () => {
  const temp = mkdtempSync(join(tmpdir(), 'nianji-agent-guard-'));
  try {
    const cases = [
      ['bom.md', Buffer.from([0xef, 0xbb, 0xbf, 0x61]), 'block', /第1行.*第1列/],
      ['invalid.ts', Buffer.from([0x61, 0x0a, 0x62, 0xff]), 'block', /第2行.*第2列/],
      ['truncated.md', Buffer.from([0x61, 0xe4, 0xb8]), 'block', /第1行.*第2列/],
      ['unicode.ps1', Buffer.from('ok\r\n# 中文', 'utf8'), 'block', /第2行.*第3列/],
      ['chinese.md', Buffer.from('中文内容\n', 'utf8'), null],
      ['ascii.ps1', Buffer.from('Write-Host "ok"\r\n', 'ascii'), null],
      ['image.png', Buffer.from([0xff]), null],
      ['.gitignore', Buffer.from([0xff]), 'block', /第1行.*第1列/],
      ['.gitattributes', Buffer.from([0xff]), 'block', /第1行.*第1列/],
    ];
    for (const [name, bytes, decision, location] of cases) {
      const path = join(temp, name);
      writeFileSync(path, bytes, { flag: 'wx' });
      const result = checkEncoding(path, readFileSync(path));
      assert.equal(result.decision, decision, name);
      if (location) {
        assert.ok(result.reason.includes(path));
        assert.match(result.reason, location);
      }
    }
    assert.equal(checkEncoding(join(temp, '.githooks/pre-commit'), Buffer.from([0xff])).decision, 'block');
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

function hook(mode, payload) {
  const temp = mkdtempSync(join(tmpdir(), 'nianji-agent-hook-'));
  const handles = [];
  try {
    const input = join(temp, 'stdin.json');
    writeFileSync(input, Buffer.from(JSON.stringify({ cwd: ROOT, ...payload }), 'utf8'), { flag: 'wx' });
    // File-backed standard streams avoid Windows sandbox named-pipe restrictions
    // while still exercising a real child process with JSON on stdin.
    for (const [name, flags] of [['stdin.json', 'r'], ['stdout.json', 'wx'], ['stderr.txt', 'wx']]) {
      handles.push(openSync(join(temp, name), flags));
    }
    const result = spawnSync(process.execPath, [CLI, mode], { stdio: handles, cwd: ROOT });
    assert.ifError(result.error);
    const stderr = readFileSync(join(temp, 'stderr.txt'), 'utf8');
    assert.equal(result.status, 0, stderr);
    assert.equal(stderr, '');
    const stdout = readFileSync(join(temp, 'stdout.json'), 'utf8');
    return stdout === '' ? null : JSON.parse(stdout);
  } finally {
    for (const handle of handles) closeSync(handle);
    rmSync(temp, { recursive: true, force: true });
  }
}

test('CLI denies destructive shell command with hook schema and allows safe commands silently', () => {
  const output = hook('pre-shell', { tool_name: 'PowerShell', tool_input: { command: '& $hdc -t $Target uninstall com.app.nianji' } });
  assert.equal(output.hookSpecificOutput.hookEventName, 'PreToolUse');
  assert.equal(output.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(output.hookSpecificOutput.permissionDecisionReason, /[\u4e00-\u9fff]/);
  assert.equal(hook('pre-shell', { tool_name: 'Bash', tool_input: { command: 'hdc list targets' } }), null);
  assert.equal(hook('pre-shell', { tool_name: 'Edit', tool_input: { command: 'hdc uninstall com.app.nianji' } }), null);
});

test('CLI supports pre-write, notebook paths, and post-write missing/outside/clean files', () => {
  for (const tool_name of ['Edit', 'Write', 'NotebookEdit']) {
    const key = tool_name === 'NotebookEdit' ? 'notebook_path' : 'file_path';
    assert.equal(hook('pre-write', { tool_name, tool_input: { [key]: '_archive/a.md' } }).hookSpecificOutput.permissionDecision, 'deny');
  }
  assert.equal(hook('pre-write', { tool_name: 'Edit', tool_input: { file_path: 'tests/a.md' } }), null);
  for (const file_path of [CLI, 'tests/agent-guard-missing.md', join(tmpdir(), 'outside.md')]) {
    assert.equal(hook('post-write', { tool_name: 'Write', tool_input: { file_path } }), null);
  }
});
