// 別紙 ③ 補助金事業等収益明細書の 設定・編集（確認メモ #524）
//   現行システムと同じく、決算附属明細書設定の「集計方法」で見た目を変える。
//     科目による集計     … 「金額集計用の設定」（科目名・区分名・交付団体及び交付の目的）と「登録済みの明細データ」（見るだけ）
//     交付目的による集計 … 「登録済みの明細データ」だけ。編集できるのは交付目的だけ（一覧から選ぶ）
//     明細による集計     … 「登録済みの明細データ」だけ。すべて編集できる
//   明細データは伝票入力の「明細書への登録」で入れたもの。行の追加・削除はこの画面ではしない（現行と同じ）。

import type { CSSProperties } from 'react';
import { runExport } from './ExportDialog';
import { NUM, TD, TH } from './ReportShell';
import { btn, card, cardHead, input, numInput, toInt, yen } from './ui';
import type { Grant, HojoMethod } from '../store/hojoConfStore';

/** 明細データの列（rows の並び） */
export const HOJO_COLS = ['科目名', '入力区分', '月', 'Seq-No', '区分', '交付目的', '種類', '交付金額', '利用者から', 'うち国庫'];
export const HOJO_NUM = [7, 8, 9];
/** 見本の明細データ */
export const HOJO_SAMPLE: string[][] = [
  ['市区町村補助金収益', 'チャイルド保育園', '5月', '12', '保育事業', '○○市　一時預かり事業', '交付金額', '660000', '0', '0'],
  ['補助金収益', 'チャイルド保育園', '7月', '28', '保育事業', '○○市　障害児保育事業', '利用者からの収益', '0', '36000', '0'],
  ['都道府県補助金収益', 'チャイルド保育園', '8月', '33', '保育事業', '○○県　保育士等処遇改善事業', '交付金額', '420000', '0', '120000'],
];
/** 金額集計用の設定（科目による集計）：[科目名, 区分名, 交付団体及び交付の目的] */
export const hojoConfRows = (kubuns: string[], list: string[][]): string[][] => kubuns.map((k) => list.find((r) => r[0] === k) ?? [k, '保育事業', k]);
const grantLabel = (g: Grant) => [g.org, g.purpose].filter(Boolean).join('　');

/** 集計方法ごとに見せる列（rows の列の番号）。明細による集計の「交付目的」は「交付団体及び交付の目的」として見せる */
const VIEW: Record<HojoMethod, number[]> = {
  科目による集計: [0, 1, 2, 3, 7, 8, 9],
  交付目的による集計: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  明細による集計: [1, 5, 4, 7, 8, 9],
};
const colName = (m: HojoMethod, i: number) => (m === '明細による集計' && i === 5 ? '交付団体及び交付の目的' : HOJO_COLS[i]);

/** 印刷の表：集計方法ごとにまとめる */
export function hojoTable(method: HojoMethod, rows: string[][], conf: string[][]) {
  const header = ['区分', '交付団体及び交付の目的', '交付金額', '利用者からの収益', '合計', 'うち国庫補助金等'];
  const map = new Map<string, (string | number)[]>();
  rows.forEach((r) => {
    const purpose = method === '科目による集計' ? conf.find((c) => c[0] === r[0])?.[2] ?? r[0] : r[5];
    const kubun = method === '科目による集計' ? conf.find((c) => c[0] === r[0])?.[1] ?? r[4] : r[4];
    const key = kubun + '|' + purpose;
    const g = map.get(key) ?? [kubun, purpose, 0, 0, 0, 0];
    const a = toInt(r[7] ?? ''), u = toInt(r[8] ?? ''), k = toInt(r[9] ?? '');
    g[2] = (g[2] as number) + a; g[3] = (g[3] as number) + u; g[4] = (g[4] as number) + a + u; g[5] = (g[5] as number) + k;
    map.set(key, g);
  });
  return { header, rows: [...map.values()] };
}

export function HojoDetail({ method, rows, conf, grants, accent, onRows, onConf, toast }: { method: HojoMethod; rows: string[][]; conf: string[][]; grants: Grant[]; accent: string; onRows: (r: string[][]) => void; onConf: (r: string[][]) => void; toast: (m: string) => void }) {
  const cols = VIEW[method];
  const setCell = (ri: number, ci: number, v: string) => onRows(rows.map((r, i) => (i === ri ? r.map((c, k) => (k === ci ? v : c)) : r)));
  const setConf = (ri: number, v: string) => onConf(conf.map((r, i) => (i === ri ? [r[0], r[1], v] : r)));
  const cell: CSSProperties = { ...input, padding: '4px 8px', fontSize: 14 };
  const csv = () => toast(runExport({ kind: 'csv', title: '補助金事業等収益明細書_登録済みの明細データ', header: cols.map((i) => colName(method, i)), rows: rows.map((r) => cols.map((i) => r[i] ?? '')) }));
  const editable = (ci: number) => method === '明細による集計' || (method === '交付目的による集計' && ci === 5);
  const td = (r: string[], ri: number, ci: number) => {
    const c = r[ci] ?? '';
    const numeric = HOJO_NUM.includes(ci);
    if (!editable(ci)) return <td key={ci} style={numeric ? NUM : { ...TD, whiteSpace: 'nowrap' }}>{numeric ? yen(toInt(c)) : c}</td>;
    if (method === '交付目的による集計') {
      const list = grants.filter((g) => g.kubun === r[0]).map(grantLabel);
      const opts = list.includes(c) || !c ? list : [c, ...list];
      return <td key={ci} style={TD}><select className="field-input" data-hojo-purpose aria-label="交付目的" value={c} onChange={(e) => setCell(ri, ci, e.target.value)} style={{ ...cell, width: 200 }}>{!c && <option value="">（未選択）</option>}{opts.map((o) => <option key={o}>{o}</option>)}</select></td>;
    }
    return <td key={ci} style={numeric ? NUM : TD}><input className="field-input" data-hojo-cell={ci} aria-label={colName(method, ci)} value={numeric && c ? yen(toInt(c)) : c} onChange={(e) => setCell(ri, ci, numeric ? String(toInt(e.target.value)) : e.target.value)} inputMode={numeric ? 'numeric' : undefined} style={{ ...(numeric ? numInput : cell), padding: '4px 8px', fontSize: 14, width: numeric ? 92 : ci === 5 ? 190 : 108, minWidth: 0 }} /></td>;
  };
  return (
    <div data-hojo-detail={method} style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}><span style={{ fontSize: 12, fontWeight: 700, color: '#8290a0' }}>集計方法</span><b>{method}</b></div>
      {method === '科目による集計' && (
        <div style={card}>
          <div style={cardHead}>金額集計用の設定</div>
          <div style={{ overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={TH}>科目名</th><th style={TH}>区分名</th><th style={TH}>交付団体及び交付の目的</th></tr></thead>
              <tbody>
                {conf.map((r, ri) => <tr key={r[0]}><td style={{ ...TD, fontWeight: 700, whiteSpace: 'nowrap' }}>{r[0]}</td><td style={{ ...TD, whiteSpace: 'nowrap' }}>{r[1]}</td><td style={TD}><input className="field-input" data-hojo-conf={r[0]} aria-label={`${r[0]}の交付団体及び交付の目的`} value={r[2]} onChange={(e) => setConf(ri, e.target.value)} style={{ ...cell, minWidth: 280 }} /></td></tr>)}
                {conf.length === 0 && <tr><td colSpan={3} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>補助金事業等収益明細書用の科目がありません。</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div style={card}>
        <div style={cardHead}>登録済みの明細データ{method !== '明細による集計' && <button type="button" data-hojo-csv onClick={csv} style={{ ...btn(accent, false, true), marginLeft: 'auto' }}>CSVファイルに出力</button>}</div>
        <div style={{ overflow: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{cols.map((i) => <th key={i} style={{ ...TH, textAlign: HOJO_NUM.includes(i) ? 'right' : 'left', whiteSpace: 'nowrap' }}>{colName(method, i)}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, ri) => <tr key={ri}>{cols.map((ci) => td(r, ri, ci))}</tr>)}
              {rows.length === 0 && <tr><td colSpan={cols.length} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 24 }}>明細データがありません。</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
