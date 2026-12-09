// 区分の組織図（既存システムと同じく、階層を左から右への列に並べ、伝票を入力する区分は一番右の列にそろえる）
//   ログイン後の「伝票入力区分の選択」と、各種設定「法人・区分」の区分階層で同じ見た目を使う。

import type { CSSProperties, ReactNode } from 'react';
import { divisionLabel, type DivisionNode } from '../store/session';

const LINE = '#b3bfc9';
/** 伝票を入力できる区分か、集計・参照用の親区分か */
/** 種類は区分を追加するときに決め、後から変わらない（配下の有無では切り替えない。確認メモ #69／#70） */
export const kindOf = (n: DivisionNode) => (n.entry ? '入力区分' : '親区分');

/** 凡例（入力区分／親区分） */
export function OrgChartLegend() {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 12, fontWeight: 500, color: '#5b6773', flexWrap: 'wrap' }}>
      <span><b style={{ padding: '1px 7px', borderRadius: 8, background: '#eaf5ef', color: '#1f7a52', fontSize: 12 }}>入力区分</b>　伝票を入力できる</span>
      <span><b style={{ padding: '1px 7px', borderRadius: 8, background: '#eef2f6', color: '#5b6773', fontSize: 12 }}>親区分</b>　集計・参照用</span>
    </span>
  );
}

interface Props {
  tree: DivisionNode;
  accent: string;
  isSelected: (n: DivisionNode) => boolean;
  onSelect: (n: DivisionNode) => void;
  /** ダブルクリックで確定（区分の選択で使う） */
  onConfirm?: (n: DivisionNode) => void;
  /** 選べる区分か（既定：使用する区分だけ） */
  canSelect?: (n: DivisionNode) => boolean;
  /** カードの右に置く操作（区分階層の設定で「＋ 配下に追加」を出す） */
  action?: (n: DivisionNode) => ReactNode;
  /** カードのツールチップ */
  hint?: string;
  maxHeight?: number | string;
  /** 以前の並べ方の名残（いまは使わない） */
  fit?: boolean;
}

/* ---- 並べ方：既存システムと同じく、階層を左から右への列にし、伝票を入力する区分（入力区分）は一番右の列にそろえる ----
 *  親区分（法人・事業区分・拠点区分…）は階層ごとの列に置き、配下の行の高さに合わせて上下の中央に置く。
 *  入力区分はどの階層でも一番右の「入力区分」の列に置く（途中の列は罫線だけを通す）。行の高さはそろえる（罫線の位置を計算で決めるため） */
const LEVELS: DivisionNode['kind'][] = ['法人', '事業区分', '拠点区分', 'サービス区分', '小サービス区分', '合算'];
const ROW_H = 56;
const PARENT_W = 178;
const CONN_W = 26;
const ENTRY_W = 280;
interface Placed { n: DivisionNode; col: number; row: number; span: number; kids: Placed[] }
/** 区分を行と列に割り付ける（親区分は階層の列、入力区分・配下のない区分は最後の列） */
function layout(tree: DivisionNode) {
  const all: DivisionNode[] = [];
  const walk = (n: DivisionNode) => { all.push(n); (n.children ?? []).forEach(walk); };
  // 法人は列に入れず、組織図の一番上に置く（名称が長くても入りきるように。既存システムと同じ）
  const top = tree.kind === '法人' && (tree.children ?? []).length > 0;
  (top ? tree.children ?? [] : [tree]).forEach(walk);
  const parentKinds = LEVELS.filter((k) => all.some((n) => n.kind === k && !n.entry && (n.children ?? []).length > 0));
  const P = parentKinds.length;
  let row = 0;
  const place = (n: DivisionNode): Placed => {
    const kids = n.children ?? [];
    if (n.entry || kids.length === 0) { const p = { n, col: n.entry ? P : Math.max(parentKinds.indexOf(n.kind), 0), row, span: 1, kids: [] }; row += 1; return p; }
    const start = row;
    const placed = kids.map(place);
    return { n, col: parentKinds.indexOf(n.kind), row: start, span: Math.max(row - start, 1), kids: placed };
  };
  const roots = (top ? tree.children ?? [] : [tree]).map(place);
  return { corp: top ? tree : null, roots, P, rows: row, parentKinds };
}
/** 組織図の横幅の目安（区分の選択の画面の幅を決める） */
export function orgChartWidth(tree: DivisionNode) {
  const { P, corp } = layout(tree);
  return (corp ? CONN_W : 0) + P * (PARENT_W + CONN_W) + ENTRY_W + 40;
}

export function DivisionOrgChart({ tree, accent, isSelected, onSelect, onConfirm, canSelect = (n) => n.use !== false, action, hint, maxHeight = '54vh' }: Props) {
  const card = (n: DivisionNode) => {
    const selectable = canSelect(n);
    const k = kindOf(n);
    const on = isSelected(n);
    const off = n.use === false;
    const isEntry = k === '入力区分';
    // 区分のカラーはカード全体の背景にする（確認メモ #372）。入力区分は左端に緑の帯を付けて、親区分と見分ける
    const bc = on ? accent : off ? '#cfd8e0' : isEntry ? '#9cc9b0' : '#aab6c1';
    const base: CSSProperties = { border: `1px ${off ? 'dashed' : 'solid'} ${bc}`, background: on ? accent : off ? '#f6f8fa' : n.color ?? (isEntry ? '#fff' : '#f3f6f8'), color: on ? '#fff' : off ? '#9aa5b1' : '#22303c', boxShadow: on ? `0 0 0 3px ${accent}33` : isEntry && !off ? 'inset 4px 0 0 #1f7a52' : 'none' };
    const act = action?.(n);
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minWidth: 0 }}>
        <button
          type="button"
          data-division={divisionLabel(n)}
          data-division-kind={k}
          disabled={!selectable}
          aria-pressed={on}
          onClick={() => onSelect(n)}
          onDoubleClick={onConfirm ? () => onConfirm(n) : undefined}
          title={selectable ? [divisionLabel(n), hint].filter(Boolean).join('\n') : 'この区分は使用しない設定です'}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, height: ROW_H - 10, padding: isEntry ? '4px 10px 4px 14px' : '4px 10px', borderRadius: 10, textAlign: 'left', fontFamily: 'inherit', cursor: selectable ? 'pointer' : 'not-allowed', ...base }}
        >
          <span style={{ minWidth: 0, flex: 1 }}>
            <span style={{ display: 'flex', columnGap: 8, fontSize: 12, fontWeight: 700, color: on ? 'rgba(255,255,255,.85)' : '#8290a0', lineHeight: 1.3, whiteSpace: 'nowrap' }}><span>{n.kind}</span>{n.code && <span style={{ fontVariantNumeric: 'tabular-nums' }}>{n.code}</span>}</span>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 700, lineHeight: 1.35, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.name}</span>
          </span>
          {(off || isEntry) && <span style={{ flex: 'none', fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 8, background: on ? 'rgba(255,255,255,.25)' : off ? '#eef2f6' : '#eaf5ef', color: on ? '#fff' : off ? '#9aa5b1' : '#1f7a52' }}>{off ? '非使用' : '入力区分'}</span>}
        </button>
        {act}
      </div>
    );
  };
  const { corp, roots, P, rows, parentKinds } = layout(tree);
  // 列：親区分の列と罫線の列を交互に置き、最後に入力区分の列
  // 法人を上に置くときは、一番左に法人から各事業区分へつなぐ罫線の列を足す
  const L = corp ? 1 : 0;
  const colOf = (c: number) => L + (c >= P ? 2 * P + 1 : 2 * c + 1);
  const cols = [...(corp ? [`${CONN_W}px`] : []), ...parentKinds.flatMap(() => [`${PARENT_W}px`, `${CONN_W}px`]), `minmax(${ENTRY_W}px, 1fr)`].join(' ');
  const items: ReactNode[] = [];
  const line = '1.5px solid ' + LINE;
  const visit = (p: Placed) => {
    items.push(<div key={p.n.id} style={{ gridColumn: colOf(p.col), gridRow: `${p.row + 2} / span ${p.span}`, display: 'flex', alignItems: 'center', minWidth: 0, position: 'relative', zIndex: 1 }}>{card(p.n)}</div>);
    if (!p.kids.length) return;
    // 親から子への罫線：親の右の罫線の列に、親の中央から縦の線を引き、子の中央へ横の線を出す
    const center = (q: Placed) => ((q.row - p.row + q.span / 2) / p.span) * 100;
    const ys = p.kids.map(center);
    const top = Math.min(50, ...ys); const bottom = Math.max(50, ...ys);
    items.push(
      <div key={p.n.id + ':conn'} aria-hidden style={{ gridColumn: colOf(p.col) + 1, gridRow: `${p.row + 2} / span ${p.span}`, position: 'relative' }}>
        <span style={{ position: 'absolute', left: 0, width: '50%', top: '50%', borderTop: line }} />
        <span style={{ position: 'absolute', left: '50%', top: `${top}%`, height: `${bottom - top}%`, borderLeft: line }} />
        {ys.map((y, i) => <span key={i} style={{ position: 'absolute', left: '50%', right: 0, top: `${y}%`, borderTop: line }} />)}
      </div>,
    );
    // 子が次の列より右（入力区分の列など）にあるときは、途中の列に横の線を通す
    p.kids.forEach((q) => {
      const from = colOf(p.col) + 2; const to = colOf(q.col);
      if (to > from) items.push(<div key={q.n.id + ':pass'} aria-hidden style={{ gridColumn: `${from} / ${to}`, gridRow: `${q.row + 2} / span ${q.span}`, display: 'flex', alignItems: 'center' }}><span style={{ flex: 1, borderTop: line }} /></div>);
      visit(q);
    });
  };
  roots.forEach(visit);
  const line2 = '1.5px solid ' + LINE;
  const rootYs = roots.map((q) => ((q.row + q.span / 2) / Math.max(rows, 1)) * 100);
  const head: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#6b7783', padding: '0 2px 6px', whiteSpace: 'nowrap' };
  return (
    <div data-org-chart style={{ border: '1px solid #e2e8ee', borderRadius: 12, padding: '12px 16px 16px', maxHeight, overflow: 'auto', background: '#fbfcfd' }}>
      {/* 法人は一番上に、名称を省略せずに出す（既存システムと同じ） */}
      {corp && <div data-org-corp style={{ width: 'fit-content', maxWidth: '100%', minWidth: PARENT_W }}>{card(corp)}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: cols, gridTemplateRows: `auto repeat(${rows}, ${ROW_H}px)`, minWidth: L * CONN_W + P * (PARENT_W + CONN_W) + ENTRY_W, position: 'relative' }}>
        {corp && <div aria-hidden style={{ gridColumn: 1, gridRow: 1, position: 'relative' }}><span style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, borderLeft: line2 }} /></div>}
        {corp && (
          <div aria-hidden style={{ gridColumn: 1, gridRow: `2 / span ${rows}`, position: 'relative' }}>
            <span style={{ position: 'absolute', left: '50%', top: 0, height: `${Math.max(...rootYs)}%`, borderLeft: line2 }} />
            {rootYs.map((y, i) => <span key={i} style={{ position: 'absolute', left: '50%', right: 0, top: `${y}%`, borderTop: line2 }} />)}
          </div>
        )}
        {/* 列の見出し（既存システムと同じく、階層の名前を列の上に出す）。入力区分の列は薄い緑の地で示す */}
        {parentKinds.map((k, i) => <div key={k} style={{ ...head, gridColumn: L + 2 * i + 1, gridRow: 1 }}>{k}</div>)}
        <div data-entry-col-head style={{ ...head, gridColumn: L + 2 * P + 1, gridRow: 1, color: '#1f7a52' }}>入力区分（伝票を入力する区分）</div>
        <div aria-hidden style={{ gridColumn: L + 2 * P + 1, gridRow: `2 / span ${rows}`, background: '#eef7f1', borderRadius: 10, margin: '0 -8px' }} />
        {/* 区分の行は見出しの下（2行目）から */}
        {items}
      </div>
    </div>
  );
}
