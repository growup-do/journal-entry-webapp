// 科目マスターの編集メニュー（確認メモ #574）。一覧の下に固定し、鉛筆・ダブルクリック・行間の ⊕・新規登録で開く。
//   右上の「たたむ」でたたんでも、入力中の内容はそのまま残る。閉じるのは 保存 か キャンセル だけ。

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { btn, input } from './ui';
import { A_OPTS, B_OPTS, C_OPTS, D_OPTS, E_OPTS, F_OPTS, HIMOKU_BS, HIMOKU_FUND, INTERNAL_OPTS, type Draft, type FundInfo, type Kind } from '../lib/accountMaster';
import { SERVICES } from '../data';

export interface ComboOption { value: string; code: string; label: string; sub?: string }
const digits = (s: string) => s.normalize('NFKC').replace(/[^0-9]/g, '');
const ci: CSSProperties = { ...input, padding: '5px 8px', fontSize: 14, height: 32, boxSizing: 'border-box', fontVariantNumeric: 'tabular-nums' };
const off: CSSProperties = { ...ci, background: '#f1f4f6', color: '#9aa5b1' };
const cap: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#5b6773', whiteSpace: 'nowrap', lineHeight: '16px' };

/** コードと名称を並べた候補から選ぶ入力欄。クリックで候補を開き、番号や名称を打って絞り込むこともできる */
export function CodeCombo({ value, options, onChange, disabled, label, width, listWidth = 300, id, placeholder, showSub, highlight }: { value: string; options: ComboOption[]; onChange: (v: string) => void; disabled?: boolean; label: string; width?: number | string; listWidth?: number; id?: string; placeholder?: string; showSub?: boolean; /** まだ選んでいない必須の欄（黄色にする） */ highlight?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [hi, setHi] = useState(0);
  const box = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const cur = options.find((o) => o.value === value);
  const shown = useMemo(() => {
    const q = (text ?? '').normalize('NFKC').trim();
    if (!q) return options;
    const d = digits(q);
    if (d && d === q.replace(/-/g, '')) return options.filter((o) => digits(o.code).startsWith(d) || digits(o.sub ?? '').startsWith(d));
    return options.filter((o) => o.label.includes(q) || o.code.includes(q));
  }, [options, text]);
  const close = () => { setOpen(false); setText(null); };
  useEffect(() => {
    if (!open) return undefined;
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) close(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open]);
  useEffect(() => { if (open) list.current?.querySelector(`[data-i="${hi}"]`)?.scrollIntoView({ block: 'nearest' }); }, [open, hi]);
  const openIt = () => { if (disabled || open) return; setOpen(true); setText(null); setHi(Math.max(0, options.findIndex((o) => o.value === value))); };
  const pick = (o?: ComboOption) => { if (o) onChange(o.value); close(); };
  const face = cur ? (cur.code && cur.code !== cur.label ? `${cur.code} ${cur.label}` : cur.label) : '';
  return (
    <span ref={box} style={{ position: 'relative', display: 'block', width: width ?? '100%', minWidth: 0 }}>
      <input className="field-input" role="combobox" aria-expanded={open} aria-label={label} data-acct-field={id} disabled={disabled} autoComplete="off" title={disabled ? undefined : face}
        value={text ?? face} placeholder={placeholder}
        onFocus={(e) => e.currentTarget.select()} onClick={openIt}
        onChange={(e) => { setText(e.target.value); setOpen(true); setHi(0); }}
        onBlur={() => { if (open) window.setTimeout(() => { if (!box.current?.contains(document.activeElement)) close(); }, 0); }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) openIt(); else setHi((h) => Math.max(0, Math.min(shown.length - 1, h + (e.key === 'ArrowDown' ? 1 : -1)))); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); pick(shown[hi]); }
          else if (e.key === 'Escape' && open) { e.stopPropagation(); close(); }
        }}
        style={{ ...(disabled ? off : ci), width: '100%', paddingRight: 20, textOverflow: 'ellipsis', ...(highlight ? { background: '#fff3a8', border: '1px solid #d9b400' } : {}) }} />
      {!disabled && <span aria-hidden style={{ position: 'absolute', right: 7, top: 10, fontSize: 9, color: '#5b6773', pointerEvents: 'none' }}>▼</span>}
      {open && (
        <div ref={list} role="listbox" data-acct-list style={{ position: 'absolute', bottom: 'calc(100% + 4px)', left: 0, width: `max(100%, ${listWidth}px)`, maxHeight: 260, overflow: 'auto', background: '#fff', border: '1px solid #b9c6d2', borderRadius: 8, boxShadow: '0 -8px 26px rgba(30,50,70,.2)', zIndex: 20 }}>
          {shown.length === 0 && <div style={{ padding: 12, fontSize: 14, color: '#9aa5b1' }}>該当する候補がありません</div>}
          {shown.map((o, i) => (
            <div key={o.value} role="option" data-i={i} aria-selected={o.value === value} onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(i)}
              style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '7px 10px', fontSize: 14, cursor: 'pointer', background: i === hi ? '#e8f1fb' : '#fff', fontWeight: o.value === value ? 700 : 500, whiteSpace: 'nowrap' }}>
              {o.code && <span style={{ flex: 'none', minWidth: showSub ? 150 : 22, color: '#5b6773', fontVariantNumeric: 'tabular-nums' }}>{o.code}</span>}<span>{o.label}</span>
            </div>
          ))}
        </div>
      )}
    </span>
  );
}

const opts = (list: readonly string[]): ComboOption[] => list.map((o) => ({ value: o, code: o.split('：')[0], label: o.split('：')[1] ?? o }));
const himoku = (list: readonly (readonly [number, string])[]): ComboOption[] => list.map(([n, l]) => ({ value: String(n), code: String(n), label: l }));
const H_BS = himoku(HIMOKU_BS); const H_FUND: ComboOption[] = [{ value: '', code: '', label: '（なし）' }, ...himoku(HIMOKU_FUND)];
const ATTRS: { k: 'a' | 'b' | 'c' | 'd' | 'e' | 'f'; name: string; o: ComboOption[]; w: number }[] = [
  { k: 'a', name: '貸借', o: opts(A_OPTS), w: 84 }, { k: 'b', name: '特質', o: opts(B_OPTS), w: 112 }, { k: 'c', name: '特殊摘要', o: opts(C_OPTS), w: 112 },
  { k: 'd', name: '入力', o: opts(D_OPTS), w: 112 }, { k: 'e', name: '資金処理区分', o: opts(E_OPTS), w: 124 }, { k: 'f', name: '事業種別', o: opts(F_OPTS), w: 112 },
];

interface Props {
  draft: Draft;
  accent: string;
  funds: FundInfo[];
  parents: { value: string; label: string }[];
  /** 何を編集しているか（たたんだときに出す） */
  title: string;
  folded: boolean;
  onFold: (v: boolean) => void;
  onChange: (p: Partial<Draft>) => void;
  onKind: (k: Kind) => void;
  onParent: (v: string) => void;
  onSave: () => void;
  onCancel: () => void;
  /** 左側に置く追加のボタン（標準科目から選ぶ・その他の設定 など） */
  extra?: ReactNode;
}

export function AccountEditPanel({ draft: d, accent, funds, parents, title, folded, onFold, onChange, onKind, onParent, onSave, onCancel, extra }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const item = d.kind === '項目';
  const ready = !!d.parent && !!d.print.trim();
  // 右下のプロトタイプ確認用の表示と、一覧の横スクロールバーを、メニューの高さの分だけ上に逃がす
  useLayoutEffect(() => {
    const el = ref.current; const root = document.documentElement.style;
    if (!el) return undefined;
    const set = () => { root.setProperty('--acct-panel-h', `${el.offsetHeight}px`); root.setProperty('--bottom-panel-space', `${el.offsetHeight + 30}px`); };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => { ro.disconnect(); root.removeProperty('--acct-panel-h'); root.removeProperty('--bottom-panel-space'); };
  }, []);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (d.mode === 'insert') nameRef.current?.focus(); }, [d.mode, d.after]);

  const text = (k: 'print' | 'disp' | 'kana' | 'code' | 'kubun' | 'kani', label: string, o: { disabled?: boolean; w?: number | string; clean?: (v: string) => string; ph?: string } = {}) => (
    <input className="field-input" ref={k === 'print' ? nameRef : undefined} data-acct-field={k} aria-label={label} disabled={o.disabled} placeholder={o.ph} value={o.disabled ? '' : d[k]} onChange={(e) => onChange({ [k]: o.clean ? o.clean(e.target.value) : e.target.value })} style={{ ...(o.disabled ? off : ci), width: o.w ?? '100%' }} />
  );
  const col = (label: ReactNode, child: ReactNode, w?: number | string, grow?: boolean) => <div style={{ width: w, flex: grow ? '1 1 ' + (w ?? 0) + 'px' : 'none', minWidth: 0, display: 'grid', gap: 2, alignContent: 'start' }}><span style={cap}>{label}</span>{child}</div>;
  const fundOpts: ComboOption[] = useMemo(() => [{ value: '—', code: '', label: '（対応する資金科目なし）' }, ...funds.map((f) => ({ value: f.name, code: `${f.himoku} ${f.kubun}`, label: f.name, sub: f.kubun })), ...(['fundDr', 'fundCr'] as const).some((k) => d[k] === '（支払資金）') ? [{ value: '（支払資金）', code: '', label: '（支払資金）' }] : []], [funds, d.fundDr, d.fundCr]);
  const fundSide = (k: 'fundDr' | 'fundCr', label: string) => {
    const f = item ? undefined : funds.find((x) => x.name === d[k]);
    const ro = (v: string, w: number, l: string) => <input className="field-input" disabled aria-label={`${label}の${l}`} value={v} style={{ ...off, color: item ? '#9aa5b1' : '#48565f', width: w }} />;
    return (
      <div style={{ display: 'flex', gap: 6, flex: '1 1 0', minWidth: 0 }}>
        {col('キー', ro(f ? String(f.key) : '', 56, 'キー'))}{col('費目', ro(f?.himoku ?? '', 44, '費目'))}{col('区分コード', ro(f?.kubun ?? '', 138, '区分コード'))}
        {col(label, <CodeCombo id={k} label={label} value={item ? '' : d[k]} options={fundOpts} disabled={item} onChange={(v) => onChange({ [k]: v })} listWidth={420} showSub />, 160, true)}
      </div>
    );
  };
  const numOnly = (n: number) => (v: string) => digits(v).slice(0, n);
  const chev = (up: boolean) => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={up ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} /></svg>;

  return (
    <div ref={ref} data-acct-panel data-memo-panel="科目の編集" role="region" aria-label={title} style={{ position: 'sticky', bottom: 0, background: '#f7f9fb', borderTop: '2px solid #3d4a56', boxShadow: '0 -8px 24px rgba(34,48,60,.16)', borderRadius: '0 0 13px 13px' }}>
      {/* 左のメニューから開く一覧より下に置く。候補を開いている間だけ、右下の確認用の表示より前に出す */}
      <style>{'[data-acct-panel]{z-index:95}[data-acct-panel]:has([data-acct-list]){z-index:210}'}</style>
      <button type="button" data-acct-fold aria-expanded={!folded} onClick={() => onFold(!folded)} style={{ position: 'absolute', right: 20, bottom: '100%', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 14px', border: 'none', borderRadius: '9px 9px 0 0', background: '#3d4a56', color: '#fff', fontSize: 13, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' }}>{folded ? '開く' : 'たたむ'}{chev(folded)}</button>
      {folded ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 18px', fontSize: 14 }}><b style={{ color: '#c0392b' }}>{d.mode === 'edit' ? '編集中' : '新規'}</b><span style={{ fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span></div>
      ) : (
        <div style={{ padding: '10px 18px 12px', display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div role="radiogroup" aria-label="項目か科目か" style={{ display: 'flex', gap: 14 }}>
              {(['項目', '科目'] as const).map((k) => (
                <label key={k} title={d.mode === 'edit' ? '項目か科目かは、作成した後では変更できません' : undefined} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 15, fontWeight: 700, cursor: d.mode === 'edit' ? 'default' : 'pointer', color: d.mode === 'edit' && d.kind !== k ? '#b7c2cc' : undefined }}>
                  <input type="radio" name="acct-kind" data-acct-kind={k} checked={d.kind === k} disabled={d.mode === 'edit'} onChange={() => onKind(k)} style={{ width: 16, height: 16 }} />{k}
                </label>
              ))}
            </div>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, color: '#5b6773', fontWeight: 700 }}>キー<span data-acct-key style={{ padding: '3px 10px', border: '1px solid #cfd8e0', borderRadius: 6, background: '#eef1f4', color: d.mode === 'edit' ? '#22303c' : '#c0392b' }}>{d.mode === 'edit' ? d.key ?? '—' : '新規'}</span></span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 700, color: '#5b6773' }}>
              所属する項目
              <select data-acct-parent value={d.parent} onChange={(e) => onParent(e.target.value)} style={{ ...ci, width: 300, ...(d.parent ? {} : { background: '#fff3a8', border: '1px solid #d9b400' }) }}>
                {!d.parent && <option value="">選択してください</option>}
                {parents.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            {extra}
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button type="button" data-acct-cancel onClick={onCancel} style={btn()}>キャンセル</button>
              <span data-tip={ready ? undefined : '所属する項目と印刷用科目名を入力すると押せます'} style={{ display: 'inline-flex' }}><button type="button" className="submit-btn" data-acct-save disabled={!ready} onClick={onSave} style={{ ...btn(accent, true), opacity: ready ? 1 : 0.45, cursor: ready ? 'pointer' : 'not-allowed' }}>保存</button></span>
            </span>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
            {!d.fund && col('表示コード', text('code', '表示コード', { disabled: item, clean: numOnly(9) }), 78)}
            {col('費目', <CodeCombo id="himoku" label="費目" value={d.himoku} options={d.fund ? H_FUND : H_BS} onChange={(v) => onChange({ himoku: v })} />, 92)}
            {col('区分コード', text('kubun', '区分コード', { clean: (v) => v.normalize('NFKC').replace(/[^0-9-]/g, '').slice(0, 15) }), 138)}
            {col('印刷用科目名／表示用科目名', <>{text('print', '印刷用科目名', { clean: (v) => v.slice(0, 40), ph: '印刷用（40文字まで）' })}<span style={{ height: 2 }} />{text('disp', '表示用科目名', { ph: d.print || '表示用' })}</>, 200, true)}
            {col('フリガナ', text('kana', 'フリガナ'), 120, true)}
            <div style={{ display: 'grid', gap: 4, flex: 'none' }}>
              <div style={{ display: 'flex', gap: 6 }}>
                {ATTRS.filter((x) => !d.fund || x.k === 'f').map((x) => <div key={x.k} style={{ width: x.w }}>{col(d.fund ? x.name : <>{x.k.toUpperCase()} <span style={{ fontWeight: 500 }}>{x.name}</span></>, <CodeCombo id={x.k} label={x.name} value={item ? '' : d[x.k]} options={x.o} disabled={item} onChange={(v) => onChange({ [x.k]: v })} />, '100%')}</div>)}
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, fontWeight: 700, color: '#5b6773', whiteSpace: 'nowrap' }}>
                内部取引<CodeCombo id="internal" label="内部取引" value={item ? '' : d.internal} options={opts(INTERNAL_OPTS)} disabled={item} onChange={(v) => onChange({ internal: v, ...(v.startsWith('0') ? { partner: '' } : {}) })} width={170} />
                相手<CodeCombo id="partner" label="内部取引相手" value={item || d.internal.startsWith('0') ? '-' : d.partner} options={[{ value: '', code: '', label: '入力時に指定' }, ...SERVICES.map((s) => ({ value: s, code: s.split(' ')[0], label: s.split(' ').slice(1).join(' ') }))]} disabled={item || d.internal.startsWith('0')} onChange={(v) => onChange({ partner: v })} width={150} />
                本則<input className="field-input" disabled aria-label="本則" value="" style={{ ...off, width: 48 }} />
                簡易{text('kani', '簡易', { disabled: item, w: 48, clean: numOnly(2) })}
              </div>
            </div>
          </div>
          {!d.fund && (
            <div data-acct-funds style={{ display: 'flex', gap: 18, alignItems: 'flex-start', paddingTop: 8, borderTop: '1px solid #dde4ea', opacity: item ? 0.6 : 1 }}>
              <b style={{ fontSize: 14, paddingTop: 22, whiteSpace: 'nowrap' }}>資金科目</b>
              {fundSide('fundDr', '借方資金科目名')}{fundSide('fundCr', '貸方資金科目名')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
