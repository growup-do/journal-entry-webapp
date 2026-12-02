// 仕訳辞書（提案E）：連続定型仕訳／自動按分仕訳／特殊金額の按分率／自動按分出力
//   マニュアル 5.3・5.4・7.6 に相当。テンプレートはセッションに保存し、伝票入力から呼び出す。

import { ListScroll } from './ListScroll';
import { useEffect, useState } from 'react';
import { ExportDialog, type ExportSpec } from './ExportDialog';
import { NUM, TD, TH } from './ReportShell';
import { ToastView, useToast } from './Toast';
import { Field, Notice, SettingsShell, Tabs, btn, input, numInput, toInt, yen, HelpTip, IconButton } from './ui';
import { ScreenPrintMenu } from './ScreenPrintMenu';
import { ACCOUNTS, SERVICES } from '../data';
import { allocate, allocationPages, setSession, shareText, specialRatesOf, splitSpecialAmount, templatePages, useSession, type AllocationTemplate, type JournalTemplate } from '../store/session';
import { AllocationWizardModal, TemplateWizardModal, blankAllocation, blankTemplate } from './TemplateWizards';

/* 自動按分出力（7.6）：科目ごとの区分別按分率（サンプル）。本番では設定ダイアログで科目単位に登録する */
interface AllocOutRow { himoku: string; kubun: string; name: string; rates: number[]; note: string }
const ALLOC_OUT_ROWS: AllocOutRow[] = [
  { himoku: '50', kubun: '001-01-01', name: '現金預金', rates: [20, 70, 10], note: '' },
  { himoku: '52', kubun: '002-01-01', name: '器具及び備品', rates: [0, 100, 0], note: '' },
  { himoku: '60', kubun: '001-02-01', name: '事業未払金', rates: [30, 60, 10], note: '' },
  { himoku: '70', kubun: '001-00-00', name: '基本金', rates: [0, 100, 0], note: '' },
];
const ALLOC_OUT_KINDS = ['貸借対照表の按分出力', '事業活動計算書の按分出力', '資金収支計算書の按分出力'];
const ALLOC_OUT_COLS = ['当年度末', '前年度末', '増減'];
/** 按分対象の金額（サンプル）。当年度末／前年度末を科目ごとに決めて按分率で区分に配分する */
const allocBase = (i: number) => [[9_630_000, 8_420_000], [1_800_000, 2_100_000], [400_000, 355_000], [25_800_000, 25_800_000]][i] ?? [0, 0];

export function TemplateJournalPage({ variant, accent }: { variant: 'form' | 'sheet'; accent: string }) {
  const s = useSession();
  // 帳票の印刷（自動按分出力）から開いたときは、指定のタブを開く（確認メモ #467）
  const [tab, setTab] = useState(() => { try { return sessionStorage.getItem('proto-open-tab:仕訳辞書') ?? '連続定型仕訳'; } catch { return '連続定型仕訳'; } });
  useEffect(() => { try { sessionStorage.removeItem('proto-open-tab:仕訳辞書'); } catch { /* なし */ } }, []);
  const toast = useToast();
  // 連続定型ウィザード
  const [wiz, setWiz] = useState<{ step: number; t: JournalTemplate } | null>(null);
  // 自動按分ウィザード
  const [awiz, setAwiz] = useState<{ step: number; t: AllocationTemplate } | null>(null);
  const [testAmount, setTestAmount] = useState('12000');
  // 自動按分出力の条件（出力種類・列・端数の加算区分・按分率・合計行）
  const [aoKind, setAoKind] = useState(ALLOC_OUT_KINDS[0]);
  const [aoCols, setAoCols] = useState<Set<string>>(new Set(['当年度末', '前年度末']));
  const [aoRound, setAoRound] = useState(SERVICES[1]);
  const [aoRows, setAoRows] = useState<AllocOutRow[]>(ALLOC_OUT_ROWS);
  const [aoTotal, setAoTotal] = useState(true);
  const [exp, setExp] = useState<ExportSpec | null>(null);
  // 特殊金額の按分率：科目ごとに各区分の按分率と端数の加算先区分を持つ（確認メモ #179）。1 行目の「共通」は、科目ごとの設定がない科目に使う
  const spDivs = s.specialRates.map((r) => r.division);
  const spByAccount = s.specialRatesByAccount ?? [];
  /** まだ按分率を設定していない科目（追加の候補） */
  const spFree = ACCOUNTS.flatMap((g) => g.items).filter((a) => !spByAccount.some((x) => x.account === a));
  const [spAdd, setSpAdd] = useState('');
  const [spCalcAccount, setSpCalcAccount] = useState('');
  const [spCalcAmount, setSpCalcAmount] = useState('10001');
  /** 表の行（account が空＝共通）。区分の並びは共通の按分率に合わせる */
  const spRows = [{ account: '', ...specialRatesOf(s, '') }, ...spByAccount.map((x) => ({ account: x.account, ...specialRatesOf(s, x.account) }))];
  const setSpRate = (account: string, division: string, rate: number) => {
    if (!account) { setSession({ specialRates: s.specialRates.map((x) => (x.division === division ? { ...x, rate } : x)) }); return; }
    setSession({ specialRatesByAccount: spByAccount.map((x) => (x.account === account ? { ...x, rates: spDivs.map((d) => ({ division: d, rate: d === division ? rate : x.rates.find((r) => r.division === d)?.rate ?? 0 })) } : x)) });
  };
  const setSpRoundTo = (account: string, roundTo: string) => {
    if (!account) { setSession({ specialRoundTo: roundTo }); return; }
    setSession({ specialRatesByAccount: spByAccount.map((x) => (x.account === account ? { ...x, roundTo } : x)) });
  };
  /** 科目を追加する（共通の按分率と端数の加算先を初期値にする） */
  const addSpAccount = () => {
    if (!spAdd) { toast.show('追加する科目を選んでください'); return; }
    setSession({ specialRatesByAccount: [...spByAccount, { account: spAdd, rates: s.specialRates.map((r) => ({ ...r })), roundTo: specialRatesOf(s, '').roundTo }] });
    toast.show(`「${spAdd}」の按分率を追加しました（共通の按分率を初期値にしています）`);
    setSpAdd('');
  };
  const removeSpAccount = (account: string) => {
    if (!confirm(`「${account}」の按分率を削除しますか？（削除後は共通の按分率を使います）`)) return;
    setSession({ specialRatesByAccount: spByAccount.filter((x) => x.account !== account) });
    if (spCalcAccount === account) setSpCalcAccount('');
  };
  const spCalc = specialRatesOf(s, spCalcAccount);
  const aoServices = SERVICES.slice(0, 3);
  // 出力（CSV）：科目 × 区分 × 列（当年度末／前年度末／増減）を按分率で配分した金額。端数は「端数の加算区分」に寄せる
  const exportAlloc = () => {
    const cols = ALLOC_OUT_COLS.filter((c) => aoCols.has(c));
    if (!cols.length) return toast.show('出力する列を1つ以上選んでください');
    const header = ['費目', '区分コード', '科目名', '区分', ...cols, '備考'];
    const rows: (string | number)[][] = [];
    const totals = cols.map(() => 0);
    aoRows.forEach((r, i) => {
      const [cur, prev] = allocBase(i);
      const roundIdx = Math.max(0, aoServices.indexOf(aoRound));
      const split = (amount: number) => { const parts = r.rates.map((p) => Math.floor((amount * p) / 100)); parts[roundIdx] += amount - parts.reduce((a, b) => a + b, 0); return parts; };
      const byCol = cols.map((c) => split(c === '当年度末' ? cur : c === '前年度末' ? prev : cur - prev));
      aoServices.forEach((sv, k) => { if (r.rates[k] === 0) return; rows.push([r.himoku, r.kubun, r.name, sv, ...byCol.map((p) => p[k]), r.note]); });
      byCol.forEach((p, ci) => { totals[ci] += p.reduce((a, b) => a + b, 0); });
    });
    if (aoTotal) rows.push(['', '', '合計', '', ...totals, '']);
    setExp({ kind: 'csv', title: '自動按分出力', fileName: `自動按分出力_${aoKind.replace('の按分出力', '')}`, meta: `${aoKind}　端数：${aoRound}`, header, rows });
  };


  return (
    <SettingsShell variant={variant} title="仕訳辞書" actions={
      tab === '連続定型仕訳' ? <button type="button" className="submit-btn" onClick={() => setWiz({ step: 0, t: blankTemplate() })} style={btn(accent, true)}>＋ 追加</button>
        : tab === '自動按分仕訳' ? <button type="button" className="submit-btn" onClick={() => setAwiz({ step: 0, t: blankAllocation() })} style={btn(accent, true)}>＋ 追加</button>
          : tab === '自動按分出力' ? <><ScreenPrintMenu page="仕訳辞書" accent={accent} /><button type="button" className="submit-btn" onClick={exportAlloc} style={btn(accent, true)}>出力（CSV）</button></>
            : <button type="button" className="submit-btn" onClick={() => toast.show('按分率を保存しました')} style={btn(accent, true)}>保存</button>
    }>
      <ToastView msg={toast.msg} />
      <Tabs items={['連続定型仕訳', '自動按分仕訳', '特殊金額の按分率', '自動按分出力']} current={tab} onChange={setTab} accent={accent} />

      {tab === '連続定型仕訳' && (
        <div style={{ padding: 22 }}>
          <Notice>伝票入力の「連続定型」で呼び出し、日付・金額を入れて登録します。1 つの定型に複数のページ（1 ページ＝伝票 1 枚）を持てて、伝票画面ではページごとに有効・無効を切り替えます。</Notice>
          <ListScroll>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
              <thead><tr><th style={TH}>名称</th><th style={{ ...TH, width: 110 }}>伝票の形式</th><th style={TH}>内容</th><th style={{ ...TH, width: 80, textAlign: 'right' }}>ページ</th><th style={{ ...TH, width: 110, textAlign: 'center' }}>操作</th></tr></thead>
              <tbody>
                {s.templates.map((t) => (
                  <tr key={t.id}>
                    <td style={{ ...TD, fontWeight: 700 }}>{t.name}</td><td style={TD}>{t.form}</td>
                    <td style={{ ...TD, fontSize: 14, color: '#5b6773' }}>{templatePages(t).map((p, k) => <div key={k} style={{ opacity: p.enabled === false ? 0.55 : 1 }}><span style={{ display: 'inline-block', minWidth: 30, fontSize: 12, color: '#8290a0' }}>{k + 1}.</span>{p.lines.map((l) => `${l.tekiyo || l.kari}${l.amount ? ` ${yen(Number(l.amount))}` : ''}`).join('、') || '（行なし）'}{p.enabled === false && <span style={{ marginLeft: 6, fontSize: 12, color: '#8290a0' }}>無効</span>}</div>)}</td>
                    <td style={NUM}>{templatePages(t).length}</td>
                    <td style={{ ...TD, textAlign: 'center' }}><div style={{ display: 'inline-flex', gap: 6 }}><IconButton icon="edit" label="訂正" above size={30} onClick={() => setWiz({ step: 2, t: JSON.parse(JSON.stringify(t)) })} color="#3d4a57" /><IconButton icon="trash" label="削除" above size={30} onClick={() => { if (confirm(`「${t.name}」を削除しますか？`)) setSession({ templates: s.templates.filter((x) => x.id !== t.id) }); }} color="#c0392b" /></div></td>
                  </tr>
                ))}
                {s.templates.length === 0 && <tr><td colSpan={5} style={{ ...TD, textAlign: 'center', color: '#9aa5b1', padding: 30 }}>定型仕訳がありません。</td></tr>}
              </tbody>
            </table>
          </ListScroll>
        </div>
      )}

      {tab === '自動按分仕訳' && (
        <div style={{ padding: 22 }}>
          <Notice>水道代・ガス代などを、あらかじめ設定した比率で複数の区分（事務費／事業費など）の伝票に分けて登録します。伝票入力の「自動按分」で総金額と日付を入れると、1回の操作で複数枚の伝票を登録できます。</Notice>
          <ListScroll>
            <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
              <thead><tr><th style={TH}>名称</th><th style={{ ...TH, width: 90 }}>形式</th><th style={TH}>伝票（区分：按分率）</th><th style={{ ...TH, width: 90 }}>端数処理</th><th style={{ ...TH, width: 110, textAlign: 'center' }}>操作</th></tr></thead>
              <tbody>
                {s.allocations.map((a) => (
                  <tr key={a.id}>
                    <td style={{ ...TD, fontWeight: 700 }}>{a.name}</td><td style={TD}>{a.form}</td>
                    <td style={{ ...TD, fontSize: 14, color: '#5b6773' }}>{allocationPages(a).map((p, k) => <span key={k} style={{ display: 'inline-block', marginRight: 12 }}><b style={{ color: '#22303c' }}>{k + 1}枚目</b> {p.division}：{p.entries.map((e) => `${shareText(e.share)}${e.kashiShare ? `／貸方 ${shareText(e.kashiShare)}` : ''}（${e.kari || e.kashi}）`).join('、')}</span>)}</td>
                    <td style={TD}>{a.rounding}</td>
                    <td style={{ ...TD, textAlign: 'center' }}><div style={{ display: 'inline-flex', gap: 6 }}><IconButton icon="edit" label="訂正" above size={30} onClick={() => setAwiz({ step: 3, t: JSON.parse(JSON.stringify(a)) })} color="#3d4a57" /><IconButton icon="trash" label="削除" above size={30} onClick={() => { if (confirm(`「${a.name}」を削除しますか？`)) setSession({ allocations: s.allocations.filter((x) => x.id !== a.id) }); }} color="#c0392b" /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ListScroll>
          <div style={{ marginTop: 16, display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: '#5b6773' }}>
            <span>計算例：</span><input className="field-input" value={yen(toInt(testAmount))} onChange={(e) => setTestAmount(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" style={{ ...numInput, width: 120, padding: '5px 8px' }} /><span>円を「{s.allocations[0]?.name}」で按分 →</span>
            {s.allocations[0] && allocate(s.allocations[0], toInt(testAmount)).map((v, i) => <span key={i} style={{ padding: '3px 8px', background: '#eef2f6', borderRadius: 6 }}>{i + 1}枚目 {v.division.split(' ')[1]} {yen(v.rows.reduce((a, r) => a + (r.kari ? r.amount : 0), 0))}</span>)}
          </div>
        </div>
      )}

      {tab === '特殊金額の按分率' && (
        <div style={{ padding: 22, maxWidth: 1100, display: 'grid', gap: 12 }}>
          <Notice>配下に伝票入力区分を含む集合区分で起動したとき、金額の先頭に「＋」を付けて入力すると【特殊金額入力】が開き、ここで設定した按分率を初期値として区分別の金額を入力できます（合計100%）。按分率は<b>科目ごと</b>に設定でき、設定のない科目には「共通」の按分率を使います。按分で出た端数（区分ごとに円未満を切り捨てた残り）は「端数の加算先区分」に加算します。</Notice>
          <ListScroll>
            <table data-special-rates style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={TH}>科目</th>{spDivs.map((d) => <th key={d} style={{ ...TH, width: 130, textAlign: 'right' }}>{d}（%）</th>)}<th style={{ ...TH, width: 80, textAlign: 'right' }}>合計</th><th style={{ ...TH, width: 190 }}>端数の加算先区分</th><th style={{ ...TH, width: 80, textAlign: 'center' }}>操作</th></tr></thead>
              <tbody>
                {spRows.map((row) => {
                  const sum = row.rates.reduce((a, r) => a + r.rate, 0);
                  const name = row.account || '共通';
                  return (
                    <tr key={name} data-special-rate-row={name} style={{ background: row.account ? undefined : '#f8fafc' }}>
                      <td style={{ ...TD, fontWeight: 700 }}>{row.account || '共通'}</td>
                      {row.rates.map((r) => <td key={r.division} style={NUM}><input className="field-input ring" value={String(r.rate)} onChange={(e) => setSpRate(row.account, r.division, Math.max(0, Math.min(100, toInt(e.target.value))))} inputMode="numeric" aria-label={`${name}の${r.division}の按分率`} style={{ ...numInput, width: 80, padding: '4px 8px' }} /></td>)}
                      <td style={{ ...NUM, fontWeight: 700, color: sum === 100 ? '#1f7a52' : '#c0392b' }}>{sum}%</td>
                      <td style={TD}><select value={row.roundTo} onChange={(e) => setSpRoundTo(row.account, e.target.value)} aria-label={`${name}の端数の加算先区分`} style={{ ...input, padding: '4px 8px' }}>{spDivs.map((d) => <option key={d}>{d}</option>)}</select></td>
                      <td style={{ ...TD, textAlign: 'center' }}>{row.account && <IconButton icon="trash" label="削除" above size={30} onClick={() => removeSpAccount(row.account)} color="#c0392b" />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ListScroll>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <select value={spAdd} onChange={(e) => setSpAdd(e.target.value)} aria-label="按分率を設定する科目" style={{ ...input, width: 260, padding: '6px 8px' }}><option value="">科目を選択</option>{spFree.map((a) => <option key={a}>{a}</option>)}</select>
            <button type="button" className="btn-outline" data-special-rate-add onClick={addSpAccount} style={btn(accent, false, true)}>＋ 科目を追加</button>
            <HelpTip text="追加した科目は、共通の按分率を初期値にして設定できます" />
          </div>
          {spRows.some((row) => row.rates.reduce((a, r) => a + r.rate, 0) !== 100) && <Notice tone="warn">按分率の合計が100%になっていない行があります（赤字）。合計が100%になるよう設定してください。</Notice>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: '#5b6773', flexWrap: 'wrap' }}>
            <span>計算例：</span><input className="field-input" value={yen(toInt(spCalcAmount))} onChange={(e) => setSpCalcAmount(e.target.value.replace(/[^0-9]/g, ''))} inputMode="numeric" aria-label="計算例の金額" style={{ ...numInput, width: 120, padding: '5px 8px' }} /><span>円を</span>
            <select value={spCalcAccount} onChange={(e) => setSpCalcAccount(e.target.value)} aria-label="計算例の科目" style={{ ...input, width: 220, padding: '5px 8px' }}><option value="">共通</option>{spByAccount.map((x) => <option key={x.account}>{x.account}</option>)}</select>
            <span>の按分率で按分 →</span>
            {splitSpecialAmount(s, spCalcAccount, toInt(spCalcAmount)).map((r) => <span key={r.division} style={{ padding: '3px 8px', background: r.division === spCalc.roundTo ? '#fff7e6' : '#eef2f6', borderRadius: 6 }}>{r.division.split(' ')[1]} {yen(r.amount)}</span>)}
            <span style={{ fontSize: 12, color: '#8290a0' }}>端数は「{spCalc.roundTo}」に加算</span>
          </div>
        </div>
      )}

      {tab === '自動按分出力' && (
        <div style={{ padding: 22, display: 'grid', gap: 12, maxWidth: 820 }}>
          <Notice>科目ごとに任意の区分間で金額を按分した額を、エクセル互換ファイル（CSV）として出力します（義務となる備付書類向け。摘要も出力）。</Notice>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
            <Field label="出力種類"><select style={input} value={aoKind} onChange={(e) => setAoKind(e.target.value)}>{ALLOC_OUT_KINDS.map((o) => <option key={o}>{o}</option>)}</select></Field>
            <Field label="出力する列"><div style={{ display: 'flex', gap: 10, fontSize: 14, paddingTop: 8 }}>{ALLOC_OUT_COLS.map((o) => <label key={o} style={{ display: 'flex', gap: 4 }}><input type="checkbox" checked={aoCols.has(o)} onChange={() => setAoCols((c) => { const n = new Set(c); if (n.has(o)) n.delete(o); else n.add(o); return n; })} />{o}</label>)}</div></Field>
            <Field label="端数の加算区分"><select style={input} value={aoRound} onChange={(e) => setAoRound(e.target.value)}>{aoServices.map((o) => <option key={o}>{o}</option>)}</select></Field>
          </div>
          <ListScroll>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ ...TH, width: 70 }}>費目</th><th style={{ ...TH, width: 110 }}>区分コード</th><th style={TH}>科目名</th>{aoServices.map((sv) => <th key={sv} style={{ ...TH, textAlign: 'right', width: 90 }}>{sv.split(' ')[1]}</th>)}<th style={{ ...TH, width: 160 }}>備考</th></tr></thead>
              <tbody>{aoRows.map((r, ri) => <tr key={r.kubun}><td style={TD}>{r.himoku}</td><td style={{ ...TD, fontVariantNumeric: 'tabular-nums' }}>{r.kubun}</td><td style={TD}>{r.name}</td>{r.rates.map((rate, i) => <td key={i} style={{ ...NUM, color: r.rates.reduce((a, b) => a + b, 0) === 100 ? undefined : '#c0392b' }}><input className="field-input" value={String(rate)} onChange={(e) => setAoRows((rs) => rs.map((x, k) => (k === ri ? { ...x, rates: x.rates.map((v, j) => (j === i ? toInt(e.target.value) : v)) } : x)))} inputMode="numeric" style={{ ...numInput, width: 60, padding: '3px 6px', fontSize: 14 }} />%</td>)}<td style={TD}><input className="field-input" value={r.note} onChange={(e) => setAoRows((rs) => rs.map((x, k) => (k === ri ? { ...x, note: e.target.value } : x)))} placeholder="編集" style={{ ...input, padding: '3px 6px', fontSize: 14 }} /></td></tr>)}</tbody>
            </table>
          </ListScroll>
          <label style={{ fontSize: 14, display: 'flex', gap: 6 }}><input type="checkbox" checked={aoTotal} onChange={() => setAoTotal((v) => !v)} />合計値を印刷</label>
          {aoRows.some((r) => r.rates.reduce((a, b) => a + b, 0) !== 100) && <Notice tone="warn">按分率の合計が100%になっていない科目があります（赤字）。出力時は入力した率のまま按分し、端数は「端数の加算区分」に加算します。</Notice>}
        </div>
      )}

      <ExportDialog spec={exp} onClose={() => setExp(null)} accent={accent} />
      <TemplateWizardModal wiz={wiz} setWiz={setWiz} accent={accent} />
      <AllocationWizardModal awiz={awiz} setAwiz={setAwiz} accent={accent} />
    </SettingsShell>
  );
}
