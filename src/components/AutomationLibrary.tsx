import { useEffect, useId, useRef, useState } from 'react';
import { AUTOMATION_PRESETS, type AutomationOptions } from '../engine/automation';
import {
  mergeAutomationLibraries, normalizeAutomationOptions, normalizeAutomationSchemeName, parseAutomationLibrary,
  readAutomationLibrary, serializeAutomationLibrary, writeAutomationLibrary,
  AUTOMATION_LIBRARY_LIMIT, AUTOMATION_SCHEME_NAME_LIMIT,
  type SavedAutomationScheme,
} from '../engine/automation-preferences';
import { decodeAutomationShareCode, encodeAutomationShareCode } from '../engine/share-code';
import { copyTextOfflineSafe } from '../utils/clipboard';

const AUTOMATION_LIBRARY_FILE_LIMIT = 64 * 1024;

export function AutomationLibrary({ options, onApply, disabled }: {
  options: AutomationOptions;
  onApply: (options: AutomationOptions) => void;
  disabled: boolean;
}) {
  const [schemes, setSchemes] = useState(readAutomationLibrary);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [importing, setImporting] = useState(false);
  const [shareCode, setShareCode] = useState('');
  const headingId = useId();
  const helpId = useId();
  const deleteId = `${helpId}-delete`;
  const exportHintId = `${helpId}-export`;
  const disabledRef = useRef(disabled);
  const schemePickerRef = useRef<HTMLSelectElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const keepButtonRef = useRef<HTMLButtonElement>(null);
  const focusAfterDelete = useRef<HTMLElement | null>(null);
  const selected = schemes.find((scheme) => scheme.id === selectedId);
  const normalizedName = normalizeAutomationSchemeName(name);
  disabledRef.current = disabled;
  const changed = selected && JSON.stringify(selected.options) !== JSON.stringify(normalizeAutomationOptions(options));
  const hasSchemes = schemes.length > 0;
  const isFull = schemes.length >= AUTOMATION_LIBRARY_LIMIT;
  const libraryDisabled = disabled || importing;
  const busyHint = disabled ? `${helpId}-busy` : undefined;
  const importingHint = importing ? `${helpId}-importing` : undefined;
  const managementHint = busyHint ?? importingHint;
  const selectionHint = !libraryDisabled && !selected ? `${helpId}-selection` : undefined;
  const capacityHint = !libraryDisabled && isFull ? `${helpId}-capacity` : undefined;
  const nameHint = !libraryDisabled && !normalizedName && (!isFull || selected)
    ? (hasSchemes ? `${helpId}-name` : selectionHint)
    : undefined;
  const saveHint = managementHint ?? capacityHint ?? nameHint;
  const manageHint = managementHint ?? selectionHint;
  const updateHint = manageHint ?? nameHint;
  const exportHint = managementHint ?? (!hasSchemes ? exportHintId : undefined);

  useEffect(() => {
    const target = confirmDelete ? keepButtonRef.current : focusAfterDelete.current;
    focusAfterDelete.current = null;
    target?.focus();
  }, [confirmDelete]);

  const commit = (next: SavedAutomationScheme[], success: string) => {
    setSchemes(next);
    const persisted = writeAutomationLibrary(next);
    setMessage(persisted ? success : `${success}浏览器存储不可用，仅保留在本次打开的窗口中。`);
    setConfirmDelete(false);
  };
  const importFile = async (file: File) => {
    if (libraryDisabled) return;
    if (file.size > AUTOMATION_LIBRARY_FILE_LIMIT) {
      setMessage('方略文件不能超过 64 KB。');
      if (importFileRef.current) importFileRef.current.value = '';
      return;
    }

    setImporting(true);
    setMessage('');
    try {
      const parsed = parseAutomationLibrary(await file.text());
      if (disabledRef.current) {
        setMessage('方案预览或推演已开始，方略未导入。');
        return;
      }
      const merged = mergeAutomationLibraries(schemes, parsed.schemes);
      const skipped = parsed.skipped + merged.skipped;
      const summary = `已导入方略，新增 ${merged.added} 份、更新 ${merged.updated} 份${skipped ? `、跳过 ${skipped} 份` : ''}。`;
      commit(merged.schemes, summary);
      setSelectedId(parsed.schemes[0].id);
      setName(merged.schemes.find((scheme) => scheme.id === parsed.schemes[0].id)?.name ?? parsed.schemes[0].name);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法读取方略文件。');
    } finally {
      setImporting(false);
      if (importFileRef.current) importFileRef.current.value = '';
    }
  };
  const exportLibrary = () => {
    if (libraryDisabled || !hasSchemes) return;
    try {
      const blob = new Blob([serializeAutomationLibrary(schemes)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = '群雄志-自动方略.json';
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1200);
      setMessage(`已导出 ${schemes.length} 份方略。`);
    } catch {
      setMessage('方略导出失败，请重试。');
    }
  };
  const saveNew = () => {
    if (saveHint) return;
    const baseId = globalThis.crypto?.randomUUID?.() ?? `scheme-${Date.now()}`;
    let id = baseId;
    let suffix = 1;
    while (schemes.some((scheme) => scheme.id === id)) id = `${baseId}-${suffix++}`;
    commit([...schemes, { id, name: normalizedName, options: normalizeAutomationOptions(options) }], `已保存「${normalizedName}」。`);
    setSelectedId(id);
    setName(normalizedName);
  };
  const update = () => {
    if (updateHint || !selected) return;
    commit(schemes.map((scheme) => scheme.id === selected.id
      ? { ...scheme, name: normalizedName, options: normalizeAutomationOptions(options) }
      : scheme), `已更新「${normalizedName}」。`);
    setName(normalizedName);
  };
  const cancelDelete = () => {
    focusAfterDelete.current = deleteButtonRef.current;
    setConfirmDelete(false);
  };
  const copyShareCode = async () => {
    if (libraryDisabled) return;
    const code = encodeAutomationShareCode(normalizedName || selected?.name || '共享方略', options);
    setShareCode(code);
    const copied = await copyTextOfflineSafe(code);
    setMessage(copied ? '方略分享码已生成并复制到剪贴板。' : '方略分享码已生成，可复制下方分享码发送给好友。');
  };
  const importShareCode = () => {
    if (libraryDisabled) return;
    try {
      const imported = decodeAutomationShareCode(shareCode);
      const merged = mergeAutomationLibraries(schemes, imported);
      commit(merged.schemes, `已通过分享码导入「${imported[0].name}」。`);
      setSelectedId(imported[0].id);
      setName(merged.schemes.find((scheme) => scheme.id === imported[0].id)?.name ?? imported[0].name);
      onApply(normalizeAutomationOptions(imported[0].options));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '无法解析方略分享码。');
    }
  };

  return <section className="automation-library" aria-labelledby={headingId}>
    <div className="automation-library-heading"><h3 id={headingId}>我的方略库</h3><small>{schemes.length} / {AUTOMATION_LIBRARY_LIMIT} 份</small></div>
    <p>保存当前时长、内政、军务与史事设置。套用后按当前战局重新预览。</p>
    <div className="automation-library-fields">
      <label className="form-field">
        <span>已存方略</span>
        <select ref={schemePickerRef} aria-label="选择已存方略" aria-describedby={manageHint} value={selectedId} disabled={libraryDisabled || !hasSchemes} onChange={(event) => {
          const id = event.target.value;
          setSelectedId(id);
          setName(schemes.find((scheme) => scheme.id === id)?.name ?? '');
          setMessage('');
          setConfirmDelete(false);
        }}>
          <option value="">{hasSchemes ? '选择一份方略' : '尚未保存方略'}</option>
          {schemes.map((scheme) => <option key={scheme.id} value={scheme.id}>{scheme.name}</option>)}
        </select>
      </label>
      <label className="form-field">
        <span>方略名称</span>
        <input ref={nameInputRef} aria-label="方略名称" aria-describedby={managementHint ?? nameHint} type="text" maxLength={AUTOMATION_SCHEME_NAME_LIMIT} value={name} disabled={libraryDisabled} onChange={(event) => {
          setName(event.target.value);
          setConfirmDelete(false);
          setMessage('');
        }} placeholder="例如：六年边防整备"/>
      </label>
    </div>
    {selected && <p className="automation-library-summary">已存设置：{AUTOMATION_PRESETS[selected.options.preset].name} · {selected.options.turns} 季 · 集结上限 {selected.options.troopCap.toLocaleString()} 人{changed ? ' · 当前设置已修改' : ''}</p>}
    <div className="automation-library-actions">
      <button type="button" className="button button-ghost" disabled={Boolean(saveHint)} aria-describedby={saveHint} onClick={saveNew}>另存为新方略</button>
      <button type="button" className="button button-ghost" disabled={Boolean(updateHint)} aria-describedby={updateHint} onClick={update}>更新所选方略</button>
      <button type="button" className="button button-gold" disabled={Boolean(manageHint)} aria-describedby={manageHint} onClick={() => {
        if (manageHint || !selected) return;
        onApply(normalizeAutomationOptions(selected.options));
        setMessage(`已套用「${selected.name}」，请生成新的执行预览。`);
        setConfirmDelete(false);
      }}>套用方略</button>
      <button
        ref={deleteButtonRef}
        type="button"
        className="button button-ghost"
        disabled={Boolean(manageHint)}
        aria-describedby={manageHint}
        aria-expanded={confirmDelete}
        aria-controls={confirmDelete ? deleteId : undefined}
        onClick={confirmDelete ? cancelDelete : () => setConfirmDelete(true)}
      >删除所选方略</button>
      <button type="button" className="button button-ghost" disabled={Boolean(exportHint)} aria-describedby={exportHint} onClick={exportLibrary}>导出方略</button>
      <button type="button" className="button button-ghost" disabled={libraryDisabled} aria-describedby={managementHint} onClick={() => importFileRef.current?.click()}>导入方略</button>
    </div>
    <div className="automation-share-line">
      <input
        type="text"
        aria-label="方略分享码"
        value={shareCode}
        disabled={libraryDisabled}
        onChange={(event) => setShareCode(event.target.value)}
        placeholder="生成或粘贴 QXA1:... 自动方略分享码"
      />
      <button type="button" className="button button-small button-ghost" disabled={libraryDisabled} onClick={() => { void copyShareCode(); }}>复制分享码</button>
      <button type="button" className="button button-small button-gold" disabled={libraryDisabled || !shareCode.trim()} onClick={importShareCode}>导入分享码</button>
    </div>
    <input
      ref={importFileRef}
      type="file"
      accept="application/json,.json"
      aria-label="选择方略文件"
      hidden
      disabled={libraryDisabled}
      onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        if (file) void importFile(file);
      }}
    />
    {busyHint && <p id={busyHint}>预览或推演结束后可管理方略。</p>}
    {importingHint && <p id={importingHint} role="status">正在读取方略文件，请稍候。</p>}
    {selectionHint && <p id={selectionHint}>{hasSchemes ? '请先选择一份已存方略。'
      : normalizedName ? '请先另存第一份方略。' : '输入方略名称并另存第一份方略。'}</p>}
    {nameHint && nameHint !== selectionHint && <p id={nameHint}>请输入方略名称。</p>}
    {capacityHint && <p id={capacityHint}>方略库已满，可更新现有方略或删除后另存。</p>}
    {!libraryDisabled && !hasSchemes && <p id={exportHintId}>尚无已存方略可导出。</p>}
    {confirmDelete && selected && <div id={deleteId} className="automation-library-delete" role="group" aria-label="确认删除方略" aria-describedby={`${deleteId}-prompt`}>
      <p id={`${deleteId}-prompt`}>删除「{selected.name}」？</p>
      <button ref={keepButtonRef} type="button" className="button button-ghost" disabled={libraryDisabled} aria-describedby={managementHint} onClick={cancelDelete}>保留方略</button>
      <button type="button" className="button button-danger" disabled={libraryDisabled} aria-describedby={managementHint} onClick={() => {
        if (libraryDisabled) return;
        const remaining = schemes.filter((scheme) => scheme.id !== selected.id);
        focusAfterDelete.current = remaining.length ? schemePickerRef.current : nameInputRef.current;
        commit(remaining, `已删除「${selected.name}」。`);
        setSelectedId('');
        setName('');
      }}>确认删除</button>
    </div>}
    {message && <p className="automation-library-status" role="status">{message}</p>}
  </section>;
}
