// オプション：収入・支出調書 印刷（既存「AccUkagai」の再現）
//   7種の伺（支出伺／収入伺／支出伺(振替)／支払伺／受入伺／他の伺／他の伺2）を一覧表の上のタブで選ぶ（11/24。以前はスライド式の切替）。
//   会計月の仕訳を抽出条件で絞り込み、対象にチェックした伝票を「印刷」から出力（出力済みに変わる）。
//   「印刷」は出力先（プリンター／Excel／PDF）と、印刷／プレビューを選ぶ（確認メモ #213）。
//   詳細設定（対象科目・決裁印影・タイトル／メッセージ）、未出力数（月別の集計）。

import { ListScroll, Pager, usePager } from './ListScroll';
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { runExport } from './ExportDialog';
import { PrintSteps, type OutKind } from './PrintSteps';
import { FiscalMonthTabs } from './FiscalMonthTabs';
import { inPeriod, periodLabel, type Period } from '../lib/period';
import { Modal } from './Modal';
import { PreviewModal, type TableData } from './PrintCenter';
import { SECTION_TAG, NUM, ReportShell, TD, TH, yen } from './ReportShell';
import { ToastView, useToast } from './Toast';
import { IconButton } from './ui';
import { askConfirm } from './ConfirmDialog';

import { JOURNAL_COUNTS, JOURNAL_ROWS, type JournalRow } from '../data';
import type { MonthFilter } from '../types';

const isCash = (a: string) => /預金|現金/.test(a);
const isDeposit = (a: string) => /健康保険|厚生年金|所得税|住民税|預り金/.test(a);
const isPL = (a: string) => !isCash(a) && !isDeposit(a);

interface Kind { key: string; label: string; rule: string; filter: (r: JournalRow) => boolean }
const KINDS: Kind[] = [
  { key: 'exp', label: '支出伺', rule: '伝票タイプ ○ 単一・伝票・振単　× 振替\n資金 支出科目 を含む仕訳のみ', filter: (r) => r.kind !== '振替' && isCash(r.kashi) && isPL(r.kari) },
  { key: 'inc', label: '収入伺', rule: '伝票タイプ ○ 単一・伝票・振単　× 振替\n資金 収入科目 を含む仕訳のみ', filter: (r) => r.kind !== '振替' && isCash(r.kari) && isPL(r.kashi) },
  { key: 'expT', label: '支出伺（振替）', rule: '伝票タイプ ○ 振替　× 単一・伝票・振単\n資金 事業活動支出 を含む仕訳のみ', filter: (r) => r.kind === '振替' && isPL(r.kari) },
  { key: 'pay', label: '支払伺', rule: '伝票タイプ ○ 単一・伝票・振単　× 振替\n貸方が現預金科目 かつ 資金科目 を含まない仕訳のみ', filter: (r) => r.kind !== '振替' && isCash(r.kashi) && !isPL(r.kari) },
  { key: 'recv', label: '受入伺', rule: '伝票タイプ ○ 単一・伝票・振単　× 振替\n借方が現預金科目 かつ 資金科目 を含まない仕訳のみ', filter: (r) => r.kind !== '振替' && isCash(r.kari) && !isPL(r.kashi) },
  { key: 'other', label: '他の伺', rule: '伝票タイプ ○ 単一・伝票・振単・振替\n資金科目・現預金科目 を含まない仕訳のみ', filter: (r) => !isCash(r.kari) && !isCash(r.kashi) && !isPL(r.kari) && !isPL(r.kashi) },
  { key: 'other2', label: '他の伺２', rule: '伝票タイプ ○ 全て', filter: () => true },
];
const TITLES: Record<string, { title: string; msg: string }> = {
  exp: { title: '支　出　伺', msg: '上記の金額を支出してよろしいか伺います。' },
  inc: { title: '収　入　伺', msg: '上記金額の収入を伺います。' },
  expT: { title: '支　出　伺', msg: '上記の金額を支出してよろしいか伺います。' },
  pay: { title: '支　払　伺', msg: '上記金額の支払を伺います。' },
  recv: { title: '受　入　伺', msg: '上記金額の受入を伺います。' },
  other: { title: '他　の　伺', msg: '上記金額を伺います。' },
  other2: { title: '他　の　伺', msg: '上記金額を伺います。' },
};
const SUBJECT_TREE: { name: string; level: number }[] = [
  { name: '人件費支出', level: 0 }, { name: '役員報酬支出', level: 1 }, { name: '役員退職慰労金支出', level: 1 }, { name: '職員給料支出', level: 1 }, { name: '職員俸給', level: 2 }, { name: '管理職手当', level: 2 }, { name: '特殊業務手当', level: 2 }, { name: '扶養手当', level: 2 }, { name: '住居手当', level: 2 }, { name: '時間外手当', level: 2 }, { name: '通勤手当', level: 2 }, { name: 'その他手当', level: 2 },
  { name: '事業費支出', level: 0 }, { name: '給食費支出', level: 1 }, { name: '保育材料費支出', level: 1 }, { name: '水道光熱費支出', level: 1 }, { name: '事務費支出', level: 0 }, { name: '通信運搬費支出', level: 1 }, { name: '賃借料支出', level: 1 },
];

const rowKeyOf = (r: JournalRow) => `${r.no}:${r.kari}:${r.amount}`;
const monthOf = (r: JournalRow) => r.date.split('/')[0];

interface Props {
  variant: 'form' | 'sheet';
  accent: string;
}

export function ReceiptsPaymentsPage({ variant, accent }: Props) {
  const [kind, setKind] = useState('exp');
  const [month, setMonth] = useState<MonthFilter>('8');
  /** 集計期間の範囲（月の範囲・日付の範囲。確認メモ #57／#58） */
  const [range, setRange] = useState<Period | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  /** 出力済みの伝票。4〜7月は出力済み（サンプル） */
  const [exported, setExported] = useState<Set<string>>(() => new Set(JOURNAL_ROWS.filter((r) => ['4', '5', '6', '7'].includes(monthOf(r))).map(rowKeyOf)));
  const [detailOpen, setDetailOpen] = useState(false);
  const [countOpen, setCountOpen] = useState(false);
  const [subjects, setSubjects] = useState<Set<string>>(new Set());
  const [signers, setSigners] = useState(['会計責任者', '出納責任者', '担 当 者']);
  const [titles, setTitles] = useState(TITLES);
  // 決裁印影（左・中・右）。画像ファイルを読み込んで DataURL で保持（本番ではサーバーへ保存）
  const [stamps, setStamps] = useState<(string | null)[]>([null, null, null]);
  const [stampTarget, setStampTarget] = useState(0);
  const stampFile = useRef<HTMLInputElement>(null);
  const toast = useToast();
  /** 詳細設定を開いたときの内容（キャンセル・× で戻す。確認メモ #518） */
  const detailSnap = useRef<{ subjects: Set<string>; signers: string[]; titles: typeof TITLES; stamps: (string | null)[] } | null>(null);
  const openDetail = () => { detailSnap.current = { subjects: new Set(subjects), signers: [...signers], titles, stamps: [...stamps] }; setDetailOpen(true); };
  const cancelDetail = () => { const v = detailSnap.current; if (v) { setSubjects(v.subjects); setSigners(v.signers); setTitles(v.titles); setStamps(v.stamps); } setDetailOpen(false); };
  const pickStamp = (i: number) => { setStampTarget(i); if (stampFile.current) { stampFile.current.value = ''; stampFile.current.click(); } };
  const onStampFile = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return toast.show('画像ファイル（PNG／JPEG／GIF）を選択してください');
    if (f.size > 1024 * 1024) return toast.show('印影画像は 1MB 以下にしてください');
    const rd = new FileReader();
    rd.onload = () => { setStamps((ss) => ss.map((x, k) => (k === stampTarget ? String(rd.result) : x))); toast.show(`${['左', '中', '右'][stampTarget]} の印影を登録しました`); };
    rd.readAsDataURL(f);
  };
  const removeStamp = (i: number) => {
    if (!stamps[i]) return toast.show('印影は登録されていません');
    setStamps((ss) => ss.map((x, k) => (k === i ? null : x)));
    toast.show(`${['左', '中', '右'][i]} の印影を削除しました`);
  };
  const k = KINDS.find((x) => x.key === kind)!;
  const rowKey = rowKeyOf;
  /** 月の出力済み件数 */
  const outOf = (m: string) => JOURNAL_ROWS.filter((r) => `${monthOf(r)}月` === m && exported.has(rowKeyOf(r))).length;
  /** 出力済情報の削除：その月の出力済みを未出力に戻す（確認メモ #531。現行のシフト＋ダブルクリックの置き換え） */
  const clearOut = async (m: string) => {
    const n = outOf(m);
    const ok = await askConfirm({ title: '出力済情報の削除', message: <>{m}の出力済 <b>{n} 件</b>を、未出力に戻しますか？</>, okLabel: '未出力に戻す', danger: true });
    if (!ok) return;
    setExported((s) => { const x = new Set(s); JOURNAL_ROWS.forEach((r) => { if (`${monthOf(r)}月` === m) x.delete(rowKeyOf(r)); }); return x; });
    toast.show(`${m}の出力済 ${n} 件を未出力に戻しました`);
  };
  const rows = useMemo(() => JOURNAL_ROWS.filter((r) => (range ? inPeriod(r.date, range) : month == null || r.date.split('/')[0] === month) && k.filter(r)), [month, range, k]);
  // ページ送り（確認メモ #477）。条件を変えたら 1 ページ目に戻る
  const { rows: pageRows, pager } = usePager(rows, [kind, month, range]);
  // 初期状態は全て対象
  const isOn = (r: JournalRow) => !checked.has('off:' + rowKey(r));
  const toggle = (r: JournalRow) => setChecked((s) => { const n = new Set(s); const key = 'off:' + rowKey(r); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const setAll = (on: boolean) => setChecked((s) => { const n = new Set(s); rows.forEach((r) => (on ? n.delete('off:' + rowKey(r)) : n.add('off:' + rowKey(r)))); return n; });
  // 印刷（確認メモ #213）：「Excel出力」と「印刷」を 1 つにまとめた。流れはほかの帳票と同じ「出力先（基本条件つき）と詳細設定のタブ」
  //   （PrintSteps。確認事項「印刷の画面遷移の統一」）。
  //   この画面から出せるのは収入・支出調書（伺書）だけ。日記帳・伝票・振替伝票は選べない
  const [printOpen, setPrintOpen] = useState(false);
  const [dest, setDest] = useState<OutKind>('print');
  const [previewOpen, setPreviewOpen] = useState(false);
  const targets = rows.filter(isOn);
  const docTitle = `収入・支出調書（${k.label}）`;
  const monthText = range ? periodLabel(range) : month == null ? '令和8年度 全ての月' : month === '決' ? '令和8年度 決算月' : `令和${parseInt(month, 10) >= 4 ? 8 : 9}年 ${month}月`;
  const printData: TableData = { header: ['SeqNo', '日付', '伝票種別', '伝票番号', '借方科目', '貸方科目', '摘要', '金額'], rows: targets.map((r) => [r.seq, r.date, r.kind, r.no, r.kari, r.kashi, r.tekiyo, r.amount]) };
  const openPrint = () => {
    if (targets.length === 0) return toast.show('対象の伝票がありません');
    setPrintOpen(true);
  };
  const doOutput = () => {
    const msg = runExport({ kind: dest, title: docTitle, fileName: `収入支出調書_${k.label}`, meta: `${monthText}　対象 ${targets.length} 件`, ...printData });
    setExported((s) => { const n = new Set(s); targets.forEach((r) => n.add(rowKey(r))); return n; });
    setPrintOpen(false);
    toast.show(`${k.label} ${targets.length} 件を出力しました（出力済みにしました）。${msg}`);
  };

  const btn = (primary?: boolean): CSSProperties => ({ padding: '8px 16px', borderRadius: 8, border: primary ? 'none' : '1px solid #cfd8e0', background: primary ? accent : '#fff', color: primary ? '#fff' : '#5b6773', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer' });
  const input: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '7px 10px', border: '1px solid #cfd8e0', borderRadius: 7, fontSize: 14, fontFamily: 'inherit', outline: 'none' };
  // 旧「オプション」バッジ：標準機能になったため表示しない（確認メモ #56）
  const badge = null;

  return (
    <ReportShell
      variant={variant}
      accent={accent}
      title="収入・支出調書 印刷"
      badge={badge}
      tools={[{ label: '印刷', onClick: openPrint, icon: 'print', title: '収入・支出調書を印刷します' }, { label: '詳細設定', onClick: openDetail, icon: 'sliders', iconOnly: true, title: '対象科目・決裁印影・タイトル／メッセージ' }, { label: '未出力数', onClick: () => setCountOpen(true), icon: 'count', iconOnly: true, title: 'まだ印刷していない伝票の数（月別）' }]}
      // 伺の種類は一覧表のすぐ上のタブ（試算表の部の切替と同じ。← → キーでも切り替わる）
      parts={{ items: KINDS.map((x) => x.label), current: Math.max(0, KINDS.findIndex((x) => x.key === kind)), onChange: (i) => setKind(KINDS[i].key) }}
      controlsFull
      controls={
        <>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ ...SECTION_TAG, alignSelf: 'center' }} data-section="会計月">会計月</span>
              <FiscalMonthTabs current={month} accent={accent} onSelect={setMonth} withAll range={range} onRange={setRange} />
            </div>
            <div style={{ marginLeft: 'auto', padding: '8px 12px', background: '#fffbe6', border: '1px solid #f3e4a6', borderRadius: 8, fontSize: 14, color: '#0a7d6b', whiteSpace: 'pre-line', lineHeight: 1.5 }}>{k.rule}</div>
          </div>
        </>
      }
    >
      <ToastView msg={toast.msg} />
      <Pager pager={pager} accent={accent} position="top" />
      <ListScroll>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f79b2e' }}>
              {['対象', 'SeqNo／出力', '日', '伝票', '借方 ― 貸方 ／ 摘要', '金額'].map((h, i) => <th key={h} style={{ ...TH, background: '#f79b2e', color: '#fff', textAlign: i === 5 ? 'right' : 'left', width: i === 0 ? 50 : i === 1 ? 110 : i === 2 ? 70 : i === 3 ? 70 : i === 5 ? 130 : undefined }}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 40 }}>この条件に該当する伝票はありません。</td></tr>}
            {pageRows.map((r) => {
              const on = isOn(r);
              const done = exported.has(rowKey(r));
              return (
                <tr key={rowKey(r)} style={{ background: done ? '#f1f4f6' : on ? '#f0faf3' : 'transparent' }}>
                  <td style={{ ...TD, textAlign: 'center' }}><input type="checkbox" checked={on} onChange={() => toggle(r)} /></td>
                  <td style={TD}><div style={{ fontWeight: 700 }}>{r.seq}</div><div style={{ fontSize: 12, color: done ? '#1f7a52' : '#9aa5b1', fontWeight: done ? 700 : 500 }}>{done ? '出力済' : '未出力'}</div></td>
                  <td style={TD}><div style={{ fontSize: 12, color: '#9aa5b1' }}>{r.kind}</div><div>{r.date}</div></td>
                  <td style={TD}>{r.no}</td>
                  <td style={TD}><div style={{ display: 'flex', gap: 12 }}><span style={{ fontWeight: 500, minWidth: 180 }}>{r.kari}</span><span style={{ color: '#48565f' }}>{r.kashi}</span></div><div style={{ fontSize: 12, color: '#7a8794' }}>{r.tekiyo}</div></td>
                  <td style={{ ...NUM, fontWeight: 700 }}>{yen(r.amount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ListScroll>
      <Pager pager={pager} accent={accent} position="bottom" />
      <div style={{ display: 'flex', gap: 8, padding: '10px 22px 16px', borderTop: '1px solid #eef2f5' }}>
        <button type="button" className="btn-outline" onClick={() => setAll(true)} style={btn()}>全てON</button>
        <button type="button" className="btn-outline" onClick={() => setAll(false)} style={btn()}>全てOFF</button>
        <span style={{ marginLeft: 'auto', fontSize: 14, color: '#7a8794', alignSelf: 'center' }}>対象 <b style={{ color: '#22303c' }}>{rows.filter(isOn).length}</b> ／ {rows.length} 件</span>
      </div>

      {/* 印刷（確認メモ #213）：出力先（基本条件つき）と詳細設定のタブ */}
      <Modal open={printOpen} onClose={() => setPrintOpen(false)} width={700} title={<>収入・支出調書の印刷 <span style={{ fontSize: 14, color: '#7a8794', fontWeight: 500, marginLeft: 8 }}>{k.label}</span></>}>
        <div data-receipt-print>
          <PrintSteps
            accent={accent}
            detailSummary={`対象 ${targets.length} 件`}
            dest={dest}
            onDest={setDest}
            destNote={<div style={{ fontSize: 12, color: '#8290a0' }}>出力すると、対象の伝票を「出力済み」にします。プレビューでは出力済みになりません。</div>}
            onPreview={() => setPreviewOpen(true)}
            onRun={doOutput}
            onClose={() => setPrintOpen(false)}
            basic={<div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: '6px 12px', padding: '10px 14px', background: '#f6f8fa', borderRadius: 10, fontSize: 14 }}>
                <span style={{ color: '#7a8794' }}>印刷する帳票</span><b>{docTitle}</b>
                <span style={{ color: '#7a8794' }}>会計月</span><span>{monthText}</span>
                <span style={{ color: '#7a8794' }}>対象の伝票</span><span><b>{targets.length}</b> 件（一覧で「対象」にチェックした伝票）</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn-outline" onClick={openDetail} style={btn()}>対象科目などの詳細設定</button>
                <span style={{ fontSize: 12, color: '#8290a0' }}>伺書の対象科目・表題・捺印欄は、画面上部の「詳細設定」と同じ内容です。</span>
              </div>
              <div style={{ fontSize: 12, color: '#8290a0', lineHeight: 1.7 }}>この画面から印刷できるのは収入・支出調書（伺書）だけです。日記帳・伝票・振替伝票は、仕訳日記帳や伝票入力の画面にある「印刷」から印刷します。</div>
            </div>}
          />
        </div>
      </Modal>
      <PreviewModal open={previewOpen} onClose={() => setPreviewOpen(false)} title={docTitle} accent={accent} data={printData} />

      {/* 詳細設定 */}
      <Modal open={detailOpen} onClose={cancelDetail} width={1000} title="詳細設定">
        <div style={{ padding: '14px 22px 20px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>支出伺（振替伝票）対象科目</div>
              <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, maxHeight: 240, overflow: 'auto', padding: 6 }}>
                {SUBJECT_TREE.map((s) => (
                  <label key={s.name + s.level} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 6px', paddingLeft: 6 + s.level * 18, fontSize: 14, color: s.level === 0 ? '#7a8794' : '#22303c', cursor: 'pointer' }}>
                    <input type="checkbox" checked={subjects.has(s.name)} onChange={() => setSubjects((set) => { const n = new Set(set); n.has(s.name) ? n.delete(s.name) : n.add(s.name); return n; })} />{s.name}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>決裁　名称と印影の指定</div>
              <div style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {['左', '中', '右'].map((pos, i) => (
                  <div key={pos} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ width: 20, fontSize: 14 }}>{pos}</span>
                    <span style={{ width: 52, height: 52, border: '1px solid #cfd8e0', borderRadius: 6, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: '#c3ccd4', overflow: 'hidden', flex: 'none' }}>
                      {stamps[i] ? <img src={stamps[i] as string} alt="印影" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /> : '印影'}
                    </span>
                    <input className="field-input" value={signers[i]} onChange={(e) => setSigners(signers.map((s, k) => (k === i ? e.target.value : s)))} style={{ ...input, flex: 1 }} />
                    <button type="button" className="btn-outline" onClick={() => pickStamp(i)} style={btn()}>印影登録</button>
                    <button type="button" className="btn-outline" onClick={() => removeStamp(i)} style={{ ...btn(), color: stamps[i] ? '#c0392b' : '#c3ccd4' }}>印影削除</button>
                  </div>
                ))}
                <input ref={stampFile} type="file" accept="image/*" onChange={(e) => onStampFile(e.target.files?.[0])} style={{ display: 'none' }} />
                <div style={{ fontSize: 12, color: '#9aa5b1' }}>PNG／JPEG（背景透過推奨）・1MBまで。印影は伺書の決裁欄に印刷されます。</div>
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginTop: 18 }}>
            {KINDS.map((x) => (
              <div key={x.key} style={{ border: '1px solid #e2e8ee', borderRadius: 10, padding: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>{x.label}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '70px 1fr', gap: 6, alignItems: 'center', fontSize: 14 }}>
                  <span>タイトル</span><input className="field-input" value={titles[x.key].title} onChange={(e) => setTitles({ ...titles, [x.key]: { ...titles[x.key], title: e.target.value } })} style={input} />
                  <span>メッセージ</span><input className="field-input" value={titles[x.key].msg} onChange={(e) => setTitles({ ...titles, [x.key]: { ...titles[x.key], msg: e.target.value } })} style={input} />
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn-outline" onClick={() => { setTitles(TITLES); setSigners(['会計責任者', '出納責任者', '担 当 者']); setSubjects(new Set()); setStamps([null, null, null]); }} style={{ ...btn(), marginRight: 'auto' }}>リセット</button>
            {/* ボタンは キャンセル・登録 の順（確認メモ #518） */}
            <button type="button" onClick={cancelDetail} style={btn()} data-rp-detail-cancel>キャンセル</button>
            <button type="button" className="submit-btn" onClick={() => { setDetailOpen(false); toast.show('詳細設定を登録しました'); }} style={btn(true)} data-rp-detail-ok>登録</button>
          </div>
        </div>
      </Modal>

      {/* 未出力数 */}
      <Modal open={countOpen} onClose={() => setCountOpen(false)} width={520} title="未出力　仕訳数の確認">
        <div style={{ padding: '6px 20px 18px' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={TH}>月</th><th style={{ ...TH, textAlign: 'right' }}>仕訳数 合計</th><th style={{ ...TH, textAlign: 'right' }}>未出力 仕訳数</th><th style={{ ...TH, textAlign: 'right' }}>出力済 仕訳数</th><th style={{ ...TH, width: 60, textAlign: 'center' }}>操作</th></tr></thead>
            <tbody>
              {JOURNAL_COUNTS.map((r) => {
                const out = outOf(r.month);
                return <tr key={r.month} style={{ color: r.c[0] === 0 ? '#9aa5b1' : undefined }}><td style={TD}>{r.month === '決算' ? '決算月' : r.month}</td><td style={NUM}>{r.c[0]}</td><td style={NUM}>{Math.max(0, r.c[0] - out)}</td><td style={NUM}>{out}</td>
                  <td style={{ ...TD, padding: '3px 6px', textAlign: 'center' }}><IconButton icon="trash" label="出力済情報の削除" above size={30} disabled={out === 0} onClick={() => clearOut(r.month)} data-rp-clear-out={r.month} color={out === 0 ? '#c3ccd4' : '#c0392b'} style={{ margin: '0 auto', cursor: out === 0 ? 'default' : 'pointer' }} /></td></tr>;
              })}
            </tbody>
          </table>
          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}><button type="button" onClick={() => setCountOpen(false)} style={btn()}>閉じる</button></div>
        </div>
      </Modal>
    </ReportShell>
  );
}
