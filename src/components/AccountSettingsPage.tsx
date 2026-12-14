// 科目マスター（勘定科目・資金科目の設定。確認メモ #574）：
//   一覧（AccountMasterTable）は項目・科目の全列を横スクロールで見られる表。鉛筆・ダブルクリック・行間の ⊕・新規登録で、
//   下の編集メニュー（AccountEditPanel）を開いて入力し、保存で一覧に反映する。科目の説明・施設ごとの表示名・関連する設定は「その他の設定」に置く。
//   タブは 資金科目／勘定科目／費目／使用科目設定／補助簿。摘要辞書の自動補完候補もここ（SummaryAutoCompleteTab）。

import { ListScroll } from './ListScroll';
import { Fragment, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ExplainModal } from './ExplainModal';
import { ExportDialog, type ExportSpec } from './ExportDialog';
import { PrintOutButton } from './PrintOutDialog';
import { ImportExportButton } from './ImportExportDialog';
import { Modal } from './Modal';
import { TD, TH } from './ReportShell';
import { ToastView, useToast } from './Toast';
import { Field, ManualButton, Notice, SelectionBar, SettingsShell, Tabs, Toggle, btn, card, cardHead, input, lbl, HelpTip, SubAction } from './ui';
import { AccountMasterTable, KindBadge as Badge, type Item } from './AccountMasterTable';
import { AccountEditPanel } from './AccountEditPanel';
import { GROUPS, HIMOKU_BS, HIMOKU_FUND, INTERNAL_OPTS, MEISAI_OPTS, SITES, EMPTY_BULK, COLOR_PRESETS, STD, autoCodes, autoOf, codeOf, draftOfGroup, draftOfRow, fundList, fundOf, gLabel, groupDef, initRows, insertDraft, isUnder, lastCode, makeRow, moveBlock, newDraft, nextPrefix, parentOptions, parentVal, reparent, rowMatches, siblingsOf, sortRows, stdMeta, type AcctRow, type After, type Cls, type Codes, type Draft, type GroupDef, type Kind } from '../lib/accountMaster';
import { SERVICES, SUMMARIES, displayName } from '../data';
import { setSession, useSession } from '../store/session';

/* ---- 小さな表示部品 ---- */
const Chip = ({ on, onClick, accent, children }: { on: boolean; onClick: () => void; accent: string; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={onClick} style={{ padding: '4px 11px', borderRadius: 999, border: '1px solid ' + (on ? accent : '#cfd8e0'), background: on ? accent : '#fff', color: on ? '#fff' : '#48565f', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap' }}>{children}</button>
);
const AutoTag = ({ manual }: { manual?: boolean }) => <span style={{ fontSize: 12, fontWeight: 800, padding: '1px 6px', borderRadius: 5, background: manual ? '#fff1b8' : '#e8f0fb', color: manual ? '#8a6d00' : '#2c5f9e', marginLeft: 6 }}>{manual ? '手動' : '自動設定'}</span>;
const Swatch = ({ c }: { c: { fg: string; bg: string } }) => <span title="科目色" style={{ display: 'inline-block', width: 22, height: 15, borderRadius: 4, border: '1px solid #cfd8e0', background: c.bg, color: c.fg, fontSize: 12, fontWeight: 800, lineHeight: '15px', textAlign: 'center' }}>A</span>;
const Section = ({ title, note, right, children }: { title: string; note?: string; right?: ReactNode; children: ReactNode }) => (
  <section style={{ ...card, marginTop: 12 }}>
    <div style={cardHead}>{title}{note && <span style={{ fontSize: 12, fontWeight: 500, color: '#8290a0' }}>{note}</span>}{right && <span style={{ marginLeft: 'auto' }}>{right}</span>}</div>
    <div style={{ padding: 12 }}>{children}</div>
  </section>
);
const RelRow = ({ label, note, state, on, onOpen, disabled }: { label: string; note: string; state: ReactNode; on: boolean; onOpen: () => void; disabled?: boolean }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px', borderBottom: '1px solid #f1f4f6' }}>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{label}</div>
      <div style={{ fontSize: 12, color: '#8290a0', lineHeight: 1.5 }}>{note}</div>
    </div>
    <span style={{ fontSize: 14, fontWeight: 700, color: on ? '#1f7a52' : '#9aa5b1', textAlign: 'right', maxWidth: 150 }}>{state}</span>
    <span data-tip={disabled ? '左のスイッチをオンにすると設定できます' : undefined} style={{ display: 'inline-flex' }}><button type="button" onClick={onOpen} disabled={disabled} style={{ ...btn('#5b6773', false, true), opacity: disabled ? 0.45 : 1, cursor: disabled ? 'default' : 'pointer' }}>設定</button></span>
  </div>
);

type RelKind = 'color' | 'depr' | 'oneYear' | 'meisai';
const REL_TITLE: Record<RelKind, string> = { color: '科目色設定', depr: '減価償却連動（固定資産科目）', oneYear: '1年基準科目', meisai: '決算附属明細書へ集計する科目' };
const CLS_CHIPS: Cls[] = ['現預金', '資産', '負債', '収益', '費用'];

export function AccountSettingsPage({ variant, accent }: { variant: 'form' | 'sheet'; accent: string }) {
  const toast = useToast();
  const [tab, setTab] = useState('勘定科目');
  /** 選択中の項目（中項目） */
  const [selGroup, setSelGroup] = useState<string | null>(null);
  /** 項目の定義（GROUPS）を書き換えたときに再描画するためのカウンタ */
  const [, setGv] = useState(0);
  /** 下の編集メニューの内容。開いたときの内容（draftBase）と比べて、変更があるかを見る。たたんでもタブを替えても残る（確認メモ #574） */
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftBase = useRef('');
  const [folded, setFolded] = useState(false);
  /** その他の設定（科目の説明・施設ごとの表示名・関連する設定） */
  const [moreOpen, setMoreOpen] = useState(false);
  const [rows, setRows] = useState<AcctRow[]>(initRows);
  const [selKey, setSelKey] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [clsF, setClsF] = useState<Cls | null>(null);
  const [useF, setUseF] = useState<'使用' | '非使用' | null>(null);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [exp, setExp] = useState<ExportSpec | null>(null);
  const [recalc, setRecalc] = useState<null | number>(null);
  const [use, setUse] = useState<Record<string, boolean>>(() => Object.fromEntries(initRows().flatMap((m) => SERVICES.map((s) => [m.name + '|' + s, !(s.startsWith('005') && m.cls !== '現預金') && m.name !== '立替金' && m.name !== 'その他手当']))));
  const [link, setLink] = useState<'しない' | '区分内' | '横一列'>('しない');
  const [himokuNames, setHimokuNames] = useState<Record<number, string>>({});
  const [cautionOpen, setCautionOpen] = useState(false);
  const [rel, setRel] = useState<RelKind | null>(null);
  /** 科目を追加：標準科目のチェック・コードの手動変更 */
  const [addOpen, setAddOpen] = useState(false);
  const [addChecked, setAddChecked] = useState<string[]>([]);
  const [addManual, setAddManual] = useState(false);
  const [addOver, setAddOver] = useState<Record<string, Partial<Codes>>>({});
  const [blankGroup, setBlankGroup] = useState('事務費');
  /** 使用科目設定の表示：科目（全科目／内部取引科目）と区分（全区分／起動区分のみ）は別のグループ（確認メモ #52） */
  const [acctView, setAcctView] = useState<'全科目' | '内部取引科目'>('全科目');
  const [divView, setDivView] = useState<'全区分' | '起動区分のみ'>('全区分');
  const [resetOpen, setResetOpen] = useState(false);
  /** 使用科目設定（資金科目）：資金科目 × 区分 の使用可否。未設定は使用（確認メモ #288） */
  const [fundUse, setFundUse] = useState<Record<string, boolean>>({});
  /** 複数科目を選んで関連する設定をまとめて変更する（確認メモ #30） */
  const [bulk, setBulk] = useState<number[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkVal, setBulkVal] = useState(EMPTY_BULK);
  /** 補助簿（明細表）を作る科目（旧【補助簿（明細表）設定】） */
  // 既定で対象にする科目はない（確認メモ #52）
  // 補助簿は2種類（確認メモ #90）：subLedger＝黄色「指定した勘定科目の伝票を、印刷時に明細として指定する」（科目名、項目は '#'+項目名）／subBlue＝水色「項目以下の勘定科目を明細とする」（項目名）
  const session = useSession();
  // 印刷センターの「○○［科目名］明細表」でも使うため、セッションに保存する（確認メモ #361）
  const subLedger = session.subLedger ?? {};
  const subBlue = session.subBlue ?? {};
  const setSubLedger = (f: (x: Record<string, boolean>) => Record<string, boolean>) => setSession((s) => ({ subLedger: f(s.subLedger ?? {}) }));
  const setSubBlue = (f: (x: Record<string, boolean>) => Record<string, boolean>) => setSession((s) => ({ subBlue: f(s.subBlue ?? {}) }));
  const useCols = divView === '起動区分のみ' ? (SERVICES.includes(session.division) ? [session.division] : [SERVICES[1]]) : SERVICES;
  const useRows = acctView === '内部取引科目' ? rows.filter((m) => !m.internal.startsWith('0')) : rows;
  /** 初期状態に戻す：区分の事業区分（事業種別）に従って使用科目を初期化する（旧【使用科目設定更新】は更新ではなく初期化の動き。確認メモ #52） */
  const resetUse = () => {
    const next = { ...use };
    Object.keys(next).forEach((k) => { if (k.startsWith('#') && useCols.some((sv) => k.endsWith('|' + sv))) delete next[k]; });
    let n = 0;
    initRows().forEach((m) => useCols.forEach((sv) => {
      const def = !(sv.startsWith('005') && m.cls !== '現預金') && m.name !== '立替金' && m.name !== 'その他手当';
      if (next[m.name + '|' + sv] !== def) { next[m.name + '|' + sv] = def; n++; }
    }));
    setUse(next); setResetOpen(false);
    toast.show(n ? `${useCols.length} 区分の使用科目を初期状態に戻しました（${n} 件を変更）` : '使用科目はすでに初期状態です');
  };
  const applyBulk = () => {
    const preset = COLOR_PRESETS.find((x) => x.label === bulkVal.color);
    setRows((rs) => rs.map((r) => {
      if (!bulk.includes(r.key)) return r;
      const n = { ...r };
      if (bulkVal.color === 'none') n.color = null; else if (preset) n.color = { fg: preset.fg, bg: preset.bg };
      if (bulkVal.depr) n.depr = bulkVal.depr === '1';
      if (bulkVal.oneYear) n.oneYear = bulkVal.oneYear === '1';
      if (bulkVal.meisai) n.meisai = bulkVal.meisai === '-' ? '' : bulkVal.meisai;
      if (bulkVal.internal) { n.internal = bulkVal.internal; if (bulkVal.internal.startsWith('0')) n.partner = ''; }
      return n;
    }));
    setBulkOpen(false); toast.show(`${bulk.length} 科目の関連する設定を更新しました`); setBulk([]); setBulkVal(EMPTY_BULK);
  };

  const fundTab = tab === '資金科目';
  const sel = rows.find((r) => r.key === selKey) ?? null;
  const usedCount = (r: AcctRow) => SERVICES.filter((s) => use[r.name + '|' + s]).length;
  const pick = (key: number | null) => { setSelKey(key); if (key != null) setSelGroup(null); };
  const pickGroup = (name: string | null) => { setSelGroup(name); if (name) setSelKey(null); };
  const deleteGroup = (g: GroupDef) => {
    if (rows.some((r) => r.group === g.name)) { toast.show('配下に科目がある項目は削除できません'); return false; }
    if (GROUPS.some((x) => x.parent === g.name)) { toast.show('配下に項目がある項目は削除できません'); return false; }
    if (!confirm(`項目「${gLabel(g)}」を削除しますか？`)) return false;
    GROUPS.splice(GROUPS.indexOf(g), 1); pickGroup(null); setGv((v) => v + 1); toast.show(`項目「${gLabel(g)}」を削除しました`);
    return true;
  };
  /** 使用科目設定：項目のチェック（未設定のときは、配下に使用する科目があれば使用とみなす）。確認メモ #89 */
  const groupUsed = (g: string, svc: string) => use['#' + g + '|' + svc] ?? rows.some((m) => m.group === g && use[m.name + '|' + svc]);
  const toggleGroupUse = (g: string, svc: string) => {
    const v = !groupUsed(g, svc);
    const svcs = link === '横一列' ? SERVICES : [svc];
    setUse((u) => { const n = { ...u }; svcs.forEach((sv) => { n['#' + g + '|' + sv] = v; rows.forEach((m) => { if (m.group === g) n[m.name + '|' + sv] = v; }); }); return n; });
  };
  /* ---- 使用科目設定（資金科目）（確認メモ #288）。資金科目は同じ名前が複数の勘定科目に対応するので、項目ごとに名前でまとめる ---- */
  const useFundTab = tab === '使用科目設定（資金科目）';
  const fundsOf = (g: string) => Array.from(new Set(useRows.filter((m) => m.group === g && m.fund !== '—' && m.fund !== '（支払資金）').map((m) => m.fund)));
  const fundUsed = (f: string, svc: string) => fundUse[f + '|' + svc] ?? true;
  const fundGroupUsed = (g: string, svc: string) => fundUse['#' + g + '|' + svc] ?? fundsOf(g).some((f) => fundUsed(f, svc));
  const toggleFundUse = (f: string, svc: string) => {
    const v = !fundUsed(f, svc);
    setFundUse((u) => {
      const n = { ...u, [f + '|' + svc]: v };
      if (link === '区分内') GROUPS.forEach((g) => fundsOf(g.name).forEach((x) => { n[x + '|' + svc] = v; }));
      if (link === '横一列') SERVICES.forEach((sv) => { n[f + '|' + sv] = v; });
      return n;
    });
  };
  const toggleFundGroupUse = (g: string, svc: string) => {
    const v = !fundGroupUsed(g, svc);
    const svcs = link === '横一列' ? SERVICES : [svc];
    setFundUse((u) => { const n = { ...u }; svcs.forEach((sv) => { n['#' + g + '|' + sv] = v; fundsOf(g).forEach((f) => { n[f + '|' + sv] = v; }); }); return n; });
  };
  const upd = (p: Partial<AcctRow>) => sel && setRows((rs) => rs.map((r) => (r.key === sel.key ? { ...r, ...p } : r)));
  const visible = rows.filter((r) => (fundTab ? r.fund !== '—' && r.fund !== '（支払資金）' : !r.fundOnly) && rowMatches(r, q) && (!clsF || r.cls === clsF) && (!useF || (useF === '使用') === usedCount(r) > 0));
  const filtering = !!q.trim() || !!clsF || !!useF;
  // 階層表示：大項目 ＞ 中項目 ＞ 科目（rows は項目順に並んでいる）
  const items: Item[] = [];
  { let lastTop = '';
    GROUPS.forEach((g) => {
      const rs = visible.filter((r) => r.group === g.name);
      // 絞り込み中・資金科目タブでは、該当する科目のある項目だけを出す。それ以外は、科目のない項目（追加したばかりの項目）も出す
      if (!rs.length && (filtering || fundTab)) return;
      // 親の項目をたたんでいるときは、配下の項目も出さない
      if (!filtering && collapsed.some((c) => isUnder(g, c))) return;
      if (g.top !== lastTop) { items.push({ t: 'top', name: g.top, count: visible.filter((x) => groupDef(x.group).top === g.top).length }); lastTop = g.top; }
      items.push({ t: 'group', g, count: rs.length });
      if (filtering || !collapsed.includes(g.name)) rs.forEach((r) => items.push({ t: 'row', r }));
    });
  }

  /* ---- 下の編集メニュー（確認メモ #574） ---- */
  const dirty = !!draft && JSON.stringify(draft) !== draftBase.current;
  const openDraft = (d: Draft) => { draftBase.current = JSON.stringify(d); setDraft(d); setFolded(false); };
  /** 編集中の内容があるときは、捨ててよいかを確かめてから次の編集を始める */
  const leaveDraft = () => !draft || (!dirty && draft.mode === 'edit') || confirm('編集中の内容は、まだ保存していません。破棄してよろしいですか？');
  const startEdit = (it: Item) => {
    if (it.t === 'top') return;
    const same = draft?.mode === 'edit' && (it.t === 'row' ? draft.key === it.r.key && draft.fund === fundTab : draft.group === it.g.name);
    if (same) { setFolded(false); return; }
    if (!leaveDraft()) return;
    if (it.t === 'row') { pick(it.r.key); openDraft(draftOfRow(it.r, fundTab)); } else { pickGroup(it.g.name); openDraft(draftOfGroup(it.g, fundTab)); }
  };
  const startInsert = (after: After) => { if (leaveDraft()) openDraft(insertDraft(after, fundTab, rows)); };
  const startNew = () => { if (leaveDraft()) openDraft(newDraft(fundTab)); };
  const cancelDraft = () => {
    if (!draft) return;
    if (draft.mode === 'edit' ? dirty && !confirm('変更した内容を破棄して、編集を終了しますか？') : !confirm(draft.mode === 'insert' ? '追加した行を取り消しますか？入力した内容は破棄されます。' : '新規登録を取り消しますか？入力した内容は破棄されます。')) return;
    setDraft(null);
  };
  const patchDraft = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p, ...(p.print !== undefined && d.disp === d.print ? { disp: p.print } : {}) } : d));
  const changeKind = (k: Kind) => {
    if (!draft || draft.kind === k || draft.mode === 'edit') return;
    const names = { print: draft.print, disp: draft.disp, kana: draft.kana };
    setDraft(draft.mode === 'insert' && draft.after ? { ...insertDraft(draft.after, draft.fund, rows, k), ...names } : { ...newDraft(draft.fund), kind: k, ...names });
  };
  /** 所属する項目を変えると、コードをその項目に合わせて付け直す */
  const changeParent = (v: string) => {
    if (!draft) return;
    const auto = autoOf(draft.kind, v, draft.fund, rows.filter((r) => r.key !== draft.key));
    const codes = { code: auto.code, himoku: auto.himoku, kubun: auto.kubun };
    setDraft({ ...draft, parent: v, ...(draft.mode === 'new' ? auto : codes) });
  };
  const draftParents = !draft ? [] : draft.kind === '科目'
    ? GROUPS.filter((g) => !draft.fund || !!g.fundHimoku || g.name === draft.parent).map((g) => ({ value: g.name, label: `${g.top} ＞ ${gLabel(g)}` }))
    : (() => {
      const me = draft.group ? GROUPS.find((g) => g.name === draft.group) : undefined;
      const list = parentOptions().filter((o) => { const g = o.value.startsWith('#') ? GROUPS.find((x) => x.name === o.value.slice(1)) : undefined; return !g || !me || (g !== me && !isUnder(g, me.name)); }).filter((o) => !draft.fund || GROUPS.some((g) => g.top === (o.value.startsWith('#') ? groupDef(o.value.slice(1)).top : o.value) && !!g.fundHimoku));
      // 標準の項目の下にある項目の行間から追加したときも、所属する項目を出せるようにする
      return draft.parent && !list.some((o) => o.value === draft.parent) ? [{ value: draft.parent, label: draft.parent.replace('#', '') }, ...list] : list;
    })();
  const funds = fundList(rows);
  /** 資金科目を選び直したときの、資金収支計算書の費目・区分コード */
  const fundCodes = (name: string, cur?: AcctRow) => { const f = funds.find((x) => x.name === name); return f ? { fundHimoku: f.himoku, fundKubun: f.kubun } : { fundHimoku: cur?.fundHimoku ?? '', fundKubun: cur?.fundKubun ?? '' }; };
  const attrsFrom = (d: Draft) => ({ a: codeOf(d.a) as AcctRow['a'], b: d.b, c: codeOf(d.c) as AcctRow['c'], d: codeOf(d.d) as AcctRow['d'], e: d.e, f: codeOf(d.f), internal: d.internal, partner: d.partner, kani: d.kani });
  const clsOf = (g: GroupDef): Pick<AcctRow, 'group' | 'cls' | 'kind'> => ({ group: g.name, cls: g.cls, kind: g.cls === '費用' || g.cls === '収益' ? 'PL' : 'BS' });

  const saveGroup = (d: Draft) => {
    const name = d.print.trim(); const disp = d.disp.trim() || name;
    if (d.mode === 'edit') {
      const g = GROUPS.find((x) => x.name === d.group); if (!g) return;
      const moved = parentVal(g) !== d.parent;
      if (moved) reparent(g, d.parent);
      const i = GROUPS.findIndex((x) => x.name === d.group);
      GROUPS[i] = { ...GROUPS[i], printName: name, dispName: disp, kana: d.kana.trim(), kubun: d.kubun, ...(d.fund ? { fundHimoku: d.himoku } : { himoku: d.himoku }) };
      if (moved) setRows((rs) => sortRows(rs.map((r) => ({ ...r, ...clsOf(groupDef(r.group)) }))));
      pickGroup(g.name); toast.show(`項目「${disp}」を保存しました`);
    } else {
      if (GROUPS.some((g) => g.name === name)) { toast.show('同じ名称の項目がすでにあります'); return; }
      const pg = d.parent.startsWith('#') ? GROUPS.find((x) => x.name === d.parent.slice(1)) : undefined;
      const ref = pg ?? GROUPS.find((x) => x.top === d.parent)!;
      const g: GroupDef = { name, top: ref.top, cls: ref.cls, fixed: ref.fixed, himoku: d.fund ? ref.himoku : d.himoku, fundHimoku: d.fund ? d.himoku : ref.fundHimoku, prefix: nextPrefix(ref), printName: name, dispName: disp, kana: d.kana.trim(), kubun: d.kubun || undefined, custom: true, parent: pg?.name };
      GROUPS.push(g);
      // 行間から追加したときは、その行の項目の次に置く。それ以外は、所属する項目の最後に置く
      const at = d.after?.kind === 'group' ? GROUPS.find((x) => d.after?.kind === 'group' && x.name === d.after.name) : d.after?.kind === 'row' ? groupDef(rows.find((r) => d.after?.kind === 'row' && r.key === d.after.key)?.group ?? '') : undefined;
      const sib = siblingsOf(g).filter((x) => x !== g);
      const first = d.after?.kind === 'top' ? sib[0] : undefined;
      if (at && parentVal(at) === d.parent) moveBlock(g, at, 'after');
      else if (first) moveBlock(g, first, 'before');
      else if (sib.length) moveBlock(g, sib[sib.length - 1], 'after');
      else if (pg) moveBlock(g, pg, 'after');
      setRows((rs) => sortRows(rs));
      if (d.mode === 'new') { setQ(''); setClsF(null); setUseF(null); }
      setBlankGroup(name); pickGroup(name); toast.show(`項目「${disp}」を「${pg ? gLabel(pg) : ref.top}」の下に登録しました`);
    }
    setGv((v) => v + 1); setDraft(null);
  };
  const saveRow = (d: Draft) => {
    const name = d.print.trim(); const disp = d.disp.trim() || name; const g = groupDef(d.parent); const kana = d.kana.trim();
    if (d.mode === 'edit') {
      const cur = rows.find((r) => r.key === d.key); if (!cur) return;
      if (d.fund) {
        if (name !== cur.fund && rows.some((r) => r.fund === name)) { toast.show('同じ名称の資金科目がすでにあります'); return; }
        // 資金科目の名称とコードは、その資金科目を指定しているほかの勘定科目にも反映する
        setRows((rs) => sortRows(rs.map((r) => {
          const n = { ...r };
          if (r.fund === cur.fund) { n.fund = name; n.fundHimoku = d.himoku; n.fundKubun = d.kubun; n.fundDisp = disp; n.fundKana = kana; }
          if (r.fundCr === cur.fund) n.fundCr = name;
          return r.key === cur.key ? { ...n, ...clsOf(g), f: codeOf(d.f), internal: d.internal, partner: d.partner, ...(r.fundOnly ? { name, printName: name, dispName: disp, kana } : {}) } : n;
        })));
      } else {
        const manual = cur.manualCode || d.code !== cur.code || d.kubun !== cur.kubun || d.himoku !== cur.himoku;
        setRows((rs) => sortRows(rs.map((r) => (r.key === cur.key ? { ...r, ...clsOf(g), ...attrsFrom(d), code: d.code, himoku: d.himoku, kubun: d.kubun, printName: name, dispName: disp, kana, fund: d.fundDr, fundCr: d.fundCr, ...(d.fundDr !== r.fund ? fundCodes(d.fundDr, r) : {}), manualCode: manual } : r))));
      }
      pick(cur.key); toast.show(`「${disp}」を保存しました`); setDraft(null);
      return;
    }
    if (rows.some((r) => (d.fund ? r.fund === name : r.name === name && !r.fundOnly))) { toast.show(`同じ名称の${d.fund ? '資金科目' : '勘定科目'}がすでにあります`); return; }
    const key = Math.max(...rows.map((r) => r.key)) + 1;
    const pl = g.cls === '費用' || g.cls === '収益';
    let row: AcctRow;
    if (d.fund) {
      row = { ...makeRow({ name, code: '', kana, kind: 'PL', cls: g.cls, fund: name }, g.name, key), printName: name, dispName: disp, fund: name, fundCr: name, fundDisp: disp, fundKana: kana, fundHimoku: d.himoku, fundKubun: d.kubun, f: codeOf(d.f), internal: d.internal, partner: d.partner, manualCode: true, fundOnly: true };
    } else {
      // 資金科目を選んでいない費用・収益の科目は、同じ名称の資金科目をいっしょに作る
      const own = d.mode === 'new' && d.fundDr === '—' && d.fundCr === '—' && (g.cls === '現預金' || (pl && !!g.fundHimoku));
      const base = makeRow({ name, code: d.code, kana, kind: pl ? 'PL' : 'BS', cls: g.cls, fund: own ? fundOf(name, g.cls) : d.fundDr }, g.name, key);
      row = { ...base, ...attrsFrom(d), himoku: d.himoku, kubun: d.kubun, printName: name, dispName: disp, manualCode: true, ...(own ? {} : { fundCr: d.fundCr, ...fundCodes(d.fundDr) }) };
    }
    const a = d.after;
    setRows((rs) => {
      const n = [...rs];
      const i = a?.kind === 'row' ? n.findIndex((r) => r.key === a.key && r.group === g.name) : -1;
      const firstIn = a?.kind === 'group' && a.name === g.name ? n.findIndex((r) => r.group === g.name) : -1;
      if (i >= 0) n.splice(i + 1, 0, row); else if (firstIn >= 0) n.splice(firstIn, 0, row); else n.push(row);
      return sortRows(n);
    });
    setUse((u) => ({ ...u, ...Object.fromEntries(SERVICES.map((s) => [name + '|' + s, true])) }));
    setCollapsed((c) => c.filter((x) => x !== g.name));
    if (d.mode === 'new') { setQ(''); setClsF(null); setUseF(null); }
    pick(key); toast.show(`${d.fund ? '資金科目' : '勘定科目'}「${disp}」を登録しました`); setDraft(null);
  };
  const saveDraft = () => { if (!draft || !draft.parent || !draft.print.trim()) return; if (draft.kind === '項目') saveGroup(draft); else saveRow(draft); };
  const draftTitle = !draft ? '' : `${draft.fund ? '資金科目' : '勘定科目'}の${draft.mode === 'edit' ? '編集' : '追加'}：${draft.disp || draft.print || '（名称未入力）'}`;

  /* ---- 並び順の入替（同じ項目の中の科目どうし、同じ階層の項目どうし） ---- */
  const peers = (it: Item) => (it.t === 'row' ? visible.filter((r) => r.group === it.r.group) : []);
  const canMove = (it: Item, dir: -1 | 1) => {
    if (it.t === 'row') { const ps = peers(it); const i = ps.findIndex((r) => r.key === it.r.key) + dir; return i >= 0 && i < ps.length; }
    if (it.t === 'group') { const ps = siblingsOf(it.g); const i = ps.indexOf(it.g) + dir; return i >= 0 && i < ps.length; }
    return false;
  };
  const placeRow = (key: number, to: number, side: 'before' | 'after') => setRows((rs) => { const n = rs.filter((r) => r.key !== key); const me = rs.find((r) => r.key === key)!; n.splice(n.findIndex((r) => r.key === to) + (side === 'after' ? 1 : 0), 0, me); return n; });
  const placeGroup = (g: GroupDef, to: GroupDef, side: 'before' | 'after') => { moveBlock(g, to, side); setRows((rs) => sortRows(rs)); setGv((v) => v + 1); };
  const moveItem = (it: Item, dir: -1 | 1) => {
    if (!canMove(it, dir)) return;
    if (it.t === 'row') { const ps = peers(it); placeRow(it.r.key, ps[ps.findIndex((r) => r.key === it.r.key) + dir].key, dir < 0 ? 'before' : 'after'); pick(it.r.key); }
    if (it.t === 'group') { const ps = siblingsOf(it.g); placeGroup(it.g, ps[ps.indexOf(it.g) + dir], dir < 0 ? 'before' : 'after'); pickGroup(it.g.name); }
  };
  const dropItem = (from: string, to: string, side: 'before' | 'after') => {
    if (from === to) return;
    const [fk, fv] = [from.split(':')[0], from.slice(from.indexOf(':') + 1)]; const [tk, tv] = [to.split(':')[0], to.slice(to.indexOf(':') + 1)];
    if (fk === 'row') {
      const a = rows.find((r) => r.key === Number(fv)); const b = tk === 'row' ? rows.find((r) => r.key === Number(tv)) : undefined;
      if (!a || !b || a.group !== b.group) { toast.show('科目の入替は、同じ項目の中だけでできます。別の項目へ移すときは、編集で「所属する項目」を変えてください'); return; }
      placeRow(a.key, b.key, side); pick(a.key);
    } else if (fk === 'group') {
      const a = GROUPS.find((g) => g.name === fv); const b = tk === 'group' ? GROUPS.find((g) => g.name === tv) : tk === 'row' ? groupDef(rows.find((r) => r.key === Number(tv))?.group ?? '') : undefined;
      if (!a || !b || a === b) return;
      if (parentVal(a) !== parentVal(b)) { toast.show('項目の入替は、同じ階層の中だけでできます。別の項目へ移すときは、編集で「所属する項目」を変えてください'); return; }
      placeGroup(a, b, tk === 'row' ? 'after' : side); pickGroup(a.name);
    }
  };

  /* ---- 科目を追加（標準科目からチェック） ---- */
  const registered = new Set(rows.map((r) => r.name));
  const addAuto = autoCodes(addChecked, rows);
  const addCode = (n: string): Codes => ({ ...addAuto[n], ...(addManual ? addOver[n] : {}) });
  const toggleAdd = (n: string) => setAddChecked((c) => (c.includes(n) ? c.filter((x) => x !== n) : [...c, n]));
  const openAdd = () => { setAddChecked([]); setAddManual(false); setAddOver({}); setAddOpen(true); };
  const showAdded = (news: AcctRow[], msg: string) => {
    setRows((rs) => sortRows([...rs, ...news]));
    setUse((u) => ({ ...u, ...Object.fromEntries(news.flatMap((n) => SERVICES.map((s) => [n.name + '|' + s, true]))) }));
    setCollapsed((c) => c.filter((x) => !news.some((n) => n.group === x)));
    setQ(''); setClsF(null); setUseF(null); if (fundTab && news[0].fund === '—') setTab('勘定科目');
    pick(news[0].key); setAddOpen(false); toast.show(msg);
  };
  const doAdd = () => {
    if (!addChecked.length) return;
    let key = Math.max(...rows.map((r) => r.key));
    const news = addChecked.map((n) => { const s = STD.find((x) => x.name === n)!; const c = addCode(n); key += 1; return { ...makeRow(stdMeta(s, c.code), s.group, key, s.desc), himoku: c.himoku, kubun: c.kubun, manualCode: addManual && !!addOver[n] }; });
    showAdded(news, `${news.length} 科目を追加しました（コードは${addManual && Object.keys(addOver).length ? '一部手動で' : '親項目から自動で'}設定）`);
  };
  const addBlank = () => {
    const g = groupDef(blankGroup); const key = Math.max(...rows.map((r) => r.key)) + 1; const code = String(lastCode(g, rows) + 10); const name = `新しい科目（${code}）`;
    showAdded([makeRow({ name, code, kana: '', kind: g.cls === '費用' || g.cls === '収益' ? 'PL' : 'BS', cls: g.cls, fund: fundOf(name, g.cls, !g.fundHimoku && (g.cls === '費用' || g.cls === '収益')) }, g.name, key, '')], `項目「${g.name}」に空の科目を作成しました。鉛筆のアイコンで名称を入力してください`);
  };

  const runRecalc = () => { setRecalc(0); const t0 = Date.now(); const id = window.setInterval(() => { const p = Math.min(100, Math.round((Date.now() - t0) / 30)); setRecalc(p); if (p >= 100) { window.clearInterval(id); setTimeout(() => { setRecalc(null); toast.show('仕訳の更新が完了しました（全伝票の勘定科目と資金科目の連動を整理）'); }, 400); } }, 100); };
  const toggleUse = (name: string, svc: string) => {
    const k = name + '|' + svc; const v = !use[k];
    const grp = rows.find((m) => m.name === name)?.group;
    setUse((u) => { const n = { ...u, [k]: v }; if (link === '区分内') rows.forEach((m) => { n[m.name + '|' + svc] = v; }); if (link === '横一列') SERVICES.forEach((s) => { n[name + '|' + s] = v; }); if (v && grp) (link === '横一列' ? SERVICES : [svc]).forEach((sv) => { n['#' + grp + '|' + sv] = true; }); return n; });
  };
  const small: CSSProperties = { ...input, padding: '6px 8px', fontSize: 14 };
  // 表示中のタブ（勘定科目／資金科目）の一覧。「印刷」から出力先（プリンター／PDF／Excel／CSV）を選んで出す
  //   （既存の「貸借科目 Excel 出力」「事業科目 Excel 出力」「ファイル」に相当。確認事項「印刷の画面遷移の統一」）
  const listCond = [q.trim() && `検索：${q.trim()}`, clsF && `区分：${clsF}`, useF && `${useF}のみ`].filter(Boolean).join('　');
  const listMeta = `${visible.length} 件${listCond ? `　${listCond}` : ''}`;
  const listData = () => ({
    header: ['項目', '表示コード', '費目', '区分コード', fundTab ? '資金科目' : '科目名', '印刷用科目名称', 'フリガナ', 'A', 'B', 'C', 'D', 'E', 'F', '内部取引', fundTab ? '勘定科目' : '資金科目', 'キー'],
    rows: visible.map((r) => [r.group, r.code, fundTab ? r.fundHimoku : r.himoku, fundTab ? r.fundKubun : r.kubun, fundTab ? r.fund : r.dispName, r.printName, r.kana, r.a, r.b.split('：')[0], r.c, r.d, r.e.split('：')[0], r.f, r.internal.split('：')[0], fundTab ? r.dispName : r.fund, r.key]),
  });
  // 使用科目設定の出力：科目 × 区分の使用可否（1＝使用）。「印刷」から出力先を選ぶ（既定は CSV）
  const useMetas = (which: 'fund' | 'bs') => rows.filter((m) => (which === 'fund' ? m.fund !== '—' && m.fund !== '（支払資金）' : true));
  const useData = (which: 'fund' | 'bs') => {
    const metas = useMetas(which);
    return {
      header: ['科目', which === 'fund' ? '資金科目' : '区分', ...SERVICES],
      rows: metas.map((m) => [m.name, which === 'fund' ? m.fund : m.cls, ...SERVICES.map((sv) => (use[m.name + '|' + sv] ? 1 : 0))]),
    };
  };

  const listTab = tab === '勘定科目' || fundTab;
  return (
    <SettingsShell variant={variant} wide title={displayName('勘定科目')} manual={<ManualButton label="注意事項" onClick={() => setCautionOpen(true)} title="勘定科目設定の注意事項（マニュアル）を開きます" />} actions={<>
      {/* 出力の形式（プリンター／PDF／Excel／CSV）は「印刷」を押してから「出力先」で選ぶ（確認メモ #84、確認事項「印刷の画面遷移の統一」） */}
      <SubAction icon="recalc" label="仕訳の再集計" onClick={() => { if (confirm('仕訳更新を開始します。1年分の全伝票を対象に、勘定科目と資金科目の連動を整理・更新します。途中で中断はできません。よろしいですか？')) runRecalc(); }} />
      {/* 新規登録は下の編集メニューを空で開く。標準科目から選ぶこともできる */}
      {listTab && <button type="button" className="submit-btn" onClick={startNew} style={btn(accent, true)} data-reg-open>＋ 新規登録</button>}
      <PrintOutButton name={fundTab ? '資金科目一覧' : '勘定科目一覧'} accent={accent} data={listData} meta={listMeta} />
    </>}>
      <ToastView msg={toast.msg} />
      {/* 勘定科目の設定で資金科目を指定するため、資金科目を先（左）に置く（確認メモ #82） */}
      <Tabs items={['資金科目', '勘定科目', '費目', '使用科目設定（資金科目）', '使用科目設定（勘定科目）', '補助簿（明細表）']} current={tab} onChange={setTab} accent={accent} />

      {listTab && (
        <div style={{ minHeight: 420 }}>
            <div style={{ padding: '10px 14px', borderBottom: '1px solid #eef2f5', display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="名称・コード・フリガナで検索" aria-label="科目を検索" style={{ ...input, width: 250 }} />
                <span style={{ display: 'inline-flex', gap: 5, flexWrap: 'wrap' }}>
                  <Chip on={!clsF} onClick={() => setClsF(null)} accent={accent}>すべて</Chip>
                  {CLS_CHIPS.map((c) => <Chip key={c} on={clsF === c} onClick={() => setClsF(clsF === c ? null : c)} accent={accent}>{c}</Chip>)}
                </span>
                <span style={{ width: 1, height: 18, background: '#dde4ea' }} />
                <span style={{ display: 'inline-flex', gap: 5 }}>
                  {(['使用', '非使用'] as const).map((u) => <Chip key={u} on={useF === u} onClick={() => setUseF(useF === u ? null : u)} accent={accent}>{u}</Chip>)}
                </span>
                <span style={{ marginLeft: 'auto', fontSize: 14, color: '#8895a3' }}>{visible.length} 科目</span>
                {/* 項目／科目の凡例は ? に入れる */}
                <HelpTip text={['項目：集計上の見出し（伝票には入力しません）', '科目：伝票に入力する科目']} />
                <span style={{ display: 'inline-flex', gap: 6 }}>
                  <button type="button" onClick={() => setCollapsed([])} style={btn('#5b6773', false, true)}>すべて開く</button>
                  <button type="button" onClick={() => setCollapsed(GROUPS.map((g) => g.name))} style={btn('#5b6773', false, true)}>項目だけ表示</button>
                </span>
              </div>
            </div>
            {/* 複数科目を選んだときの操作（日記帳と同じ選択バー） */}
            <SelectionBar count={bulk.length} unit="科目" hint={<HelpTip text="行頭のチェックで追加・解除します" />} onClear={() => setBulk([])} actions={<button type="button" onClick={() => setBulkOpen(true)} style={btn(accent, true, true)} data-bulk-open>まとめて設定</button>} />
            <AccountMasterTable items={items} rows={rows} fund={fundTab} accent={accent} draft={draft} selKey={selKey} selGroup={selGroup} bulk={bulk} locked={filtering}
              isOpen={(g) => filtering || !collapsed.includes(g.name)} dim={(r) => !usedCount(r)}
              onToggle={(g) => setCollapsed((c) => (c.includes(g.name) ? c.filter((x) => x !== g.name) : [...c, g.name]))}
              onPick={(it) => { if (it.t === 'row') pick(it.r.key); else if (it.t === 'group') pickGroup(it.g.name); }}
              onEdit={startEdit} onBulk={(key) => setBulk((b) => (b.includes(key) ? b.filter((k) => k !== key) : [...b, key]))}
              onMove={moveItem} canMove={canMove} onDrop={dropItem} onInsert={startInsert} />
        </div>
      )}
      {listTab && draft && (
        <AccountEditPanel draft={draft} accent={accent} funds={funds} parents={draftParents} title={draftTitle} folded={folded} onFold={setFolded} onChange={patchDraft} onKind={changeKind} onParent={changeParent} onSave={saveDraft} onCancel={cancelDraft}
          extra={<>
            {draft.mode === 'new' && !draft.fund && draft.kind === '科目' && <button type="button" data-reg-std onClick={() => { if (!dirty || leaveDraft()) { setDraft(null); openAdd(); } }} style={btn('#5b6773', false, true)}>標準科目から選ぶ</button>}
            {draft.mode === 'edit' && draft.kind === '科目' && sel && <button type="button" data-acct-more onClick={() => setMoreOpen(true)} style={btn('#5b6773', false, true)}>その他の設定</button>}
            {draft.mode === 'edit' && draft.kind === '項目' && (() => { const g = GROUPS.find((x) => x.name === draft.group); return g?.custom && rows.every((r) => r.group !== g.name) && !GROUPS.some((x) => x.parent === g.name) ? <button type="button" data-acct-del onClick={() => { if (deleteGroup(g)) setDraft(null); }} style={btn('#c0392b', false, true)}>この項目を削除</button> : null; })()}
          </>} />
      )}

      {tab === '費目' && (
        <div style={{ padding: 22, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          {[['勘定費目（貸借対照表と事業活動計算書）', HIMOKU_BS], ['資金費目（資金収支計算書）', HIMOKU_FUND]].map(([title, list]) => (
            <div key={title as string} style={card}>
              <div style={cardHead}>{title as string}</div>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}><thead><tr><th style={{ ...TH, width: 70 }}>費目No</th><th style={TH}>費目名称 <HelpTip text="ダブルクリックで編集します" size={14} /></th></tr></thead>
                <tbody>{(list as readonly (readonly [number, string])[]).map(([n, l]) => <tr key={n}><td style={{ ...TD, fontVariantNumeric: 'tabular-nums' }}>{n}</td><td style={{ ...TD, background: '#fff1b8' }}>{l}</td></tr>)}
                  {[14, 15, 16].map((n) => <tr key={n}><td style={{ ...TD, fontVariantNumeric: 'tabular-nums' }}>{n}</td><td style={TD}><input className="field-input" value={himokuNames[n] ?? ''} onChange={(e) => setHimokuNames({ ...himokuNames, [n]: e.target.value })} placeholder="（空白）Enterで確定して新規登録" style={{ ...input, padding: '3px 8px', fontSize: 14 }} /></td></tr>)}
                </tbody></table>
            </div>
          ))}
          <div style={{ gridColumn: '1 / -1' }}><Notice tone="warn">費目No.99までが固定で作成されています。設定済みの「費目」を訂正・削除すると各帳票で正しい計算結果が得られなくなります。追加は空白の費目Noに名称を入れて登録します。</Notice></div>
        </div>
      )}

      {/* 使用科目設定は 資金科目 と 勘定科目 の 2 つに分ける（確認メモ #288） */}
      {(tab === '使用科目設定（資金科目）' || tab === '使用科目設定（勘定科目）') && (
        <div style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
            <span style={lbl}>科目</span>{(['全科目', '内部取引科目'] as const).map((l) => <label key={l} style={{ fontSize: 14, display: 'flex', gap: 4 }}><input type="radio" name="use-acct" checked={acctView === l} onChange={() => setAcctView(l)} data-use-view={l} />{l}</label>)}
            <span style={{ width: 1, height: 18, background: '#dde4ea' }} />
            <span style={lbl}>区分</span>{(['全区分', '起動区分のみ'] as const).map((l) => <label key={l} style={{ fontSize: 14, display: 'flex', gap: 4 }}><input type="radio" name="use-div" checked={divView === l} onChange={() => setDivView(l)} data-use-view={l} />{l}</label>)}
            <span style={{ width: 1, height: 18, background: '#dde4ea' }} />
            <span style={lbl}>チェック連動</span>{(['しない', '区分内', '横一列'] as const).map((l) => <label key={l} style={{ fontSize: 14, display: 'flex', gap: 4 }}><input type="radio" checked={link === l} onChange={() => setLink(l)} />{l}</label>)}
            <button type="button" onClick={() => { if (useFundTab) setFundUse({}); else setUse(Object.fromEntries(Object.keys(use).map((k) => [k, true]))); }} style={{ ...btn('#5b6773', false, true), marginLeft: 8 }}>全て ON</button>
            <button type="button" onClick={() => setResetOpen(true)} title="表示中の区分の使用科目を、事業区分（事業種別）に応じた初期状態に戻します（旧【使用科目設定更新】）" style={btn('#5b6773', false, true)} data-use-reset>初期状態に戻す</button>
            <Modal open={resetOpen} onClose={() => setResetOpen(false)} width={520} title="使用科目を初期状態に戻す">
              <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
                <Notice tone="warn">表示中の {useCols.length} 区分（{useCols.join('、')}）の使用科目を、区分の事業区分（事業種別）に従った初期状態に戻します。いまのチェック内容は上書きされます。</Notice>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setResetOpen(false)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={resetUse} style={btn(accent, true)} data-use-reset-run>初期状態に戻す</button></div>
              </div>
            </Modal>
            <span style={{ marginLeft: 'auto', fontSize: 14, color: '#7a8794' }}>帳票の表示／非表示にも使います。項目のチェックを切り替えると、配下の科目もまとめて切り替わります。</span>
          </div>
          <ListScroll>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={TH}>{useFundTab ? '項目・資金科目' : '項目・科目'}</th>{useCols.map((s) => <th key={s} style={{ ...TH, textAlign: 'center', width: 110 }}>{s}</th>)}</tr></thead>
              {useFundTab ? (
                <tbody data-use-fund>{GROUPS.filter((g) => fundsOf(g.name).length > 0).flatMap((g) => [
                  <tr key={'#' + g.name} data-use-group={g.name} style={{ background: '#f3f6f9' }}>
                    <td style={{ ...TD, fontWeight: 800 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, verticalAlign: 'middle' }}><Badge kind="項目" />{gLabel(g)}</span><span style={{ fontSize: 12, fontWeight: 500, color: '#9aa5b1', marginLeft: 8 }}>{g.top}</span></td>
                    {useCols.map((sv) => <td key={sv} style={{ ...TD, textAlign: 'center' }}><input type="checkbox" aria-label={`項目 ${gLabel(g)} を${sv}で使用`} checked={fundGroupUsed(g.name, sv)} onChange={() => toggleFundGroupUse(g.name, sv)} /></td>)}
                  </tr>,
                  ...fundsOf(g.name).map((f) => <tr key={g.name + '|' + f}><td style={{ ...TD, fontWeight: 500, paddingLeft: 30 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, verticalAlign: 'middle' }}><Badge kind="科目" />{f}</span></td>{useCols.map((sv) => <td key={sv} style={{ ...TD, textAlign: 'center' }}><input type="checkbox" aria-label={`${f}を${sv}で使用`} checked={fundUsed(f, sv)} onChange={() => toggleFundUse(f, sv)} /></td>)}</tr>),
                ])}</tbody>
              ) : <tbody>{useRows.length === 0 && <tr><td colSpan={useCols.length + 1} style={{ ...TD, color: '#9aa5b1', textAlign: 'center', padding: 28 }}>内部取引科目として設定された科目はありません。勘定科目タブで科目を編集し、「内部取引」で指定します。</td></tr>}{GROUPS.filter((g) => useRows.some((m) => m.group === g.name)).flatMap((g) => [
                <tr key={'#' + g.name} data-use-group={g.name} style={{ background: '#f3f6f9' }}>
                  <td style={{ ...TD, fontWeight: 800 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, verticalAlign: 'middle' }}><Badge kind="項目" />{gLabel(g)}</span><span style={{ fontSize: 12, fontWeight: 500, color: '#9aa5b1', marginLeft: 8 }}>{g.top}</span></td>
                  {useCols.map((sv) => <td key={sv} style={{ ...TD, textAlign: 'center' }}><input type="checkbox" aria-label={`項目 ${gLabel(g)} を${sv}で使用`} checked={groupUsed(g.name, sv)} onChange={() => toggleGroupUse(g.name, sv)} /></td>)}
                </tr>,
                ...useRows.filter((m) => m.group === g.name).map((m) => <tr key={m.key}><td style={{ ...TD, fontWeight: 500, paddingLeft: 30 }}><span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, verticalAlign: 'middle' }}><Badge kind="科目" />{m.dispName}</span>{!m.internal.startsWith('0') && <span style={{ fontSize: 12, fontWeight: 800, marginLeft: 6, padding: '0 5px', borderRadius: 4, background: '#eef2f6', color: '#3d4a56' }}>内部</span>}</td>{useCols.map((s) => <td key={s} style={{ ...TD, textAlign: 'center' }}><input type="checkbox" aria-label={`${m.dispName}を${s}で使用`} checked={!!use[m.name + '|' + s]} onChange={() => toggleUse(m.name, s)} /></td>)}</tr>),
              ])}</tbody>}
            </table>
          </ListScroll>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>{useFundTab
            ? <PrintOutButton name="使用科目設定（資金科目）" accent={accent} data={() => { const fs = Array.from(new Set(GROUPS.flatMap((g) => fundsOf(g.name)))); return { header: ['資金科目', ...SERVICES], rows: fs.map((f) => [f, ...SERVICES.map((sv) => (fundUsed(f, sv) ? 1 : 0))]) }; }} meta={`${SERVICES.length} 区分`} defaultDest="csv" />
            : <PrintOutButton name="使用科目設定（勘定科目）" accent={accent} data={() => useData('bs')} meta={`${useMetas('bs').length} 科目 × ${SERVICES.length} 区分`} defaultDest="csv" />}<button type="button" className="submit-btn" onClick={() => toast.show('使用科目設定を保存しました')} style={{ ...btn(accent, true), marginLeft: 'auto' }}>保存</button></div>
        </div>
      )}

      {tab === '補助簿（明細表）' && (
        <div style={{ padding: 22, display: 'grid', gap: 12 }} data-subledger>
          <Notice>
            補助簿（明細表）を作る科目を指定します（既存の【補助簿（明細表）設定】に相当）。補助簿は2種類あり、印刷のしかたが異なります。
            <HelpTip style={{ marginLeft: 6 }} text={['水色＝「項目以下の勘定科目を明細とする」…項目にだけ付けられます（現金預金・預り金など）', '黄色＝「指定した勘定科目の伝票を、印刷時に明細として指定する」…項目にも科目にも付けられます（未払金・未収金など）']} />
          </Notice>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18, alignItems: 'start' }}>
            {([['資産（流動資産・固定資産）', (c: string) => c === '現預金' || c === '資産'], ['負債', (c: string) => c === '負債']] as const).map(([title, f]) => {
              const groups = GROUPS.filter((g) => f(g.cls));
              const blueN = groups.filter((g) => subBlue[g.name]).length;
              const yellowN = groups.reduce((n, g) => n + (subLedger['#' + g.name] ? 1 : 0) + rows.filter((r) => r.group === g.name && subLedger[r.name]).length, 0);
              return (
                <div key={title} style={card}><div style={cardHead}>{title}<span style={{ fontSize: 12, fontWeight: 600, color: '#5b6773', marginLeft: 6 }}>水色 {blueN} 項目／黄色 {yellowN} 件</span></div>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr>
                      <th style={TH}>項目・科目</th>
                      <th style={{ ...TH, textAlign: 'right', width: 120 }}>令和7年度末残高</th>
                      <th style={{ ...TH, width: 118, textAlign: 'center', lineHeight: 1.4 }}>項目以下の科目を明細とする<br /><span style={{ fontWeight: 500, color: '#1b6fa8' }}>水色・項目のみ</span></th>
                      <th style={{ ...TH, width: 118, textAlign: 'center', lineHeight: 1.4 }}>伝票を印刷時に明細として指定<br /><span style={{ fontWeight: 500, color: '#9a6a00' }}>黄色</span></th>
                    </tr></thead>
                    <tbody>
                      {groups.length === 0 && <tr><td colSpan={4} style={{ ...TD, color: '#9aa5b1', textAlign: 'center', padding: 24 }}>該当する項目がありません</td></tr>}
                      {groups.map((g) => {
                        const list = rows.filter((r) => r.group === g.name);
                        const blue = !!subBlue[g.name];
                        const gy = !!subLedger['#' + g.name];
                        const gBal = list.reduce((s, r) => s + ((r.key * 48271) % 1200) * 1000, 0);
                        const bg = blue && gy ? 'linear-gradient(90deg, #dff1fb 50%, #fff7cc 50%)' : blue ? '#dff1fb' : gy ? '#fff7cc' : '#f8fafc';
                        return (
                          <Fragment key={g.name}>
                            <tr style={{ background: bg }} data-sub-group={g.name}>
                              <td style={{ ...TD, fontWeight: 700 }}>{gLabel(g)}<span style={{ fontSize: 12, color: '#9aa5b1', marginLeft: 6, fontWeight: 500 }}>項目・{list.length} 科目</span></td>
                              <td style={{ ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{gBal.toLocaleString('ja-JP')}</td>
                              <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" checked={blue} onChange={() => setSubBlue((x) => ({ ...x, [g.name]: !blue }))} aria-label={`${g.name}：項目以下の科目を明細とする`} /></td>
                              <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" checked={gy} onChange={() => setSubLedger((x) => ({ ...x, ['#' + g.name]: !gy }))} aria-label={`${g.name}：伝票を印刷時に明細として指定`} /></td>
                            </tr>
                            {list.map((r) => { const on = !!subLedger[r.name]; const bal = ((r.key * 48271) % 1200) * 1000; return (
                              <tr key={r.key} style={{ background: on ? '#fff7cc' : blue ? '#eef8fd' : '#fff' }}>
                                <td style={{ ...TD, paddingLeft: 28 }}>{r.dispName}</td>
                                <td style={{ ...TD, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{bal.toLocaleString('ja-JP')}</td>
                                <td style={{ ...TD, textAlign: 'center', color: '#b3bcc5' }} title="項目にだけ付けられます">{blue ? <span style={{ fontSize: 12, color: '#1b6fa8', fontWeight: 700 }}>項目に含む</span> : '—'}</td>
                                <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" checked={on} onChange={() => setSubLedger((x) => ({ ...x, [r.name]: !on }))} aria-label={`${r.dispName}の伝票を印刷時に明細として指定`} /></td>
                              </tr>
                            ); })}
                          </Fragment>
                        );
                      })}
                    </tbody></table>
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 14, color: '#5b6773' }}>水色 {Object.values(subBlue).filter(Boolean).length} 項目／黄色 {Object.values(subLedger).filter(Boolean).length} 件　残高は前年度末（令和7年度末）の値です</span>
            <button type="button" className="submit-btn" onClick={() => toast.show('補助簿（明細表）の設定を保存しました')} style={{ ...btn(accent, true), marginLeft: 'auto' }}>保存して終了</button>
          </div>
        </div>
      )}

      {/* ---- まとめて設定（複数科目の関連する設定を同時に変更） ---- */}
      <Modal open={bulkOpen} onClose={() => setBulkOpen(false)} width={560} title={`関連する設定をまとめて変更：${bulk.length} 科目`}>
        <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
          <div style={{ fontSize: 14, color: '#5b6773', maxHeight: 72, overflow: 'auto' }}>対象：{rows.filter((r) => bulk.includes(r.key)).map((r) => r.dispName).join('、')}</div>
          <Notice>「変更しない」の項目はそのままです。選んだ科目すべてに同じ値を設定します。固定資産以外の科目に減価償却連動を設定しても、減価償却では対象になりません。</Notice>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label="科目色"><select value={bulkVal.color} onChange={(e) => setBulkVal({ ...bulkVal, color: e.target.value })} style={small}><option value="">変更しない</option><option value="none">色を外す</option>{COLOR_PRESETS.map((x) => <option key={x.label} value={x.label}>{x.label}</option>)}</select></Field>
            <Field label="減価償却連動"><select value={bulkVal.depr} onChange={(e) => setBulkVal({ ...bulkVal, depr: e.target.value })} style={small}><option value="">変更しない</option><option value="1">連動する</option><option value="0">連動しない</option></select></Field>
            <Field label="1年基準科目"><select value={bulkVal.oneYear} onChange={(e) => setBulkVal({ ...bulkVal, oneYear: e.target.value })} style={small}><option value="">変更しない</option><option value="1">対象</option><option value="0">対象外</option></select></Field>
            <Field label="決算附属明細書へ集計"><select value={bulkVal.meisai} onChange={(e) => setBulkVal({ ...bulkVal, meisai: e.target.value })} style={small}><option value="">変更しない</option>{MEISAI_OPTS.map((o) => <option key={o || '-'} value={o || '-'}>{o || '集計しない'}</option>)}</select></Field>
            <Field label="内部取引指定" span={2}><select value={bulkVal.internal} onChange={(e) => setBulkVal({ ...bulkVal, internal: e.target.value })} style={small}><option value="">変更しない</option>{INTERNAL_OPTS.map((o) => <option key={o}>{o}</option>)}</select></Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}><button type="button" onClick={() => setBulkOpen(false)} style={btn()}>キャンセル</button><button type="button" className="submit-btn" onClick={applyBulk} style={btn(accent, true)} data-bulk-apply>選択した科目に適用</button></div>
        </div>
      </Modal>

      <ExportDialog spec={exp} onClose={() => setExp(null)} accent={accent} />

      {/* ---- 科目を追加：標準科目からチェックして追加 ---- */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} width={980} title="科目を追加（標準科目から選ぶ）">
        <div style={{ padding: '12px 22px 18px', display: 'grid', gap: 12 }}>
          <Notice>表示コード・費目コード・区分コードは、親の項目から自動で設定されます。</Notice>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gap: 14 }}>
            <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, maxHeight: '52vh', overflow: 'auto' }}>
              {GROUPS.filter((g) => STD.some((s) => s.group === g.name)).map((g) => {
                const its = STD.filter((s) => s.group === g.name); const free = its.filter((s) => !registered.has(s.name)); const all = free.length > 0 && free.every((s) => addChecked.includes(s.name));
                return (
                  <div key={g.name}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '7px 12px', background: '#f3f6f9', borderBottom: '1px solid #e6ebf0', fontSize: 14, fontWeight: 800, position: 'sticky', top: 0 }}>
                      <Badge kind="項目" />{g.name}<span style={{ fontSize: 12, fontWeight: 500, color: '#8290a0' }}>{g.top}</span>
                      {free.length > 0 && <button type="button" onClick={() => setAddChecked((c) => (all ? c.filter((n) => !free.some((s) => s.name === n)) : [...c, ...free.map((s) => s.name).filter((n) => !c.includes(n))]))} style={{ ...btn('#5b6773', false, true), marginLeft: 'auto' }}>{all ? 'チェックを外す' : 'すべてチェック'}</button>}
                    </div>
                    {its.map((s) => { const done = registered.has(s.name); const ck = addChecked.includes(s.name); return (
                      <label key={s.name} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, padding: '8px 12px 8px 30px', borderBottom: '1px solid #f1f4f6', cursor: done ? 'default' : 'pointer', background: ck ? '#eaf1f8' : '#fff', opacity: done ? 0.55 : 1 }}>
                        <input type="checkbox" checked={done || ck} disabled={done} onChange={() => toggleAdd(s.name)} style={{ marginTop: 3, width: 16, height: 16 }} />
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ fontSize: 14, fontWeight: 600 }}>{s.name}</span>{done && <span style={{ fontSize: 12, fontWeight: 700, color: '#1f7a52', marginLeft: 8 }}>登録済み</span>}
                          <span style={{ display: 'block', fontSize: 12, color: '#7a8794', lineHeight: 1.6 }}>{s.desc}</span>
                        </span>
                      </label>
                    ); })}
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
              <div style={{ ...card }}>
                <div style={cardHead}>追加する科目 <span style={{ fontSize: 12, fontWeight: 500, color: '#8290a0' }}>{addChecked.length} 件</span><span style={{ marginLeft: 'auto' }}><AutoTag manual={addManual} /></span></div>
                <div style={{ maxHeight: '36vh', overflow: 'auto' }}>
                  {addChecked.length === 0 ? <div style={{ padding: 22, fontSize: 14, color: '#9aa5b1', textAlign: 'center' }}>チェックした科目はまだありません。</div> : (
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead><tr><th style={TH}>科目（親の項目）</th><th style={{ ...TH, width: 78 }}>表示コード</th><th style={{ ...TH, width: 56 }}>費目</th><th style={{ ...TH, width: 138 }}>区分コード</th></tr></thead>
                      <tbody>{addChecked.map((n) => { const s = STD.find((x) => x.name === n)!; const c = addCode(n); const set = (p: Partial<Codes>) => setAddOver((o) => ({ ...o, [n]: { ...o[n], ...p } })); const ci: CSSProperties = { ...small, padding: '3px 6px', fontVariantNumeric: 'tabular-nums' }; return (
                        <tr key={n}>
                          <td style={TD}><div style={{ fontWeight: 600, fontSize: 14 }}>{n}</div><div style={{ fontSize: 12, color: '#8290a0' }}>{s.group}</div></td>
                          {addManual ? <>
                            <td style={{ ...TD, padding: 3 }}><input className="field-input" aria-label={`${n}の表示コード`} value={c.code} onChange={(e) => set({ code: e.target.value.replace(/[^0-9]/g, '').slice(0, 9) })} style={ci} /></td>
                            <td style={{ ...TD, padding: 3 }}><input className="field-input" aria-label={`${n}の費目コード`} value={c.himoku} onChange={(e) => set({ himoku: e.target.value.replace(/[^0-9]/g, '').slice(0, 2) })} style={ci} /></td>
                            <td style={{ ...TD, padding: 3 }}><input className="field-input" aria-label={`${n}の区分コード`} value={c.kubun} onChange={(e) => set({ kubun: e.target.value.replace(/[^0-9-]/g, '').slice(0, 15) })} style={ci} /></td>
                          </> : <>
                            <td style={{ ...TD, fontVariantNumeric: 'tabular-nums', background: '#f5f7f9' }}>{c.code}</td>
                            <td style={{ ...TD, fontVariantNumeric: 'tabular-nums', background: '#f5f7f9' }}>{c.himoku}</td>
                            <td style={{ ...TD, fontVariantNumeric: 'tabular-nums', background: '#f5f7f9', fontSize: 14 }}>{c.kubun}</td>
                          </>}
                        </tr>
                      ); })}</tbody>
                    </table>
                  )}
                </div>
                <div style={{ padding: '10px 12px', borderTop: '1px solid #eef2f5' }}>
                  <Toggle on={addManual} onChange={setAddManual} accent={accent} label={<span style={{ fontSize: 14 }}>コードを手動で変更</span>} />
                  <div style={{ fontSize: 12, color: '#8290a0', marginTop: 4 }}>通常は自動設定のままで問題ありません。独自のコード体系を使う場合のみオンにしてください。</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, color: '#6b7783', flexWrap: 'wrap' }}>
                標準科目にない科目：
                <select value={blankGroup} onChange={(e) => setBlankGroup(e.target.value)} aria-label="空の科目を作成する項目" style={{ ...small, width: 190 }}>{GROUPS.map((g) => <option key={g.name}>{g.name}</option>)}</select>
                <button type="button" onClick={addBlank} style={btn('#5b6773', false, true)}>この項目に空の科目を作成</button>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" onClick={() => setAddOpen(false)} style={btn()}>キャンセル</button>
            <span data-tip={addChecked.length ? undefined : '追加する科目にチェックを入れると押せます'} style={{ display: 'inline-flex' }}><button type="button" className="submit-btn" onClick={doAdd} disabled={!addChecked.length} style={{ ...btn(accent, true), opacity: addChecked.length ? 1 : 0.5 }}>チェックした科目を追加{addChecked.length ? `（${addChecked.length} 件）` : ''}</button></span>
          </div>
        </div>
      </Modal>

      {/* ---- その他の設定：科目の説明・施設ごとの表示名・関連する設定 ---- */}
      <Modal open={moreOpen && !!sel} onClose={() => setMoreOpen(false)} width={640} title={`その他の設定：${sel?.dispName ?? ''}`}>
        {sel && (
          <div data-acct-more-panel style={{ padding: '4px 22px 18px' }}>
            <Section title="科目の説明">
              <textarea className="field-input" value={sel.desc} onChange={(e) => upd({ desc: e.target.value })} rows={3} aria-label="科目の説明" style={{ ...small, resize: 'vertical', lineHeight: 1.7 }} />
            </Section>
            <Section title="施設ごとの表示名" right={<HelpTip text="空欄の施設は、表示用科目名を使います" />}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>{SITES.map((s) => <Field key={s} label={s}><input className="field-input" value={sel.siteNames[s] ?? ''} onChange={(e) => upd({ siteNames: { ...sel.siteNames, [s]: e.target.value } })} placeholder={sel.dispName} aria-label={`${s}の表示名`} style={small} /></Field>)}</div>
            </Section>
            <section style={{ ...card, marginTop: 12 }}>
              <div style={cardHead}>関連する設定</div>
              <RelRow label="科目色設定" note="文字色・背景色。カラー帳票有効時に印刷へ反映" on={!!sel.color} state={sel.color ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><Swatch c={sel.color} />設定あり</span> : '設定なし'} onOpen={() => setRel('color')} />
              <RelRow label="減価償却連動" note="固定資産科目を減価償却と連動させます" on={sel.depr} state={groupDef(sel.group).fixed ? (sel.depr ? '連動する' : '連動しない') : '対象外（固定資産のみ）'} onOpen={() => setRel('depr')} disabled={!groupDef(sel.group).fixed} />
              <RelRow label="1年基準科目" note="1年以内に期限が到来する分を流動へ振り替える科目" on={sel.oneYear} state={sel.oneYear ? '対象' : '対象外'} onOpen={() => setRel('oneYear')} />
              <RelRow label="決算附属明細書へ集計" note={`${displayName('決算附属明細書')}で集計する科目`} on={!!sel.meisai} state={sel.meisai || '集計しない'} onOpen={() => setRel('meisai')} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 12px' }}>
                <div style={{ flex: 1 }}><div style={{ fontSize: 14, fontWeight: 700 }}>使用科目設定</div><div style={{ fontSize: 12, color: '#8290a0' }}>区分ごとの使用／非使用</div></div>
                <span style={{ fontSize: 14, fontWeight: 700, color: usedCount(sel) ? '#1f7a52' : '#9aa5b1' }}>{usedCount(sel) ? `${usedCount(sel)} / ${SERVICES.length} 区分で使用` : '非使用'}</span>
                <button type="button" onClick={() => { setMoreOpen(false); setTab(fundTab ? '使用科目設定（資金科目）' : '使用科目設定（勘定科目）'); }} style={btn('#5b6773', false, true)}>開く</button>
              </div>
            </section>
            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button type="button" className="submit-btn" onClick={() => { setMoreOpen(false); toast.show('その他の設定を保存しました'); }} style={btn(accent, true)}>保存</button></div>
          </div>
        )}
      </Modal>

      {/* ---- 関連する設定：その場で開く小さなダイアログ ---- */}
      <Modal open={!!rel && !!sel} onClose={() => setRel(null)} width={500} title={rel ? `${REL_TITLE[rel]}：${sel?.dispName ?? ''}` : ''}>
        {rel && sel && (
          <div style={{ padding: '14px 22px 18px', display: 'grid', gap: 12 }}>
            {rel === 'color' && <>
              <Toggle on={!!sel.color} accent={accent} label="この科目に色を付ける" onChange={(v) => upd({ color: v ? { fg: '#c0392b', bg: '#ffffff' } : null })} />
              {sel.color && <>
                <div style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: 14, display: 'flex', gap: 8, alignItems: 'center' }}>文字色<input type="color" value={sel.color.fg} onChange={(e) => upd({ color: { ...sel.color!, fg: e.target.value } })} /></label>
                  <label style={{ fontSize: 14, display: 'flex', gap: 8, alignItems: 'center' }}>背景色<input type="color" value={sel.color.bg} onChange={(e) => upd({ color: { ...sel.color!, bg: e.target.value } })} /></label>
                  <span style={{ display: 'inline-flex', gap: 5 }}>{COLOR_PRESETS.map((p) => <button key={p.label} type="button" onClick={() => upd({ color: { fg: p.fg, bg: p.bg } })} style={{ ...btn('#5b6773', false, true), color: p.fg, background: p.bg }}>{p.label}</button>)}</span>
                </div>
                <div><span style={lbl}>表示の見本</span><div style={{ border: '1px solid #e2e8ee', borderRadius: 8, padding: '8px 12px', display: 'flex', gap: 14, fontSize: 14, color: sel.color.fg, background: sel.color.bg }}><span style={{ fontVariantNumeric: 'tabular-nums' }}>{sel.code}</span><span style={{ flex: 1 }}>{sel.printName}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>1,234,567</span></div></div>
              </>}
              <Notice>画面の科目一覧にはすぐ反映されます。印刷への反映は「{displayName('環境設定')}」でカラー帳票を有効にしている場合のみです。</Notice>
            </>}
            {rel === 'depr' && <>
              <Toggle on={sel.depr} accent={accent} label="この固定資産科目を減価償却と連動させる" onChange={(v) => upd({ depr: v })} />
              <Notice>連動させると、減価償却の資産台帳でこの科目を選べるようになり、償却額の仕訳が自動で作成されます。土地など償却しない科目はオフにします。</Notice>
            </>}
            {rel === 'oneYear' && <>
              <Toggle on={sel.oneYear} accent={accent} label="1年基準の対象科目にする" onChange={(v) => upd({ oneYear: v })} />
              <Notice>長期の貸付金・借入金などのうち、決算日の翌日から1年以内に期限が到来する分を流動資産／流動負債へ振り替える対象として扱います。</Notice>
            </>}
            {rel === 'meisai' && <>
              <Field label="集計先の明細書"><select value={sel.meisai} onChange={(e) => upd({ meisai: e.target.value })} style={small}>{MEISAI_OPTS.map((o) => <option key={o} value={o}>{o || '集計しない'}</option>)}</select></Field>
              <Notice>選んだ明細書に、この科目の金額が集計されます。明細書ごとの様式・印刷は「{displayName('決算附属明細書')}」で設定します。</Notice>
            </>}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="submit-btn" onClick={() => { setRel(null); toast.show(`${REL_TITLE[rel]}を更新しました`); }} style={btn(accent, true)}>保存</button></div>
          </div>
        )}
      </Modal>

      <ExplainModal open={cautionOpen} onClose={() => setCautionOpen(false)} accent={accent} title="勘定科目設定の注意事項" source="マニュアル 2.3.4 勘定科目・資金科目の設定／2.2 キーコード" sections={[
        { h: '変更前に必ずご相談ください', body: <>設定されている科目を変更する前に、担当者またはカスタマーセンター（Tel:050-3786-5432）までご相談ください。科目を変更・修正した結果の影響（帳票の計算結果・印刷順・過去伝票の表示）については補償の対象外です。</>},
        { h: '項目と科目', body: <>「項目」は集計上の見出しで、伝票には入力しません。「科目」は伝票に入力する科目で、必ずいずれかの項目に属します。一覧では項目を濃いラベルと太字で表示しています。項目か科目かは、作成した後では変更できません。</>},
        { h: '科目の追加', body: <>行と行の間の ⊕ を押すとその位置に、「＋ 新規登録」を押すと選んだ項目の最後に追加します。表示コード（1〜9桁）・費目・区分コード（3-2-2-2-2）は、上の行か所属する項目から自動で入り、書き換えもできます。「標準科目から選ぶ」では、標準科目の一覧からチェックしてまとめて追加できます。費用・収益の科目は、借方・貸方の資金科目も確認してください。連動が無いと資金収支計算書に反映されません。</>},
        { h: '科目の削除・変更', body: <>伝票で使用済みの科目は削除できません（先に伝票側の科目を付け替えるか、「使用科目設定」で非表示にします）。表示コードや区分コードを変更しても過去の伝票はキーコードで紐付いているため壊れませんが、帳票上の並び順・集計位置が変わります。変更後は「仕訳の再集計」を実行してください。</>},
        { h: '科目の入替と移動', body: <>並び順は「編集・入替」の列のつまみのドラッグか ↑↓ で、同じ項目の中で入れ替えます。項目をまたぐ移動は、編集で「所属する項目」を変更します。費目の集計行（費目No.99まで）は固定のため訂正・削除しないでください。</>},
        { h: 'キーコード', body: <>登録された伝票が持つ科目情報は「キーコード」（登録順にシステムが自動付与・変更不可）のみです。複数の端末で運用する場合は、特定の1台でのみ科目の追加・変更を行い、全端末の科目マスターをキーコードのレベルで一致させてください。見かけ上同じ科目体系でもキーコードが異なると、法人合算で正しく集計されません。</>},
        { h: '名称・コードの制限', body: <>印刷用科目名称は最大40文字。表示用科目名称は画面表示用で、新規登録時は印刷用名称が自動入力されます。施設ごとの表示名を入力すると、その施設の画面ではその名称で表示されます。表示コードは1〜9桁の数値で、同一区分内で重複しないようにしてください。フリガナは科目検索に使われます。</>},
        { h: '属性の意味', body: <>貸借区分（借方／貸方）、特質指定（現金・預金科目、予算専用、繰越額）、特殊摘要科目、伝票の科目欄に入力するか、資金区分（両加算／借方加算＆貸方減算／借方減算＆貸方加算／資金収支と無関係／資金科目）、事業種別。資金区分の設定を誤ると資金収支計算書の金額が合わなくなります。</>},
      ]} />
      <Modal open={recalc != null} onClose={() => {}} closable={false} width={460} title="仕訳更新">
        <div style={{ padding: '18px 22px 22px' }}>
          <div style={{ fontSize: 14, marginBottom: 10 }}>全仕訳の勘定科目と資金科目の連動を整理しています…　{recalc}%</div>
          <div style={{ height: 10, background: '#eef2f5', borderRadius: 5, overflow: 'hidden' }}><div style={{ width: `${recalc ?? 0}%`, height: '100%', background: accent, transition: 'width .1s' }} /></div>
          <div style={{ fontSize: 12, color: '#9aa5b1', marginTop: 8 }}>処理中は中断できません。伝票数によっては数分かかる場合があります。</div>
        </div>
      </Modal>
    </SettingsShell>
  );
}

/* ---------------- 摘要辞書：自動補完候補 ---------------- */
export function SummaryAutoCompleteTab({ accent }: { accent: string }) {
  const toast = useToast();
  const [cands, setCands] = useState<string[]>([...SUMMARIES, '電気代ー７月分', '園児おやつ代', '保護者会費']);
  const [text, setText] = useState('');
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [exp, setExp] = useState<ExportSpec | null>(null);
  const add = () => { const t = text.trim(); if (!t) return; if (!cands.includes(t)) setCands([...cands, t]); setText(''); };
  /** インポート（CSV・テキスト）：1列目を候補として読み込む。見出し行「摘要」は読み飛ばす（確認メモ #93） */
  const importFile = (file: File) => {
    const fr = new FileReader();
    fr.onload = () => {
      const lines = String(fr.result ?? '').split(/\r?\n/).map((l) => l.split(',')[0].replace(/^"|"$/g, '').trim()).filter((l) => l && l !== '摘要');
      const news = [...new Set(lines.filter((l) => !cands.includes(l)))];
      setCands([...cands, ...news]);
      toast.show(news.length ? `${news.length} 件を取り込みました` : '新しい候補はありませんでした');
    };
    fr.onerror = () => toast.show('ファイルを読み込めませんでした');
    fr.readAsText(file, 'utf-8');
  };
  return (
    <div style={{ padding: 22, display: 'grid', gap: 12, maxWidth: 760 }}>
      <Notice>伝票入力時に過去に入力した摘要から候補を自動表示します（環境設定「摘要自動補完入力機能を有効にする」）。「入力された摘要を候補に追加する」が有効なら、登録した摘要がここに自動で溜まります。</Notice>
      <div style={{ display: 'flex', gap: 8 }}><input className="field-input ring" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) add(); }} placeholder="摘要文字列を入力して Enter で追加" style={input} /><button type="button" onClick={add} style={btn(accent, true)}>追加</button></div>
      <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, maxHeight: 320, overflow: 'auto' }}>
        {cands.map((c) => <label key={c} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderBottom: '1px solid #f1f4f6', fontSize: 14 }}><input type="checkbox" checked={checked.has(c)} onChange={(e) => { const n = new Set(checked); if (e.target.checked) n.add(c); else n.delete(c); setChecked(n); }} /><span style={{ flex: 1 }}>{c}</span></label>)}
      </div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => { if (!checked.size) return toast.show('削除する候補をチェックしてください'); if (confirm(`${checked.size} 件の候補を削除しますか？`)) { setCands(cands.filter((c) => !checked.has(c))); setChecked(new Set()); } }} style={btn('#c0392b')}>削除</button>
        {/* 旧「前年度のデータをコピー」は廃止し、CSV の取込・出力に置き換え（確認メモ #93） */}
        <ImportExportButton name="摘要自動補完候補" accent={accent} format="CSV" exportDesc={`候補 ${cands.length} 件を CSV ファイルに書き出します（1列目が摘要）。`} onExport={() => setExp({ kind: 'csv', title: '摘要自動補完候補', fileName: '摘要自動補完候補', meta: `${cands.length} 件`, header: ['摘要'], rows: cands.map((c) => [c]) })} importDesc="CSV（1列目が摘要）またはテキスト（1行1件）を読み込んで、候補に追加します。" accept=".csv,.txt,text/csv,text/plain" onImport={importFile} />
        <button type="button" className="submit-btn" onClick={() => toast.show('追加修正を保存しました')} style={{ ...btn(accent, true), marginLeft: 'auto' }}>追加修正を保存して閉じる</button>
      </div>
      <ToastView msg={toast.msg} />
      <ExportDialog spec={exp} onClose={() => setExp(null)} accent={accent} />
    </div>
  );
}
