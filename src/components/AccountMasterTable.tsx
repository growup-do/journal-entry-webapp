// 科目マスターの一覧（確認メモ #574）。
//   入りきらない列は横にスクロールし、「編集・入替」の列だけ右端に固定する。縦は日記帳と同じく画面のスクロールで送り、見出しはアプリの帯のすぐ下に固定する。
//   行をクリックすると選択、鉛筆かダブルクリックで編集。つまみのドラッグか ↑↓ で同じ項目の中の並び順を入れ替える。
//   行と行の間にマウスを載せると青い線と ⊕ を出し、押すとその位置に追加する。

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { IconButton } from './ui';
import { codeOf, depthOf, draftOfGroup, draftOfRow, fundList, isFund, type AcctRow, type After, type Draft, type GroupDef } from '../lib/accountMaster';

export type Item = { t: 'top'; name: string; count: number } | { t: 'group'; g: GroupDef; count: number } | { t: 'row'; r: AcctRow };

export const KindBadge = ({ kind }: { kind: '項目' | '科目' }) => (
  <span title={kind === '項目' ? '集計上の見出し（伝票には入力しません）' : '伝票に入力する科目'} style={{ flex: 'none', fontSize: 12, fontWeight: 800, lineHeight: '16px', padding: '0 6px', borderRadius: 5, border: '1px solid ' + (kind === '項目' ? '#3d4a56' : '#b9c6d2'), background: kind === '項目' ? '#3d4a56' : '#fff', color: kind === '項目' ? '#fff' : '#5b6773' }}>{kind}</span>
);

/** 区分コード：後ろに続く 00 は薄い灰色にして、前後の行と比べやすくする */
export function KubunText({ value, size = 14 }: { value: string; size?: number }) {
  if (!value) return null;
  const seg = value.split('-');
  let n = seg.length;
  while (n > 1 && /^0+$/.test(seg[n - 1])) n -= 1;
  return <span style={{ display: 'inline-flex', gap: size * 0.4, fontSize: size, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{seg.map((s, i) => <span key={i} style={{ color: i < n ? undefined : '#bcc6cf' }}>{s}</span>)}</span>;
}

interface Col { key: string; w: number; head: ReactNode; align?: 'center' }
const two = (a: string, b: string) => <span style={{ lineHeight: 1.25 }}><span style={{ display: 'block', color: '#22303c' }}>{a}</span><span style={{ fontWeight: 500 }}>{b}</span></span>;
const COLS: Col[] = [
  { key: 'kind', w: 124, head: '' },
  { key: 'code', w: 88, head: '表示コード' },
  { key: 'himoku', w: 54, head: '費目', align: 'center' },
  { key: 'kubun', w: 148, head: '区分コード' },
  { key: 'name', w: 262, head: <span style={{ lineHeight: 1.25 }}>印刷用科目名<br /><span style={{ fontWeight: 500 }}>表示用科目名</span></span> },
  { key: 'a', w: 62, head: two('A', '貸借'), align: 'center' },
  { key: 'b', w: 132, head: two('B', '特質') },
  { key: 'c', w: 76, head: two('C', '特殊摘要'), align: 'center' },
  { key: 'd', w: 56, head: two('D', '入力'), align: 'center' },
  { key: 'e', w: 168, head: two('E', '資金処理区分') },
  { key: 'f', w: 96, head: two('F', '事業種別') },
  { key: 'dr', w: 216, head: '借方資金科目' },
  { key: 'cr', w: 216, head: '貸方資金科目' },
  { key: 'internal', w: 150, head: '内部取引' },
  { key: 'partner', w: 132, head: '内部取引相手' },
];
const FUND_COLS: Col[] = [COLS[0], COLS[2], COLS[3], { ...COLS[4], w: 300 }, { key: 'acct', w: 220, head: '対応する勘定科目' }, COLS[10], COLS[13], COLS[14]];
const TOOL_W = 138;
/** 列の幅（見出しの罫線のドラッグで変える。確認メモ #600）。ブラウザに覚え、罫線のダブルクリックで元の幅に戻す */
const WIDTH_KEY = 'proto-acct-colw:';
const readWidths = (fund: boolean): Record<string, number> => { try { return JSON.parse(localStorage.getItem(WIDTH_KEY + (fund ? 'fund' : 'acct')) ?? '{}'); } catch { return {}; } };
const writeWidths = (fund: boolean, v: Record<string, number>) => { try { localStorage.setItem(WIDTH_KEY + (fund ? 'fund' : 'acct'), JSON.stringify(v)); } catch { /* ignore */ } };
const MIN_W = 44;

interface Props {
  items: Item[];
  rows: AcctRow[];
  fund: boolean;
  accent: string;
  draft: Draft | null;
  selKey: number | null;
  selGroup: string | null;
  bulk: number[];
  isOpen: (g: GroupDef) => boolean;
  dim: (r: AcctRow) => boolean;
  /** 絞り込み中など、追加・入替ができないとき */
  locked: boolean;
  onToggle: (g: GroupDef) => void;
  onPick: (it: Item) => void;
  onEdit: (it: Item) => void;
  onBulk: (key: number) => void;
  onMove: (it: Item, dir: -1 | 1) => void;
  canMove: (it: Item, dir: -1 | 1) => boolean;
  onDrop: (from: string, to: string, side: 'before' | 'after') => void;
  onInsert: (after: After) => void;
}
export const idOf = (it: Item) => (it.t === 'top' ? 'top:' + it.name : it.t === 'group' ? 'group:' + it.g.name : 'row:' + it.r.key);

const short = (opt: string) => opt.replace(/（.*?）/g, '').split('：')[1] ?? '';
const CSS = `
.am-row { position: relative; display: grid; width: 100%; background: var(--am-bg); border-bottom: 1px solid #e6ebf0; font-size: 14px; }
.am-row:hover { --am-bg: #fdecef; }
.am-row[data-sel] { --am-bg: #eaf1f8; }
.am-row[data-edit] { --am-bg: #fbdce2 !important; }
.am-row > .am-cell { display: flex; align-items: center; min-width: 0; padding: 4px 10px; border-left: 1px solid #e6ebf0; overflow: hidden; }
.am-row > .am-cell:first-child { border-left: none; }
.am-fix { position: sticky; right: 0; z-index: 2; background: var(--am-bg); border-left: 3px solid #8a97a3 !important; }
.am-tools { display: inline-flex; align-items: center; gap: 3px; visibility: hidden; }
.am-row:hover .am-tools, .am-row:focus-within .am-tools { visibility: visible; }
.am-arrow { width: 24px; height: 26px; padding: 0; border: 1px solid #cfd8e0; border-radius: 6px; background: #fff; color: #3d4a57; font-size: 14px; font-weight: 800; line-height: 1; font-family: inherit; cursor: pointer; }
.am-arrow:disabled { opacity: .35; cursor: default; }
.am-gap { position: absolute; left: 0; right: 0; bottom: -7px; height: 13px; z-index: 3; display: flex; align-items: center; justify-content: flex-end; opacity: 0; }
.am-gap::before { content: ''; position: absolute; left: 0; right: 0; top: 5px; height: 3px; background: #2f7fd6; }
.am-gap:hover, .am-gap:focus-within { opacity: 1; }
.am-gap button { position: sticky; right: 6px; width: 24px; height: 24px; margin: -6px 0; padding: 0; border: 2px solid #2f7fd6; border-radius: 50%; background: #fff; color: #2f7fd6; font-size: 18px; font-weight: 800; line-height: 18px; font-family: inherit; cursor: pointer; }
.am-row[data-drop='before'] { box-shadow: inset 0 3px 0 #2f7fd6; }
.am-row[data-drop='after'] { box-shadow: inset 0 -3px 0 #2f7fd6; }
.am-resize { position: absolute; top: 0; bottom: 0; right: -4px; width: 8px; z-index: 2; cursor: col-resize; touch-action: none; }
.am-resize::after { content: ''; position: absolute; top: 6px; bottom: 6px; left: 3px; width: 2px; border-radius: 1px; background: transparent; }
.am-resize:hover::after, .am-resize[data-on]::after { background: #2f7fd6; }
.am-body { scrollbar-width: none; }
.am-body::-webkit-scrollbar { display: none; }
`;

export function AccountMasterTable(p: Props) {
  const [widths, setWidths] = useState<Record<string, number>>(() => readWidths(p.fund));
  useEffect(() => { setWidths(readWidths(p.fund)); }, [p.fund]);
  const [resizing, setResizing] = useState<string | null>(null);
  const cols = (p.fund ? FUND_COLS : COLS).map((c) => (widths[c.key] ? { ...c, w: widths[c.key] } : c));
  const width = cols.reduce((n, c) => n + c.w, TOOL_W);
  // 科目名の列は残りの幅いっぱいに広げる（幅を変えたあとは、その幅にする）
  const grid = [...cols.map((c) => (c.key === 'name' && !widths.name ? `minmax(${c.w}px, 1fr)` : `${c.w}px`)), `${TOOL_W}px`].join(' ');
  const startResize = (e: ReactPointerEvent<HTMLDivElement>, key: string) => {
    e.preventDefault(); e.stopPropagation();
    const cell = e.currentTarget.parentElement;
    const x0 = e.clientX; const w0 = cell ? cell.getBoundingClientRect().width / (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-zoom')) || 1) : 100;
    const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-zoom')) || 1;
    setResizing(key);
    let last = widths;
    const move = (ev: PointerEvent) => { const w = Math.max(MIN_W, Math.round(w0 + (ev.clientX - x0) / zoom)); last = { ...last, [key]: w }; setWidths(last); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); setResizing(null); writeWidths(p.fund, last); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const resetWidth = (key: string) => { const n = { ...widths }; delete n[key]; setWidths(n); writeWidths(p.fund, n); };
  const head = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return undefined;
    const check = () => setWide(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);
  /** 見出し・一覧・下の横スクロールバーの位置をそろえる */
  const sync = (from: HTMLDivElement | null) => {
    if (!from) return;
    [head.current, body.current, bar.current].forEach((el) => { if (el && el !== from && Math.abs(el.scrollLeft - from.scrollLeft) > 0.5) el.scrollLeft = from.scrollLeft; });
  };
  const funds = new Map(fundList(p.rows).map((f) => [f.name, f]));
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; side: 'before' | 'after' } | null>(null);

  // 編集を始めた行が、見出しや下の編集メニューに隠れないようにする
  const editId = p.draft && p.draft.fund === p.fund ? (p.draft.mode === 'insert' ? 'insert' : p.draft.mode === 'edit' ? (p.draft.key != null ? 'row:' + p.draft.key : 'group:' + p.draft.group) : null) : null;
  useEffect(() => {
    if (!editId) return undefined;
    const t = window.setTimeout(() => {
      const el = body.current?.querySelector('[data-edit]'); const panel = document.querySelector('[data-acct-panel]');
      if (!el) return;
      const r = el.getBoundingClientRect(); const bottom = (panel?.getBoundingClientRect().top ?? window.innerHeight) - 130; const top = (head.current?.getBoundingClientRect().bottom ?? 120) + 8;
      if (r.bottom > bottom) window.scrollBy({ top: r.bottom - bottom });
      else if (r.top < top) window.scrollBy({ top: r.top - top });
    }, 60);
    return () => window.clearTimeout(t);
  }, [editId]);

  const fundCell = (name: string) => {
    if (!isFund(name)) return <span style={{ color: '#9aa5b1' }}>{name === '—' ? '' : name}</span>;
    const f = funds.get(name);
    return <span style={{ minWidth: 0, lineHeight: 1.35 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>{f && <span style={{ color: '#7a8794', display: 'inline-flex', gap: 6, fontSize: 12 }}>{f.himoku}<KubunText value={f.kubun} size={12} /></span>}</span>;
  };
  const cut = (s: string, title = s) => <span title={title} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s}</span>;
  const mark = (on: boolean) => <span style={{ color: on ? '#22303c' : '#9aa5b1', fontWeight: 700 }}>{on ? '○' : '×'}</span>;
  /** 1 行の表示。編集中の行は、下の編集メニューで入力している内容をそのまま出す */
  const cell = (key: string, d: Draft, extra: { acct?: string; color?: AcctRow['color'] }): ReactNode => {
    const item = d.kind === '項目';
    switch (key) {
      case 'code': return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{d.code}</span>;
      case 'himoku': return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{d.himoku}</span>;
      case 'kubun': return <KubunText value={d.kubun} />;
      case 'name': return (
        <span style={{ minWidth: 0, lineHeight: 1.35 }}>
          <span title={d.print} style={{ display: 'block', fontWeight: item ? 800 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', ...(extra.color ? { color: extra.color.fg, background: extra.color.bg, borderRadius: 4, padding: '0 4px', margin: '0 -4px' } : {}) }}>{d.print || '　'}</span>
          <span title={d.disp} style={{ display: 'block', fontSize: 12, color: '#7a8794', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.disp || d.print || '　'}</span>
        </span>
      );
      case 'acct': return item ? null : cut(extra.acct ?? '');
    }
    if (item) return null;
    switch (key) {
      case 'a': return short(d.a);
      case 'b': return codeOf(d.b) === '0' ? null : cut(short(d.b), d.b);
      case 'c': return mark(codeOf(d.c) === '1');
      case 'd': return mark(codeOf(d.d) === '1');
      case 'e': return cut(short(d.e), d.e);
      case 'f': return codeOf(d.f) === '0' ? null : cut(short(d.f), d.f);
      case 'dr': return fundCell(d.fundDr);
      case 'cr': return fundCell(d.fundCr);
      case 'internal': return codeOf(d.internal) === '0' ? null : cut(short(d.internal), d.internal);
      case 'partner': return codeOf(d.internal) === '0' ? null : d.partner ? cut(d.partner) : <span style={{ color: '#7a8794' }}>入力時に指定</span>;
      default: return null;
    }
  };

  const line = (opt: { id: string; d: Draft; it: Item | null; depth: number; /** 科目名の字下げの段（大項目 0・項目 1〜・科目はその下） */ level: number; bg: string; first: ReactNode; sel?: boolean; dim?: boolean; extra?: { acct?: string; color?: AcctRow['color'] } }) => {
    const editing = opt.id === editId;
    const it = opt.it;
    const move = it && it.t !== 'top' && !p.locked && !p.draft;
    const after: After | null = !it || p.locked || p.draft ? null : it.t === 'row' ? { kind: 'row', key: it.r.key } : { kind: it.t, name: it.t === 'top' ? it.name : it.g.name };
    const status = editing ? (p.draft!.mode === 'insert' ? '新規' : '編集中') : null;
    return (
      <div key={opt.id} className="am-row" role="row" data-am-row={opt.id} data-edit={editing || undefined} data-sel={opt.sel || undefined} data-drop={over && over.id === opt.id && drag !== opt.id ? over.side : undefined} aria-selected={!!opt.sel} tabIndex={it && it.t !== 'top' ? 0 : undefined}
        onClick={it ? () => p.onPick(it) : undefined}
        onDoubleClick={it && it.t !== 'top' ? () => p.onEdit(it) : undefined}
        onKeyDown={it && it.t !== 'top' ? (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) p.onEdit(it); } : undefined}
        onDragOver={drag ? (e) => { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const side = e.clientY < r.top + r.height / 2 ? 'before' as const : 'after' as const; if (!over || over.id !== opt.id || over.side !== side) setOver({ id: opt.id, side }); } : undefined}
        onDrop={drag ? (e) => { e.preventDefault(); if (over) p.onDrop(drag, over.id, over.side); setDrag(null); setOver(null); } : undefined}
        style={{ gridTemplateColumns: grid, minWidth: width, minHeight: opt.d.kind === '項目' ? 42 : 46, ['--am-bg' as string]: opt.bg, cursor: it && it.t !== 'top' ? 'pointer' : 'default', opacity: drag === opt.id ? 0.5 : 1 }}>
        {cols.map((c) => c.key === 'kind'
          ? <div key={c.key} className="am-cell" role="cell" style={{ gap: 6, paddingLeft: 8 + opt.depth * 12 }}>{opt.first}</div>
          // 科目名は項目の階層に合わせて字下げする（大項目＞項目＞科目。確認メモ #601）
          : <div key={c.key} className="am-cell" role="cell" style={{ justifyContent: c.align === 'center' ? 'center' : undefined, color: opt.dim ? '#9aa5b1' : undefined, paddingLeft: c.key === 'name' ? 10 + opt.level * 18 : undefined }}>{cell(c.key, opt.d, opt.extra ?? {})}</div>)}
        <div className="am-cell am-fix" role="cell" style={{ justifyContent: 'center', overflow: 'visible' }} onDoubleClick={(e) => e.stopPropagation()}>
          {status ? <b data-am-status style={{ color: '#c0392b', fontSize: 14 }}>{status}</b> : it && it.t !== 'top' && (
            <span className="am-tools" onClick={(e) => e.stopPropagation()}>
              {move && <span data-am-handle draggable onDragStart={(e) => { setDrag(opt.id); e.dataTransfer.effectAllowed = 'move'; const row = e.currentTarget.closest('.am-row'); if (row) e.dataTransfer.setDragImage(row, 20, 20); }} onDragEnd={() => { setDrag(null); setOver(null); }} title="ドラッグして並び順を入れ替えます" style={{ cursor: 'grab', color: '#6b7783', fontSize: 15, letterSpacing: -2, padding: '4px 6px 4px 2px', userSelect: 'none' }}>⋮⋮</span>}
              <IconButton icon="edit" label="編集" above size={28} color="#3d4a57" data-am-edit onClick={() => p.onEdit(it)} />
              {move && <><button type="button" className="am-arrow" data-am-up aria-label="1 つ上へ" title="1 つ上へ" disabled={!p.canMove(it, -1)} onClick={() => p.onMove(it, -1)}>↑</button>
                <button type="button" className="am-arrow" data-am-down aria-label="1 つ下へ" title="1 つ下へ" disabled={!p.canMove(it, 1)} onClick={() => p.onMove(it, 1)}>↓</button></>}
            </span>
          )}
        </div>
        {after && !drag && <div className="am-gap" data-am-gap onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}><button type="button" aria-label="ここに追加" title="ここに追加します" onClick={() => p.onInsert(after)}>＋</button></div>}
      </div>
    );
  };

  const shown = (id: string, d: Draft) => (id === editId && p.draft ? p.draft : d);
  const out: ReactNode[] = [];
  const insertLine = () => {
    const d = p.draft!;
    const depth = d.kind === '項目' ? 0 : 1;
    return line({ id: 'insert', d, it: null, depth, level: depth + 1, bg: '#fbdce2', first: <><span style={{ width: 22 }} /><KindBadge kind={d.kind} /></> });
  };
  p.items.forEach((it) => {
    const id = idOf(it);
    if (it.t === 'top') {
      out.push(line({ id, it, depth: 0, level: 0, bg: '#dfe6ec', d: { ...EMPTY, print: it.name, disp: `${it.count} 科目` }, first: <KindBadge kind="項目" /> }));
    } else if (it.t === 'group') {
      const open = p.isOpen(it.g);
      out.push(line({
        id, it, depth: depthOf(it.g), level: 1 + depthOf(it.g), bg: '#eef3f8', sel: p.selGroup === it.g.name, d: shown(id, draftOfGroup(it.g, p.fund)),
        first: <>
          <button type="button" aria-expanded={open} aria-label={open ? '科目をたたむ' : '科目を開く'} title={open ? '科目をたたむ' : '科目を開く'} data-am-toggle={it.g.name} onClick={(e) => { e.stopPropagation(); p.onToggle(it.g); }} onDoubleClick={(e) => e.stopPropagation()} style={{ flex: 'none', width: 22, height: 24, border: 'none', background: 'transparent', color: '#48565f', fontSize: 12, cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>{open ? '▼' : '▶'}</button>
          <KindBadge kind="項目" />
        </>,
      }));
    } else {
      const r = it.r;
      out.push(line({
        id, it, depth: 1 + depthOf(p.rows.length ? groupOf(p, r) : EMPTY_G), level: 2 + depthOf(p.rows.length ? groupOf(p, r) : EMPTY_G), bg: '#fff', sel: p.selKey === r.key, dim: p.dim(r), d: shown(id, draftOfRow(r, p.fund)), extra: { acct: r.fundOnly ? '' : r.dispName, color: p.fund ? null : r.color },
        first: <>
          <input type="checkbox" checked={p.bulk.includes(r.key)} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onChange={() => p.onBulk(r.key)} aria-label={`${r.dispName}を選択（まとめて設定）`} title="チェックして「まとめて設定」" style={{ margin: 0 }} data-bulk-check />
          <KindBadge kind="科目" />
        </>,
      }));
    }
    const a = p.draft?.after;
    if (editId === 'insert' && a && (a.kind === 'row' ? id === 'row:' + a.key : id === a.kind + ':' + a.name)) out.push(insertLine());
  });

  return (
    <div data-acct-table role="table" aria-label={p.fund ? '資金科目の一覧' : '勘定科目の一覧'}>
      <style>{CSS}</style>
      <div ref={head} onScroll={() => sync(head.current)} style={{ position: 'sticky', top: 'var(--app-top-h, 52px)', zIndex: 5, overflow: 'hidden', background: '#f1f4f7', borderTop: '1px solid #d5dde4', borderBottom: '1px solid #cfd8e0' }}>
        <div role="row" style={{ display: 'grid', gridTemplateColumns: grid, minWidth: width, minHeight: 42, fontSize: 12, fontWeight: 700, color: '#5b6773', ['--am-bg' as string]: '#f1f4f7' }}>
          {cols.map((c, i) => <div key={c.key} role="columnheader" data-am-col={c.key} style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: c.align === 'center' ? 'center' : undefined, textAlign: c.align, padding: '4px 10px', borderLeft: i ? '1px solid #dde4ea' : undefined, whiteSpace: 'nowrap', minWidth: 0, overflow: 'visible' }}>
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.key === 'name' && p.fund ? <span style={{ lineHeight: 1.25 }}>資金科目名<br /><span style={{ fontWeight: 500 }}>表示用科目名</span></span> : c.head}</span>
            {/* 右の罫線をつまんで幅を変える（確認メモ #600） */}
            <div className="am-resize" data-am-resize={c.key} data-on={resizing === c.key || undefined} role="separator" aria-orientation="vertical" aria-label="列の幅を変える" title="ドラッグで列の幅を変えます（ダブルクリックで元の幅）" onPointerDown={(e) => startResize(e, c.key)} onDoubleClick={() => resetWidth(c.key)} />
          </div>)}
          <div role="columnheader" data-am-col="tools" className="am-fix" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>編集・入替</div>
        </div>
      </div>
      <div ref={body} className="am-body" data-am-body onScroll={() => sync(body.current)} style={{ overflowX: 'auto', paddingBottom: 8 }}>
        {out.length ? out : <div style={{ padding: 28, color: '#9aa5b1', fontSize: 14, textAlign: 'center' }}>条件に合う科目がありません。</div>}
      </div>
      {/* 横スクロールバー：一覧の一番下まで送らなくても使えるように、画面の下端に固定する */}
      {wide && <div ref={bar} data-am-bar onScroll={() => sync(bar.current)} style={BAR}><div style={{ width, height: 1 }} /></div>}
    </div>
  );
}
const BAR: CSSProperties = { position: 'sticky', bottom: 'var(--acct-panel-h, 0px)', zIndex: 6, overflowX: 'scroll', overflowY: 'hidden', height: 14, background: '#f1f4f7', borderTop: '1px solid #dde4ea' };
const EMPTY: Draft = { mode: 'edit', fund: false, kind: '項目', key: null, group: null, after: null, parent: '', code: '', himoku: '', kubun: '', print: '', disp: '', kana: '', a: '', b: '', c: '', d: '', e: '', f: '', internal: '', partner: '', fundDr: '', fundCr: '', kani: '' };
const EMPTY_G: GroupDef = { name: '', top: '', cls: '資産', himoku: '', fundHimoku: '', prefix: '' };
const groupOf = (p: Props, r: AcctRow): GroupDef => { const it = p.items.find((x) => x.t === 'group' && x.g.name === r.group); return it && it.t === 'group' ? it.g : EMPTY_G; };
