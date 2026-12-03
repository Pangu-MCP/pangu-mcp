/**
 * CrawlerClient real spawn 测试（真起子进程, 但不依赖真抓取）
 *
 * W1 阶段 stdio 子进程路径是 W2 实现的，但需要测：超时/错误透传/JSON 解析失败
 * 用一个 mock 脚本来模拟。
 *
 * 2026-12-03: 这个文件以前在 **Windows 上 4 条全红**（CI 的 windows-latest job
 * 一直挂, matrix 的 fail-fast 还把 node 20 那档一起 cancel 掉）。
 *   根因: 假 python 是用 **bash wrapper** 写的 (`#!/bin/bash\nexec python3 x.py`),
 *   Windows 上根本没有 bash ⇒ spawn ENOENT ⇒ 每条断言跟着挂, 错误码还全退化成
 *   UNKNOWN —— 看着像产品 bug, 其实是**夹具跨不了平台**。
 *   改法: 不用 shell wrapper, 把 mock 写成**可 import 的 python 模块**, 用 PYTHONPATH
 *   把它送进 `python -m <module>` 的搜索路径 —— 这条路 POSIX / Windows 完全一样。
 *   解释器名字各平台不一样 (macOS/Linux 是 python3, Windows 多是 python), 探测一下;
 *   真的一个都没有就整组跳过 (vitest 会显示 skipped, 不是静悄悄少测)。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CrawlerClient } from '../src/crawler_client';
import type { CrawlerConfig } from '../src/config';

const baseConfig: CrawlerConfig = {
  python_path: 'python3',
  crawler_module: 'pangu_mcp.cli',
  stdio_timeout_ms: 5000,
  default_timeout_ms: 2000,
  max_retries: 3,
  use_proxy: false,
};

/** 找一个真能跑的 python —— 名字各平台不一样 */
function findPython(): string | null {
  for (const exe of ['python3', 'python']) {
    try {
      const r = spawnSync(exe, ['--version'], { encoding: 'utf8' });
      if (r.status === 0) return exe;
    } catch {
      // 没有就试下一个
    }
  }
  return null;
}

const PYTHON = findPython();

describe.skipIf(PYTHON === null)('CrawlerClient (real spawn, with mock Python script)', () => {
  let tmp: string;
  let client: CrawlerClient;
  let origPythonPath: string | undefined;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), 'pangu-cli-'));
    origPythonPath = process.env.PYTHONPATH;
    // mock 模块就放在临时目录里, PYTHONPATH 指过去 ⇒ `python -m <mod>` 找得到
    process.env.PYTHONPATH = tmp;
    client = new CrawlerClient({ ...baseConfig, python_path: PYTHON as string });
  });

  afterEach(() => {
    if (origPythonPath === undefined) delete process.env.PYTHONPATH;
    else process.env.PYTHONPATH = origPythonPath;
    rmSync(tmp, { recursive: true, force: true });
  });

  /** 把一段 python 源码写成可 import 的模块, 返回模块名 */
  function mockModule(source: string, name: string): string {
    writeFileSync(join(tmp, `${name}.py`), source, 'utf8');
    return name;
  }

  function clientFor(mod: string): CrawlerClient {
    return new CrawlerClient({
      ...baseConfig,
      python_path: PYTHON as string,
      crawler_module: mod,
    });
  }

  it('handles successful Python response', async () => {
    const mod = mockModule(
      `
import sys, json
req = json.loads(sys.stdin.readline())
print(json.dumps({
    "ok": True,
    "trace_id": req.get("trace_id"),
    "result": {
        "content": "Hello from mock Python",
        "final_url": req["url"],
        "status_code": 200,
        "mode": "http",
        "duration_ms": 100,
        "metadata": {"title": "test", "content_length": 22, "redirected": False}
    }
}))
`,
      'mock_cli'
    );
    client = clientFor(mod);

    const resp = await client.fetch({ url: 'https://example.com' });
    expect(resp.ok).toBe(true);
    if (resp.ok) {
      expect(resp.result.content).toBe('Hello from mock Python');
      expect(resp.result.status_code).toBe(200);
    }
  });

  it('handles Python returning error JSON', async () => {
    const mod = mockModule(
      `
import sys, json
req = json.loads(sys.stdin.readline())
print(json.dumps({
    "ok": False,
    "trace_id": req.get("trace_id"),
    "error": {
        "code": "TIMEOUT",
        "status_code": None,
        "url": req["url"],
        "attempts": 1,
        "fallback_attempted": False,
        "original_error": "mock timeout"
    }
}))
`,
      'error_cli'
    );
    client = clientFor(mod);

    const resp = await client.fetch({ url: 'https://example.com' });
    expect(resp.ok).toBe(false);
    if (!resp.ok) {
      expect(resp.error.code).toBe('TIMEOUT');
      expect(resp.error.original_error).toContain('mock timeout');
    }
  });

  it('handles Python non-zero exit code', async () => {
    const mod = mockModule('import sys; sys.exit(1)', 'crash_cli');
    client = clientFor(mod);

    const resp = await client.fetch({ url: 'https://example.com' });
    expect(resp.ok).toBe(false);
    if (!resp.ok) {
      expect(resp.error.code).toBe('UNKNOWN');
      expect(resp.error.original_error).toContain('Python exited code=1');
    }
  });

  it('handles Python invalid JSON output', async () => {
    const mod = mockModule('print("not valid json")', 'badjson_cli');
    client = clientFor(mod);

    const resp = await client.fetch({ url: 'https://example.com' });
    expect(resp.ok).toBe(false);
    if (!resp.ok) {
      expect(resp.error.code).toBe('PARSE_ERROR');
    }
  });
});
