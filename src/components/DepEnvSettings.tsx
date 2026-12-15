// 減価償却の環境設定（旧 動作環境設定）。減価償却の画面の歯車と、ヘッダーの「各種設定 › 減価償却の環境設定」の両方から開く（確認メモ #551）。
//   どの画面からでも開けるように、設定値はこのファイルの小さな store で共有する（画面を移っても残る）。
//   端数処理の詳細設定（MethodDetailModal）は、固定資産の登録の「端数処理設定」でも同じ画面を使う（確認メモ #558）。

import { useRef, useState, useSyncExternalStore } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { Modal } from './Modal';
import { ToastView, useToast } from './Toast';
import { HelpTip, Notice } from './ui';
import { askConfirm } from './ConfirmDialog';

/* ================= 減価償却の画面と共通の部品 ================= */
export const USER = '鈴木';
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const stamp = () => { const d = new Date(); return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };
export const numOf = (s: string) => parseInt(String(s || '').replace(/[^0-9]/g, ''), 10) || 0;
export const IN: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: '1px solid #cfd8e0', borderRadius: 7, fontSize: 14, fontFamily: 'inherit', outline: 'none', background: '#fff', color: '#22303c' };
export const IN_NUM: CSSProperties = { ...IN, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
export const LBL: CSSProperties = { fontSize: 12, fontWeight: 700, color: '#8290a0', marginBottom: 4, display: 'block' };
export const BTN = (color = '#5b6773', solid = false): CSSProperties => ({ padding: '7px 12px', borderRadius: 7, border: '1px solid ' + (solid ? color : '#cfd8e0'), background: solid ? color : '#fff', color: solid ? '#fff' : color, fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap' });
export const FOOT: CSSProperties = { display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 };
export const noIme = (e: KeyboardEvent) => e.nativeEvent.isComposing || (e.nativeEvent as unknown as { keyCode: number }).keyCode === 229;

/** 動作環境設定「除却物件および移管物件の当期減価償却額」（確認メモ #282） */
export type DispCalc = '計算しない（期首価額を除却損／移管損とする）' | '除却月／移管月まで（月按分する）';

export const FA_ACCOUNTS = ['土地　－基本財産－', '建物　－基本財産－', '建物　－その他－', '構築物', '器具及び備品', '車両運搬具', 'ソフトウェア'];
/** 並び順項目（コード 100〜499 ＋ 名称）。100 の位：1＝基本財産、2＝有形固定資産、3＝無形固定資産、4＝備品（確認メモ #285） */
export interface SortItem { code: string; name: string }
export const DEFAULT_SORT_ITEMS: SortItem[] = [
  ['101', '土地'], ['102', '建物'], ['201', '土地'], ['202', '建物'], ['203', '構築物'], ['204', '機械及び装置'], ['205', '車輌運搬具'], ['206', '器具及び備品'], ['207', '有形リース資産'],
  ['301', '建設仮勘定'], ['302', '権利'], ['303', 'ソフトウエア'], ['304', '無形リース資産'], ['305', '投資有価証券'], ['306', '長期貸付金'], ['307', '事業区分間長期貸付金'], ['308', '拠点区分間長期貸付金'],
  ['309', '退職給付引当資産'], ['310', '長期預り金積立資産'], ['311', '○○積立資産'], ['312', '差入保証金'], ['313', '長期前払費用'], ['314', 'その他の固定資産'], ['401', '備品'],
].map(([code, name]) => ({ code, name }));
export const sortLabel = (it: SortItem) => `${it.code} ${it.name}`;
/** 科目から並び順項目の初期値を選ぶ（基本財産の科目は 1＊＊、それ以外は 2＊＊・3＊＊ の同じ名称） */
export const sortFor = (items: SortItem[], account: string) => {
  const base = account.split('　')[0].replace('ソフトウェア', 'ソフトウエア').replace('車両', '車輌');
  const basic = account.includes('基本財産');
  return (items.find((it) => it.name === base && (basic ? it.code.startsWith('1') : !it.code.startsWith('1'))) ?? items[0])?.code ?? '';
};

/** 端数処理の種類（確認メモ #557。どの計算の段階でも同じ選択肢） */
export const FRAC_MODES = ['なし', '1円未満切り捨て', '1円未満切り上げ', '1円未満四捨五入', '10円未満切り捨て', '10円未満切り上げ', '100円未満切り捨て', '100円未満切り上げ', '1,000円未満切り捨て', '1,000円未満切り上げ'] as const;
export type FracMode = (typeof FRAC_MODES)[number];
/** 計算式の 3 か所（減価償却額／1か月あたりの減価償却額／当期減価償却額）の端数処理 */
export type FracSteps = [FracMode, FracMode, FracMode];
/** 償却方法ごとの端数処理設定（現行の減価償却計算式のどこで端数処理をするか。確認メモ #557） */
export interface MethodDetail {
  /** 計算１（償却率で計算） */ calc1: FracSteps;
  /** 計算２（耐用年数で計算） */ calc2: FracSteps;
  /** 備忘価額（単価）の円：取得価額分／国庫補助金分 */ memoCost: number; memoSub: number;
  /** 残存価額の％：取得価額分／国庫補助金分 */ residualCost: number; residualSub: number;
  /** 残価保証額の％：取得価額分／国庫補助金分 */ guaranteeCost: number; guaranteeSub: number;
}
export const ENV_METHODS = ['定額法', '旧定額法', '旧定額法（備忘）', 'リース定額法'] as const;
/** 既定：1か月あたりは端数処理をしない（切り捨てると、12か月分の合計が年額より少なくなるため） */
export const DEFAULT_STEPS: FracSteps = ['1円未満切り捨て', 'なし', '1円未満切り捨て'];
export const DEFAULT_DETAIL = (): MethodDetail => ({ calc1: [...DEFAULT_STEPS], calc2: [...DEFAULT_STEPS], memoCost: 1, memoSub: 0, residualCost: 10, residualSub: 0, guaranteeCost: 0, guaranteeSub: 0 });
/** 償却方法で使う設定（備忘価額・残存価額・残価保証額、計算１があるか） */
export const methodUses = (m: string) => ({ calc1: m !== 'リース定額法', memo: m === '定額法' || m === '旧定額法（備忘）', residual: m === '旧定額法' || m === '旧定額法（備忘）', guarantee: m === 'リース定額法' });
/** 一覧に出す要約 */
export const detailSummary = (m: string, d: MethodDetail) => {
  const u = methodUses(m);
  return [u.memo && `備忘価額 ${d.memoCost}円／${d.memoSub}円`, u.residual && `残存価額 ${d.residualCost}%／${d.residualSub}%`, u.guarantee && `残価保証額 ${d.guaranteeCost}%／${d.guaranteeSub}%`].filter(Boolean).join('　');
};

/* ================= 設定値の store ================= */
/** 定額計算方法の日付別設定（取得年月日指定。確認メモ #577）：境界の取得年月日までと、それより後で、定額法の計算方法を分ける */
export interface DateSplit { gengo: string; y: string; m: string; d: string; before: { dep: string; sub: string }; after: { dep: string; sub: string } }
const DEFAULT_DATE_SPLIT: DateSplit = { gengo: '平成', y: '19', m: '3', d: '31', before: { dep: '旧償却率を乗ずる方法', sub: '旧償却率を乗ずる方法' }, after: { dep: '償却率を乗ずる方法', sub: '償却率を乗ずる方法' } };
const TEIGAKU_CALC = ['旧償却率を乗ずる方法', '耐用年数で除算する方法', '償却率を乗ずる方法'];
interface DepGeneral { method: string; dep: string; sub: string; byDate: boolean; dateSplit: DateSplit; zero: boolean; gengo: boolean; shade: string; line: string }
interface DepEnv {
  general: DepGeneral;
  dispCalc: DispCalc;
  sortItems: SortItem[];
  /** 備忘価額0円設定の科目（確認メモ #555） */ zeroMemo: string[];
  /** 償却方法ごとの端数処理（確認メモ #557） */ details: Record<string, MethodDetail>;
  /** 環境設定を登録した記録（操作ログの「システム」に出す） */ logs: { time: string; action: string }[];
}
let depEnv: DepEnv = {
  general: { method: '定額法', dep: '償却率を乗ずる方法', sub: '償却率を乗ずる方法', byDate: false, dateSplit: DEFAULT_DATE_SPLIT, zero: true, gengo: true, shade: '#eef9fb', line: '#ff7a00' },
  dispCalc: '除却月／移管月まで（月按分する）',
  sortItems: DEFAULT_SORT_ITEMS,
  zeroMemo: [],
  details: Object.fromEntries(ENV_METHODS.map((m) => [m, DEFAULT_DETAIL()])),
  logs: [],
};
const subs = new Set<() => void>();
const setDepEnv = (patch: Partial<DepEnv>) => { depEnv = { ...depEnv, ...patch }; subs.forEach((f) => f()); };
export const useDepEnv = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => depEnv);

/** 端数処理をした額。「なし」はそのまま返す */
const fracBy = (v: number, m: FracMode) => {
  if (m === 'なし') return v;
  const unit = Number(m.replace(/円.*$/, '').replace(/,/g, ''));
  const x = v / unit;
  // 割り算の誤差（99999.9999… など）で 1 つずれないように、ごく小さい差は切り捨て・切り上げの前にならす
  return (m.endsWith('切り上げ') ? Math.ceil(x - 1e-7) : m.endsWith('四捨五入') ? Math.round(x + 1e-7) : Math.floor(x + 1e-7)) * unit;
};
/** 計算２（耐用年数で計算）：償却する額÷耐用年数[端数]÷12[端数]×月数[端数]。最後が「なし」のときも円未満は切り捨てる */
export const depByLife = (base: number, life: number, months: number, steps: FracSteps) =>
  Math.max(0, Math.floor(fracBy(fracBy(fracBy(base / life, steps[0]) / 12, steps[1]) * months, steps[2]) + 1e-7));
export const sameDetail = (a: MethodDetail, b: MethodDetail) => JSON.stringify(a) === JSON.stringify(b);
/** 端数処理の設定で使う償却方法（全項目手入力で自由に書いた償却方法は定額法の設定を使う） */
export const detailKey = (m: string) => ((ENV_METHODS as readonly string[]).includes(m) ? m : '定額法');

/** 償却方法ごとの端数処理設定（動作環境設定）。計算式の各段階に端数処理を選ぶ（確認メモ #557） */
export function MethodDetailModal({ method, value, env, onClose, onSave, accent }: { method: string; value: MethodDetail; /** 固定資産ごとの設定として開くときの、環境設定の内容（確認メモ #558） */ env?: MethodDetail; onClose: () => void; onSave: (v: MethodDetail) => void; accent: string }) {
  const [v, setV] = useState<MethodDetail>(value);
  const u = methodUses(method);
  const fracSel = (key: 'calc1' | 'calc2', i: number, label: string) => (
    <select aria-label={label} data-frac={`${key}-${i}`} value={v[key][i]} onChange={(e) => setV({ ...v, [key]: v[key].map((x, k) => (k === i ? (e.target.value as FracMode) : x)) as FracSteps })} style={{ ...IN, width: 'auto', padding: '4px 6px', fontSize: 13 }}>{FRAC_MODES.map((o) => <option key={o}>{o}</option>)}</select>
  );
  const op: CSSProperties = { fontSize: 14, color: '#22303c', whiteSpace: 'nowrap' };
  const formula = (key: 'calc1' | 'calc2', title: string, first: string) => (
    <div data-frac-formula={key} style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: '10px 12px' }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 6px' }}>
        <span style={op}>{first}＝ 減価償却額</span>{fracSel(key, 0, `${title}：減価償却額の端数処理`)}
        <span style={op}>÷ 12 ＝ 1か月あたりの減価償却額</span>{fracSel(key, 1, `${title}：1か月あたりの減価償却額の端数処理`)}
        <span style={op}>× 減価償却月数 ＝ 当期減価償却額</span>{fracSel(key, 2, `${title}：当期減価償却額の端数処理`)}
      </div>
    </div>
  );
  const pair = (label: string, unit: string, a: keyof MethodDetail, b: keyof MethodDetail) => (
    <div data-frac-param={label} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 14 }}>
      <span style={{ fontWeight: 700, minWidth: 130 }}>{label}</span>
      <span>取得価額分</span><input className="field-input" aria-label={`${label}（取得価額分）`} value={String(v[a])} onChange={(e) => setV({ ...v, [a]: numOf(e.target.value) })} inputMode="numeric" style={{ ...IN_NUM, width: 80 }} /><span>{unit}</span>
      <span style={{ marginLeft: 12 }}>国庫補助金分</span><input className="field-input" aria-label={`${label}（国庫補助金分）`} value={String(v[b])} onChange={(e) => setV({ ...v, [b]: numOf(e.target.value) })} inputMode="numeric" style={{ ...IN_NUM, width: 80 }} /><span>{unit}</span>
    </div>
  );
  return (
    <Modal open onClose={onClose} width={900} title={env ? '端数処理設定' : `${method}の端数処理設定`}>
      <div data-method-detail={method} style={{ padding: '12px 22px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {env && <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#8290a0' }}>償却方法</span><b data-own-method>{method}</b>
          <HelpTip size={14} text={['この固定資産だけに使う設定です', '変更しないあいだは、環境設定の内容で計算します']} />
          <button type="button" className="btn-outline" data-own-reset disabled={sameDetail(v, env)} onClick={() => setV(env)} style={{ ...BTN(), marginLeft: 'auto', padding: '5px 12px', opacity: sameDetail(v, env) ? 0.5 : 1 }}>環境設定の内容に戻す</button>
        </div>}
        {u.calc1 && formula('calc1', '計算１（償却率で計算）', '取得価額 × 償却率 ')}
        {formula('calc2', u.calc1 ? '計算２（耐用年数で計算）' : '計算（耐用年数で計算）', '取得価額 ÷ 耐用年数 ')}
        <div style={{ display: 'grid', gap: 8 }}>
          {u.residual && pair('残存価額', '％', 'residualCost', 'residualSub')}
          {u.memo && pair('備忘価額（単価）', '円', 'memoCost', 'memoSub')}
          {u.guarantee && pair('残価保証額', '％', 'guaranteeCost', 'guaranteeSub')}
        </div>
        <div style={FOOT}><button type="button" onClick={onClose} style={BTN()}>キャンセル</button><button type="button" className="submit-btn" data-detail-save onClick={() => { onSave(v); onClose(); }} style={BTN(accent, true)}>設定</button></div>
      </div>
    </Modal>
  );
}

/** 備忘価額0円設定（確認メモ #555）。チェックを付けた科目は、固定資産の登録で選ぶと備忘価額を 0 円にする */
export function ZeroMemoModal({ value, onClose, onSave, accent }: { value: string[]; onClose: () => void; onSave: (v: string[]) => void; accent: string }) {
  const [sel, setSel] = useState<string[]>(value);
  return (
    <Modal open onClose={onClose} width={520} title="備忘価額0円設定">
      <div data-zero-memo style={{ padding: '12px 22px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#8290a0' }}>科目</span>
          <span style={{ fontSize: 12, color: '#8290a0' }}>{sel.length} / {FA_ACCOUNTS.length} 件</span>
          <HelpTip size={14} text="チェックを付けた科目を固定資産の登録で選ぶと、備忘価額を 0 円にします" />
        </div>
        <div role="listbox" aria-multiselectable aria-label="科目" style={{ border: '1px solid #e2e8ee', borderRadius: 10, maxHeight: 320, overflow: 'auto', padding: '4px 0' }}>
          {FA_ACCOUNTS.map((a) => { const on = sel.includes(a); return <label key={a} role="option" aria-selected={on} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14, padding: '6px 12px', cursor: 'pointer', background: on ? '#eef4fb' : undefined }}><input type="checkbox" data-zero-memo-acc={a} checked={on} onChange={() => setSel((s) => (on ? s.filter((x) => x !== a) : FA_ACCOUNTS.filter((x) => x === a || s.includes(x))))} style={{ accentColor: accent }} />{a}</label>; })}
        </div>
        <div style={FOOT}><button type="button" onClick={onClose} style={BTN()}>キャンセル</button><button type="button" className="submit-btn" data-zero-memo-save onClick={() => { onSave(sel); onClose(); }} style={BTN(accent, true)}>保存</button></div>
      </div>
    </Modal>
  );
}

/** 並び順項目マスタ（台帳・帳票の並び順に使う項目の管理） */
export function SortMasterModal({ items, onClose, onSave, accent, toast }: { items: SortItem[]; onClose: () => void; onSave: (items: SortItem[]) => void; accent: string; toast: (m: string) => void }) {
  const byCode = (l: SortItem[]) => [...l].sort((x, y) => Number(x.code) - Number(y.code));
  const [list, setList] = useState<SortItem[]>(byCode(items));
  const [sel, setSel] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const pickRow = (it: SortItem) => { setSel(it.code); setCode(it.code); setName(it.name); };
  const codeOk = () => { const n = Number(code); return /^\d{3}$/.test(code) && n >= 100 && n <= 499; };
  /* 登録したら入力欄を空にして並順の欄へ戻り、続けて登録できるようにする（確認メモ #541） */
  const register = () => {
    if (!codeOk()) { codeRef.current?.focus(); return toast('並順は 100〜499 の範囲のコードを入力してください'); }
    if (!name.trim()) { nameRef.current?.focus(); return toast('項目名称を入力してください'); }
    const exists = list.some((it) => it.code === code);
    setList((l) => byCode([...l.filter((it) => it.code !== code), { code, name: name.trim() }]));
    setSel(null); setCode(''); setName('');
    toast(exists ? `${code} の項目名称を変更しました` : `${code} ${name.trim()} を登録しました`);
    codeRef.current?.focus();
  };
  /** Enter で 並順 から 項目名称 へ、項目名称 からは登録（変換を確定する Enter は無視する） */
  const enter = (e: KeyboardEvent<HTMLInputElement>, next: () => void) => { if (e.key !== 'Enter' || noIme(e)) return; e.preventDefault(); next(); };
  const toName = () => {
    if (!codeOk()) return toast('並順は 100〜499 の範囲のコードを入力してください');
    // 登録済みの並順を入れたときは、その項目名称を出して変更できるようにする
    const hit = list.find((it) => it.code === code);
    if (hit) { setSel(hit.code); setName(hit.name); }
    nameRef.current?.focus(); nameRef.current?.select();
  };
  const remove = () => {
    if (!sel) return toast('削除する項目を一覧で選んでください');
    setList((l) => l.filter((it) => it.code !== sel));
    toast(`${sel} を削除しました`);
    setSel(null); setCode(''); setName('');
  };
  const importStd = async () => {
    if (list.length && !(await askConfirm({ title: '標準設定に置き換え', message: '一覧を標準設定の並び順項目に置き換えます。よろしいですか？', okLabel: '置き換える', danger: true }))) return;
    setList(byCode(DEFAULT_SORT_ITEMS)); setSel(null); setCode(''); setName('');
    toast(`標準設定の並び順項目（${DEFAULT_SORT_ITEMS.length} 件）を読み込みました`);
  };
  const importCsv = async (file: File) => {
    // 現行システムの CSV は「"コード","名称"」の 2 列（見出しなし・Shift-JIS）。UTF-8 の CSV も読める
    const buf = await file.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('�')) { try { text = new TextDecoder('shift_jis').decode(buf); } catch { /* そのまま */ } }
    const rows = text.split(/\r?\n/).map((l) => l.split(',').map((c) => c.trim().replace(/^"|"$/g, ''))).filter((c) => /^\d{3}$/.test(c[0] ?? '') && Number(c[0]) >= 100 && Number(c[0]) <= 499 && c[1]);
    if (!rows.length) return toast('読み込める並び順項目がありませんでした（「コード,名称」の CSV を選んでください）');
    const m = new Map<string, string>(); rows.forEach(([c, n]) => m.set(c, n));
    setList(byCode([...m].map(([c, n]) => ({ code: c, name: n })))); setSel(null); setCode(''); setName('');
    toast(`CSV ファイルから ${m.size} 件の並び順項目を読み込みました`);
  };
  const exportCsv = () => {
    const body = list.map((it) => `"${it.code}","${it.name}"`).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob(['﻿' + body], { type: 'text/csv' }));
    const el = document.createElement('a'); el.href = url; el.download = '並び順マスタ.csv'; el.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('並び順項目を CSV ファイルに出力しました');
  };
  const big: CSSProperties = { ...BTN(), whiteSpace: 'pre', lineHeight: 1.35, padding: '6px 10px', fontSize: 13, textAlign: 'center' };
  return (
    <Modal open onClose={onClose} width={820} title="並び順項目マスタ">
      <div data-sort-master style={{ padding: '12px 22px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 300px', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
            <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, overflow: 'hidden' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr', background: '#f6f8fa', borderBottom: '1px solid #e2e8ee', fontSize: 12, fontWeight: 700, color: '#6b7783' }}><span style={{ padding: '6px 10px' }}>並順</span><span style={{ padding: '6px 10px' }}>項目名称</span></div>
              <div style={{ maxHeight: 300, overflow: 'auto' }}>
                {list.map((it) => { const on = it.code === sel; return <button key={it.code} type="button" data-sort-row={it.code} onClick={() => pickRow(it)} style={{ display: 'grid', gridTemplateColumns: '70px 1fr', width: '100%', border: 'none', borderBottom: '1px solid #f1f4f6', background: on ? accent : '#fff', color: on ? '#fff' : '#22303c', textAlign: 'left', fontSize: 14, fontFamily: 'inherit', cursor: 'pointer', padding: 0 }}><span style={{ padding: '5px 10px', fontVariantNumeric: 'tabular-nums' }}>{it.code}</span><span style={{ padding: '5px 10px', fontWeight: 600 }}>{it.name}</span></button>; })}
                {list.length === 0 && <div style={{ padding: 24, textAlign: 'center', color: '#9aa5b1', fontSize: 14 }}>項目がありません。</div>}
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '90px minmax(0,1fr) auto auto', gap: 6, alignItems: 'end' }}>
              <label><span style={LBL}>並順</span><input ref={codeRef} className="field-input" data-sort-code value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 3))} onKeyDown={(e) => enter(e, toName)} inputMode="numeric" placeholder="100〜499" autoFocus style={{ ...IN, fontVariantNumeric: 'tabular-nums' }} /></label>
              <label><span style={LBL}>項目名称</span><input ref={nameRef} className="field-input" data-sort-name value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => enter(e, register)} style={IN} /></label>
              <button type="button" className="submit-btn" data-sort-register onClick={register} style={BTN(accent, true)}>登録</button>
              <button type="button" className="btn-outline" onClick={remove} disabled={!sel} style={{ ...BTN('#c0392b'), opacity: sel ? 1 : 0.5 }}>削除</button>
            </div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div data-sort-rule style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: '12px 14px', background: '#fbfcfd', fontSize: 14, lineHeight: 1.7, color: '#22303c' }}>
              <div>登録可能なコードは</div>
              <div style={{ fontWeight: 700 }}>１００～４９９</div>
              <div>で、１００のくらいの数字</div>
              <div>の意味は以下のとおりです。</div>
              <div style={{ marginTop: 8, display: 'grid', gap: 2 }}>
                {[['１＊＊', '基本財産'], ['２＊＊', '有形固定資産'], ['３＊＊', '無形固定資産'], ['４＊＊', '備品']].map(([c, n]) => <div key={c}><span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{c}</span>　{n}</div>)}
              </div>
            </div>
            <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: '10px 12px', display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6b7783' }}>標準設定・インポート／エクスポート</div>
              <button type="button" className="btn-outline" data-sort-import-std onClick={importStd} style={big}>標準設定を使う</button>
              <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()} style={big}>{'インポート\n（CSVファイルから設定）'}</button>
              <button type="button" className="btn-outline" onClick={exportCsv} style={big}>{'エクスポート\n（CSVファイルを出力）'}</button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { const fl = e.target.files?.[0]; if (fl) void importCsv(fl); e.target.value = ''; }} />
            </div>
          </div>
        </div>
        <Notice>固定資産・備品の「並び順項目」の選択肢になります。帳票はこのコードの順に並べて印刷します。</Notice>
        <div style={FOOT}><button type="button" onClick={onClose} style={BTN()}>キャンセル</button><button type="button" className="submit-btn" onClick={() => { onSave(list); onClose(); }} style={BTN(accent, true)}>保存して閉じる</button></div>
      </div>
    </Modal>
  );
}

/* ================= 定額計算方法の日付別設定（取得年月日指定。確認メモ #577） ================= */
function DateSplitModal({ accent, value, onClose, onSave }: { accent: string; value: DateSplit; onClose: () => void; onSave: (v: DateSplit) => void }) {
  const [v, setV] = useState<DateSplit>(value);
  const [err, setErr] = useState('');
  const box: CSSProperties = { border: '1px solid #e2e8ee', borderRadius: 10, padding: '10px 12px' };
  const num = (k: 'y' | 'm' | 'd', label: string, w: number) => <><input className="field-input" data-split-date={k} aria-label={label} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value.replace(/[^0-9]/g, '').slice(0, 2) })} onFocus={(e) => e.target.select()} inputMode="numeric" style={{ ...IN_NUM, width: w }} /><span>{label}</span></>;
  const group = (side: 'before' | 'after', title: string) => (
    <div data-split-side={side} style={box}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{title}</div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {([['dep', '減価償却費'], ['sub', '国庫補助金等取崩']] as const).map(([k, l]) => (
          <div key={k}><div style={{ fontSize: 13, fontWeight: 700, color: '#5b6773', marginBottom: 4 }}>{l}</div>
            {TEIGAKU_CALC.map((o) => <label key={o} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14, padding: '2px 0' }}><input type="radio" name={`split-${side}-${k}`} checked={v[side][k] === o} onChange={() => setV({ ...v, [side]: { ...v[side], [k]: o } })} />{o}</label>)}
          </div>
        ))}
      </div>
    </div>
  );
  const save = () => {
    const y = Number(v.y), m = Number(v.m), d = Number(v.d);
    if (!v.gengo || !y || m < 1 || m > 12 || d < 1 || d > new Date(2000, m, 0).getDate()) return setErr('計算方法を変更する取得年月日を正しく入力してください');
    onSave(v); onClose();
  };
  return (
    <Modal open onClose={onClose} width={720} title="定額計算方法の日付別設定">
      <div data-date-split style={{ padding: '12px 22px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 14 }}>取得年月日の境界を入力し、定額法の計算方法を選択してください。</div>
        <div style={{ ...box, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, marginRight: 6 }}>計算方法を変更する取得年月日</span>
          <select data-split-gengo value={v.gengo} onChange={(e) => setV({ ...v, gengo: e.target.value })} style={{ ...IN, width: 90 }}>{['', '令和', '平成', '昭和', '大正', '明治'].map((o) => <option key={o} value={o}>{o || '\u3000'}</option>)}</select>
          {num('y', '年', 56)}{num('m', '月', 48)}{num('d', '日', 48)}
        </div>
        {group('before', '上記日付までに取得した固定資産の定額法')}
        {group('after', '上記日付より後に取得した固定資産の定額法')}
        {err && <div role="alert" style={{ color: '#c0392b', fontSize: 13, fontWeight: 700 }}>{err}</div>}
        <div style={FOOT}><button type="button" onClick={onClose} style={BTN()}>キャンセル</button><button type="button" className="submit-btn" data-split-save onClick={save} style={BTN(accent, true)}>登録</button></div>
      </div>
    </Modal>
  );
}
/** 日付別設定の要約（環境設定の画面に出す） */
const splitDate = (v: DateSplit) => `${v.gengo}${v.y}年${v.m}月${v.d}日`;
const shortCalc = (s: string) => s.replace(/を乗ずる方法|で除算する方法/, '');

/* ================= 環境設定の画面 ================= */
function EnvSettings({ accent, onClose, toast }: { accent: string; onClose: () => void; toast: (m: string) => void }) {
  const { general, dispCalc, sortItems, zeroMemo, details } = useDepEnv();
  const [s, setS] = useState({ ...general, dateSplit: general.dateSplit ?? DEFAULT_DATE_SPLIT, disposal: dispCalc as string });
  const [zeroOpen, setZeroOpen] = useState(false);
  const [detailFor, setDetailFor] = useState<string | null>(null);
  const [sortOpen, setSortOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const shadeRef = useRef<HTMLInputElement>(null);
  const lineRef = useRef<HTMLInputElement>(null);
  const btn = (color = '#5b6773', solid = false): CSSProperties => ({ padding: '7px 12px', borderRadius: 7, border: '1px solid ' + (solid ? color : '#cfd8e0'), background: solid ? color : '#eef0fa', color: solid ? '#fff' : '#22303c', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' });
  const box: CSSProperties = { border: '1px solid #e2e8ee', borderRadius: 10, padding: 12 };
  const radio = (name: string, opts: string[], val: string, set: (v: string) => void, disabled = false) => opts.map((o) => <label key={o} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14, padding: '2px 0', color: disabled ? '#9aa5b1' : undefined }}><input type="radio" name={name} checked={val === o} disabled={disabled} onChange={() => set(o)} />{o}</label>);
  return (
    <div style={{ padding: '14px 22px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={box}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>主とする計算</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, marginBottom: 8 }}>①償却方法 <select value={s.method} onChange={(e) => setS({ ...s, method: e.target.value })} style={{ padding: '6px 10px', border: '1px solid #cfd8e0', borderRadius: 7, fontFamily: 'inherit', fontSize: 14, width: 260 }}>{['定額法', '旧定額法', 'リース定額法'].map((o) => <option key={o}>{o}</option>)}</select></div>
        <div style={{ fontSize: 14, marginBottom: 6 }}>②端数処理その他設定</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 14 }}>
          {ENV_METHODS.map((m) => <div key={m} data-env-method={m} style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ flex: 1 }}>{m}<span style={{ display: 'block', fontSize: 12, color: '#7a8794' }}>{detailSummary(m, details[m])}</span></span><button type="button" className="btn-outline" onClick={() => setDetailFor(m)} style={btn()}>詳細設定</button></div>)}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
        <div style={box}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>定額法の計算方法</div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14, marginBottom: 8 }}><input type="checkbox" checked={s.byDate} onChange={() => setS({ ...s, byDate: !s.byDate })} />取得年月日で指定する <button type="button" className="btn-outline" disabled={!s.byDate} data-date-split-open onClick={() => setSplitOpen(true)} style={{ ...btn(), opacity: s.byDate ? 1 : 0.4 }}>取得年月日指定</button></label>
          {/* 取得年月日で指定するときは、下の計算方法は使わない（選んだ値は残す）。日付別設定の内容を要約して出す（確認メモ #577） */}
          {s.byDate && <div data-date-split-summary style={{ fontSize: 12, color: '#48565f', background: '#f5f8fb', borderRadius: 7, padding: '5px 9px', marginBottom: 8, lineHeight: 1.6 }}>
            <div>{splitDate(s.dateSplit)}まで：減価償却費 {shortCalc(s.dateSplit.before.dep)}・国庫補助金等取崩 {shortCalc(s.dateSplit.before.sub)}</div>
            <div>{splitDate(s.dateSplit)}より後：減価償却費 {shortCalc(s.dateSplit.after.dep)}・国庫補助金等取崩 {shortCalc(s.dateSplit.after.sub)}</div>
          </div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div><div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>減価償却費</div>{radio('dep', TEIGAKU_CALC, s.dep, (v) => setS({ ...s, dep: v }), s.byDate)}</div>
            <div><div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>国庫補助金等取崩</div>{radio('sub', TEIGAKU_CALC, s.sub, (v) => setS({ ...s, sub: v }), s.byDate)}</div>
          </div>
        </div>
        <div style={box}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>諸設定</div>
          <button type="button" className="btn-outline" onClick={() => setSortOpen(true)} style={btn()}>並び順項目マスタ</button>
          <div style={{ fontSize: 12, color: '#7a8794', marginTop: 6, lineHeight: 1.6 }}>{sortItems.length} 項目：{sortItems.map(sortLabel).join('、')}</div>
          {/* 備忘価額0円設定：チェックした科目は固定資産の登録で備忘価額を 0 円にする（確認メモ #555） */}
          <button type="button" className="btn-outline" data-zero-memo-open onClick={() => setZeroOpen(true)} style={{ ...btn(), marginTop: 10 }}>備忘価額0円設定</button>
          <div style={{ fontSize: 12, color: '#7a8794', marginTop: 6, lineHeight: 1.6 }}>{zeroMemo.length ? zeroMemo.join('、') : '設定なし'}</div>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div style={box}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>除却物件および移管物件の当期減価償却額</div>
          {radio('disp', ['計算しない（期首価額を除却損／移管損とする）', '除却月／移管月まで（月按分する）'], s.disposal, (v) => setS({ ...s, disposal: v }))}
          <label style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 14, marginTop: 8, borderTop: '1px solid #eef2f5', paddingTop: 8 }}><input type="checkbox" checked={s.zero} onChange={() => setS({ ...s, zero: !s.zero })} />除却及び、移管（元）固定資産の当期減価償却累計額を「０」円にする</label>
        </div>
        <div style={box}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>印刷関係</div>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 14 }}><input type="checkbox" checked={s.gengo} onChange={() => setS({ ...s, gengo: !s.gengo })} />和暦の１年を元年と表記する</label>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8, flexWrap: 'wrap' }}>
            <input ref={shadeRef} type="color" value={s.shade} onChange={(e) => setS({ ...s, shade: e.target.value })} style={{ width: 0, height: 0, opacity: 0, position: 'absolute' }} />
            <input ref={lineRef} type="color" value={s.line} onChange={(e) => setS({ ...s, line: e.target.value })} style={{ width: 0, height: 0, opacity: 0, position: 'absolute' }} />
            <span onClick={() => shadeRef.current?.click()} title={s.shade} style={{ width: 36, height: 20, background: s.shade, border: '1px solid #cfd8e0', cursor: 'pointer' }} /><button type="button" className="btn-outline" onClick={() => shadeRef.current?.click()} style={btn()}>帳票の網掛色</button>
            <span onClick={() => lineRef.current?.click()} title={s.line} style={{ width: 36, height: 20, background: s.line, border: '1px solid #cfd8e0', cursor: 'pointer' }} /><button type="button" className="btn-outline" onClick={() => lineRef.current?.click()} style={btn()}>帳票の罫線色</button>
            <button type="button" className="btn-outline" onClick={() => setS({ ...s, shade: '#eef9fb', line: '#ff7a00' })} style={{ ...btn(), padding: '4px 8px', fontSize: 12 }}>標準に戻す</button>
          </div>
          <div style={{ marginTop: 8, border: `1px solid ${s.line}`, borderRadius: 6, overflow: 'hidden', fontSize: 12 }}>
            <div style={{ background: s.shade, padding: '3px 8px', borderBottom: `1px solid ${s.line}`, fontWeight: 700 }}>見出し行（網掛け）のプレビュー</div>
            <div style={{ padding: '3px 8px', borderBottom: `1px solid ${s.line}` }}>明細行</div>
            <div style={{ padding: '3px 8px' }}>明細行</div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="submit-btn" data-dep-env-save onClick={() => { const { disposal, ...g } = s; setDepEnv({ general: g, dispCalc: disposal as DispCalc, logs: [...depEnv.logs, { time: stamp(), action: `登録（償却方法：${s.method}／${s.disposal}）` }] }); onClose(); toast('動作環境設定を登録しました'); }} style={{ ...btn(accent, true), padding: '9px 26px', fontSize: 14 }}>登録</button>
        <button type="button" onClick={onClose} style={{ ...btn(), padding: '9px 20px', fontSize: 14 }}>キャンセル</button>
      </div>
      {detailFor && <MethodDetailModal accent={accent} method={detailFor} value={details[detailFor]} onClose={() => setDetailFor(null)} onSave={(v) => { setDepEnv({ details: { ...depEnv.details, [detailFor]: v } }); toast(`${detailFor} の詳細設定を保存しました`); }} />}
      {splitOpen && <DateSplitModal accent={accent} value={s.dateSplit} onClose={() => setSplitOpen(false)} onSave={(v) => setS({ ...s, dateSplit: v })} />}
      {sortOpen && <SortMasterModal accent={accent} items={sortItems} toast={toast} onClose={() => setSortOpen(false)} onSave={(items) => { setDepEnv({ sortItems: items }); toast('並び順項目マスタを登録しました'); }} />}
      {zeroOpen && <ZeroMemoModal accent={accent} value={zeroMemo} onClose={() => setZeroOpen(false)} onSave={(v) => { setDepEnv({ zeroMemo: v }); toast('備忘価額0円設定を保存しました'); }} />}
    </div>
  );
}

/** 環境設定のモーダル。減価償却の画面の歯車（題名「環境設定」）と、ヘッダーの各種設定の両方で使う（確認メモ #551） */
export function DepEnvModal({ open, onClose, accent, title = '減価償却の環境設定' }: { open: boolean; onClose: () => void; accent: string; title?: string }) {
  const toast = useToast();
  return (
    <>
      <Modal open={open} onClose={onClose} width={860} title={title}>
        <div data-dep-env><EnvSettings accent={accent} onClose={onClose} toast={toast.show} /></div>
      </Modal>
      <ToastView msg={toast.msg} />
    </>
  );
}
