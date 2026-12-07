import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_AUTOMATION_OPTIONS, type AutomationOptions } from '../engine/automation';
import {
  AUTOMATION_LIBRARY_KEY, AUTOMATION_PREFERENCES_KEY,
  readAutomationLibrary, writeAutomationLibrary, type SavedAutomationScheme,
} from '../engine/automation-preferences';
import { AutomationLibrary } from './AutomationLibrary';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('named automation library', () => {
  let root: Root | undefined;
  let host: HTMLDivElement | undefined;

  beforeEach(() => {
    localStorage.removeItem(AUTOMATION_LIBRARY_KEY);
    localStorage.removeItem(AUTOMATION_PREFERENCES_KEY);
  });

  afterEach(async () => {
    if (root) await act(async () => root?.unmount());
    host?.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    localStorage.removeItem(AUTOMATION_LIBRARY_KEY);
    localStorage.removeItem(AUTOMATION_PREFERENCES_KEY);
    root = undefined;
    host = undefined;
  });

  function button(label: string) {
    const found = [...host!.querySelectorAll<HTMLButtonElement>('button')]
      .find((candidate) => candidate.textContent === label);
    if (!found) throw new Error(`Missing library button ${label}`);
    return found;
  }

  async function fillName(value: string) {
    const input = host!.querySelector<HTMLInputElement>('[aria-label="方略名称"]')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => {
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  async function selectScheme(id: string) {
    const picker = host!.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]')!;
    await act(async () => {
      picker.value = id;
      picker.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  async function chooseImportFile(contents: string, filename = '群雄志-自动方略.json') {
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([contents], filename, { type: 'application/json' });
    Object.defineProperty(file, 'text', { configurable: true, value: vi.fn().mockResolvedValue(contents) });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    await act(async () => {
      input.dispatchEvent(new Event('change', { bubbles: true }));
      await Promise.resolve();
    });
    return file;
  }

  async function mount(options: AutomationOptions, onApply = vi.fn(), disabled = false) {
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root!.render(createElement(AutomationLibrary, { options, onApply, disabled })));
    return onApply;
  }

  function savedScheme(): SavedAutomationScheme {
    return {
      id: 'border-preparation', name: '边防整备',
      options: {
        ...DEFAULT_AUTOMATION_OPTIONS, preset: 'defense', turns: 24,
        foodReserve: 1800, troopCap: 60000, expansionRisk: 'cautious',
        historicalEventPolicy: 'pause', expansion: false,
      },
    };
  }

  it('saves a named configuration and reads it after the library is remounted', async () => {
    const options: AutomationOptions = {
      ...DEFAULT_AUTOMATION_OPTIONS, preset: 'defense', turns: 48,
      troopCap: 60000, foodReserve: 1800, historicalEventPolicy: 'pause',
      diplomacy: true, expansion: false,
    };
    const originalOptions = structuredClone(options);
    const onApply = await mount(options);
    expect(button('另存为新方略').disabled).toBe(true);
    await fillName('  十二年边防整备  ');
    await act(async () => button('另存为新方略').click());

    const library = readAutomationLibrary();
    expect(library).toHaveLength(1);
    expect(library[0]).toMatchObject({ id: expect.any(String), name: '十二年边防整备', options });
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('已保存「十二年边防整备」。');
    expect(onApply).not.toHaveBeenCalled();
    expect(options).toEqual(originalOptions);

    await act(async () => root!.unmount());
    root = createRoot(host!);
    await act(async () => root!.render(createElement(AutomationLibrary, {
      options: DEFAULT_AUTOMATION_OPTIONS, onApply, disabled: false,
    })));
    await selectScheme(library[0].id);
    expect(host!.querySelector<HTMLInputElement>('[aria-label="方略名称"]')?.value).toBe('十二年边防整备');
    expect(host!.querySelector('.automation-library-summary')?.textContent).toContain('48 季');
    expect(host!.querySelector('.automation-library-summary')?.textContent).toContain('60,000 人');
    await act(async () => button('套用方略').click());
    expect(onApply).toHaveBeenCalledOnce();
    expect(onApply).toHaveBeenCalledWith(options);
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('请生成新的执行预览');
    expect(readAutomationLibrary()).toEqual(library);
  });

  it('updates the selected name and configuration without adding a second scheme', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    const onApply = await mount(saved.options);
    await selectScheme(saved.id);
    const updatedOptions: AutomationOptions = {
      ...saved.options, turns: 96, troopCap: 120000, expansion: true, historicalEventPolicy: 'mobilize',
    };
    await act(async () => root!.render(createElement(AutomationLibrary, {
      options: updatedOptions, onApply, disabled: false,
    })));
    expect(host!.querySelector('.automation-library-summary')?.textContent).toContain('当前设置已修改');
    await fillName('长期边防反击');
    await act(async () => button('更新所选方略').click());

    expect(readAutomationLibrary()).toEqual([{ id: saved.id, name: '长期边防反击', options: updatedOptions }]);
    expect(host!.querySelector('.automation-library-summary')?.textContent).not.toContain('当前设置已修改');
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('已更新「长期边防反击」。');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('requires an inline confirmation to delete and supports keeping a selected scheme', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    const onApply = await mount(DEFAULT_AUTOMATION_OPTIONS);
    await selectScheme(saved.id);
    const deleteButton = button('删除所选方略');
    await act(async () => { deleteButton.focus(); deleteButton.click(); });
    const confirmation = host!.querySelector('[aria-label="确认删除方略"]');
    expect(confirmation).not.toBeNull();
    expect(deleteButton.getAttribute('aria-expanded')).toBe('true');
    expect(deleteButton.getAttribute('aria-controls')).toBe(confirmation?.id);
    expect(document.getElementById(confirmation!.getAttribute('aria-describedby')!)?.textContent).toBe(`删除「${saved.name}」？`);
    expect(document.activeElement).toBe(button('保留方略'));
    expect(readAutomationLibrary()).toEqual([saved]);
    await act(async () => button('保留方略').click());
    expect(host!.querySelector('[aria-label="确认删除方略"]')).toBeNull();
    expect(deleteButton.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(deleteButton);
    expect(readAutomationLibrary()).toEqual([saved]);

    await act(async () => deleteButton.click());
    await act(async () => button('确认删除').click());
    expect(readAutomationLibrary()).toEqual([]);
    expect(host!.querySelector('[aria-label="确认删除方略"]')).toBeNull();
    expect(host!.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]')?.disabled).toBe(true);
    const nameInput = host!.querySelector<HTMLInputElement>('[aria-label="方略名称"]');
    expect(nameInput?.value).toBe('');
    expect(document.activeElement).toBe(nameInput);
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('已删除「边防整备」。');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('returns focus to the scheme picker when another scheme remains after deleting', async () => {
    const saved = savedScheme();
    const remaining = { ...saved, id: 'other', name: '恢复民生' };
    writeAutomationLibrary([saved, remaining]);
    await mount(DEFAULT_AUTOMATION_OPTIONS);
    await selectScheme(saved.id);
    await act(async () => button('删除所选方略').click());
    await act(async () => button('确认删除').click());

    const picker = host!.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]');
    expect(document.activeElement).toBe(picker);
    expect(picker?.value).toBe('');
    expect(readAutomationLibrary()).toEqual([remaining]);
  });

  it('keeps a configuration usable in the open window when persistence fails', async () => {
    const onApply = await mount(DEFAULT_AUTOMATION_OPTIONS);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage quota reached', 'QuotaExceededError');
    });
    await fillName('临时内政');
    await act(async () => button('另存为新方略').click());
    expect(readAutomationLibrary()).toEqual([]);
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('仅保留在本次打开的窗口中');
    expect(host!.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]')?.selectedOptions[0].textContent).toBe('临时内政');
    await act(async () => button('套用方略').click());
    expect(onApply).toHaveBeenCalledWith(DEFAULT_AUTOMATION_OPTIONS);
  });

  it('disables every library action while a plan is running, including an open delete confirmation', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    const onApply = await mount(saved.options);
    await selectScheme(saved.id);
    await act(async () => button('删除所选方略').click());
    await act(async () => root!.render(createElement(AutomationLibrary, {
      options: saved.options, onApply, disabled: true,
    })));
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const controls = [...host!.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('input, select, button')];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((control) => control.disabled)).toBe(true);
    await act(async () => {
      for (const control of controls) control.click();
    });
    expect(writes).not.toHaveBeenCalled();
    expect(onApply).not.toHaveBeenCalled();
    expect(readAutomationLibrary()).toEqual([saved]);
  });

  it('blocks new entries when eight schemes are stored while retaining update and apply actions', async () => {
    const stored = Array.from({ length: 8 }, (_, index) => ({ ...savedScheme(), id: `scheme-${index}`, name: `方略 ${index + 1}` }));
    writeAutomationLibrary(stored);
    await mount(DEFAULT_AUTOMATION_OPTIONS);
    await selectScheme(stored[0].id);
    await fillName('替换名称');
    expect(button('另存为新方略').disabled).toBe(true);
    expect(button('更新所选方略').disabled).toBe(false);
    expect(button('套用方略').disabled).toBe(false);
    expect(host!.textContent).toContain('方略库已满');
    await act(async () => button('另存为新方略').click());
    expect(readAutomationLibrary()).toEqual(stored);
  });

  it('imports normalized schemes, replaces matching ids, selects the first import and reports skipped entries', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    await mount(saved.options);
    const replacement = { ...saved, name: '备份中的新名称', options: { ...saved.options, turns: 48 } };
    const added = { ...saved, id: 'imported-scheme', name: '长期发展', options: { ...saved.options, expansion: true } };
    const contents = JSON.stringify({ version: 1, schemes: [replacement, added, null] });
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const openPicker = vi.spyOn(input, 'click');

    await act(async () => button('导入方略').click());
    expect(openPicker).toHaveBeenCalledOnce();
    await chooseImportFile(contents);

    expect(readAutomationLibrary()).toEqual([replacement, added]);
    expect(host!.querySelector<HTMLSelectElement>('[aria-label="选择已存方略"]')?.value).toBe(replacement.id);
    expect(host!.querySelector<HTMLInputElement>('[aria-label="方略名称"]')?.value).toBe(replacement.name);
    expect(host!.querySelector<HTMLInputElement>('input[type="file"]')?.value).toBe('');
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('已导入方略，新增 1 份、更新 1 份、跳过 1 份。');
  });

  it('rejects unsupported and oversized imports without changing the saved library', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    await mount(saved.options);
    await chooseImportFile(JSON.stringify({ version: 2, schemes: [saved] }));
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('无法识别这个方略文件版本。');
    expect(readAutomationLibrary()).toEqual([saved]);

    const largeContents = ' '.repeat(64 * 1024 + 1);
    const largeFile = await chooseImportFile(largeContents);
    expect(largeFile.text).not.toHaveBeenCalled();
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('方略文件不能超过 64 KB。');
    expect(readAutomationLibrary()).toEqual([saved]);
  });

  it('does not apply an import that finishes after a plan starts', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    const onApply = await mount(saved.options);
    let resolveFile!: (contents: string) => void;
    const imported = { ...saved, id: 'late-import', name: '迟到的方略' };
    const contents = JSON.stringify({ version: 1, schemes: [imported] });
    const input = host!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const file = new File([contents], '迟到方略.json', { type: 'application/json' });
    Object.defineProperty(file, 'text', {
      configurable: true,
      value: () => new Promise<string>((resolve) => { resolveFile = resolve; }),
    });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });

    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })));
    await act(async () => root!.render(createElement(AutomationLibrary, {
      options: saved.options, onApply, disabled: true,
    })));
    expect(button('导出方略').disabled).toBe(true);
    expect(host!.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('正在读取方略文件，请稍候。');

    await act(async () => {
      resolveFile(contents);
      await Promise.resolve();
    });

    expect(readAutomationLibrary()).toEqual([saved]);
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('方案预览或推演已开始');
  });

  it('exports the normalized library as a downloadable JSON file', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    await mount(saved.options);
    vi.useFakeTimers();
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:automation-library');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    const downloads: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function recordDownload(this: HTMLAnchorElement) {
      downloads.push(this.download);
    });

    await act(async () => button('导出方略').click());

    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(downloads).toEqual(['群雄志-自动方略.json']);
    expect(host!.querySelector('[role="status"]')?.textContent).toBe('已导出 1 份方略。');
    await act(async () => vi.advanceTimersByTimeAsync(1200));
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:automation-library');
  });

  it('explains disabled library actions and associates every reason with its control', async () => {
    const onApply = await mount(DEFAULT_AUTOMATION_OPTIONS);
    const save = button('另存为新方略');
    const apply = button('套用方略');
    expect(save.disabled).toBe(true);
    expect(apply.disabled).toBe(true);

    const saveReason = host!.querySelector(`#${save.getAttribute('aria-describedby')}`);
    const applyReason = host!.querySelector(`#${apply.getAttribute('aria-describedby')}`);
    expect(saveReason?.textContent).toContain('输入方略名称');
    expect(applyReason?.textContent).toContain('另存第一份方略');
    expect(onApply).not.toHaveBeenCalled();

    await fillName('   ');
    expect(host!.querySelector(`#${button('另存为新方略').getAttribute('aria-describedby')}`)?.textContent)
      .toContain('输入方略名称');
  });

  it('announces why management pauses while a plan is running', async () => {
    const saved = savedScheme();
    writeAutomationLibrary([saved]);
    const onApply = await mount(saved.options, vi.fn(), true);

    for (const label of ['另存为新方略', '更新所选方略', '套用方略', '删除所选方略']) {
      const control = button(label);
      expect(control.disabled).toBe(true);
      expect(host!.querySelector(`#${control.getAttribute('aria-describedby')}`)?.textContent)
        .toContain('预览或推演结束后');
    }
    expect(onApply).not.toHaveBeenCalled();
  });

  it('exports and imports QXA1 automation share codes', async () => {
    const options: AutomationOptions = {
      ...DEFAULT_AUTOMATION_OPTIONS,
      preset: 'unification',
      turns: 24,
      useStratagems: true,
    };
    const onApply = await mount(options);
    await fillName('火攻共享流');
    await act(async () => button('复制分享码').click());

    const input = host!.querySelector<HTMLInputElement>('[aria-label="方略分享码"]')!;
    expect(input.value).toMatch(/^QXA1:/);
    expect(host!.querySelector('[role="status"]')?.textContent).toContain('分享码已生成');

    await act(async () => button('导入分享码').click());
    expect(readAutomationLibrary()).toHaveLength(1);
    expect(onApply).toHaveBeenCalledWith(options);
  });
});
