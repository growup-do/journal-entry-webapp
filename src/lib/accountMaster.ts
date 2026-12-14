// 科目マスターのデータ（項目・科目・コードの決まり）と、下の編集メニューで扱う編集内容（Draft）。確認メモ #574
//   画面は AccountSettingsPage、一覧は AccountMasterTable、編集メニューは AccountEditPanel。

import { ACCOUNT_META, accountMatches, toKatakana, type AccountMeta } from './accounts';
import { ACCOUNTS } from '../data';

export const HIMOKU_BS = [[1, 'サービス活動収益計 (1)'], [2, 'サービス活動費用計 (2)'], [3, 'サービス活動増減差額 (3)=(1)-(2)'], [4, 'サービス活動外収益計 (4)'], [5, 'サービス活動外費用計 (5)'], [7, '経常増減差額 (7)=(3)+(6)'], [8, '特別収益計 (8)'], [9, '特別費用計 (9)'], [11, '当期活動増減差額 (11)'], [50, '流動資産'], [51, '基本財産'], [52, 'その他の固定資産'], [60, '流動負債'], [61, '固定負債'], [70, '基本金'], [71, '国庫補助金等特別積立金'], [72, 'その他の積立金'], [80, '次期繰越活動増減差額']] as const;
export const HIMOKU_FUND = [[1, '事業活動収入計 (1)'], [2, '事業活動支出計 (2)'], [3, '事業活動資金収支差額 (3)'], [4, '施設整備等収入計 (4)'], [5, '施設整備等支出計 (5)'], [7, 'その他の活動収入計 (7)'], [8, 'その他の活動支出計 (8)'], [10, '予備費支出 (10)'], [11, '当期資金収支差額合計 (11)'], [12, '前期末支払資金残高 (12)'], [13, '当期末支払資金残高 (11)+(12)']] as const;

export type Cls = AccountMeta['cls'];
/** 項目（集計上の見出し）。top＝大項目、name＝中項目。科目のコードはこの項目から自動設定する */
export interface GroupDef { name: string; top: string; cls: Cls; himoku: string; fundHimoku: string; prefix: string; fixed?: boolean; /** 以下は項目の編集で設定する内容（確認メモ #83）。未設定なら name／自動のコードを使う */ printName?: string; dispName?: string; kana?: string; kubun?: string; /** 画面から追加した項目 */ custom?: boolean; /** 親の項目（自分で作成した項目の下に作ったとき。確認メモ #357） */ parent?: string }
export const GROUPS: GroupDef[] = [
  { name: '現金及び預金', top: '流動資産', cls: '現預金', himoku: '50', fundHimoku: '', prefix: '11' },
  { name: '事業未収金', top: '流動資産', cls: '資産', himoku: '50', fundHimoku: '', prefix: '12' },
  { name: 'その他の流動資産', top: '流動資産', cls: '資産', himoku: '50', fundHimoku: '', prefix: '13' },
  { name: '基本財産', top: '固定資産', cls: '資産', himoku: '51', fundHimoku: '', prefix: '15', fixed: true },
  { name: 'その他の固定資産', top: '固定資産', cls: '資産', himoku: '52', fundHimoku: '', prefix: '16', fixed: true },
  { name: '流動負債', top: '負債', cls: '負債', himoku: '60', fundHimoku: '', prefix: '21' },
  { name: '固定負債', top: '負債', cls: '負債', himoku: '61', fundHimoku: '', prefix: '22' },
  { name: '事業収益', top: 'サービス活動収益', cls: '収益', himoku: '1', fundHimoku: '1', prefix: '41' },
  { name: '保育事業収益', top: 'サービス活動収益', cls: '収益', himoku: '1', fundHimoku: '1', prefix: '42' },
  { name: '人件費', top: 'サービス活動費用', cls: '費用', himoku: '2', fundHimoku: '2', prefix: '51' },
  { name: '事業費', top: 'サービス活動費用', cls: '費用', himoku: '2', fundHimoku: '2', prefix: '52' },
  { name: '事務費', top: 'サービス活動費用', cls: '費用', himoku: '2', fundHimoku: '2', prefix: '53' },
  { name: '減価償却費等', top: 'サービス活動費用', cls: '費用', himoku: '2', fundHimoku: '', prefix: '54' },
  { name: 'サービス活動外収益', top: 'サービス活動外増減', cls: '収益', himoku: '4', fundHimoku: '1', prefix: '43' },
  { name: 'サービス活動外費用', top: 'サービス活動外増減', cls: '費用', himoku: '5', fundHimoku: '2', prefix: '55' },
];
export const groupDef = (g: string) => GROUPS.find((x) => x.name === g) ?? GROUPS[0];
export const groupIdx = (g: string) => GROUPS.findIndex((x) => x.name === g);
/** 区分コード（3-2-2-2-2 桁）：表示コードの上2桁＝項目、下2桁＝項目内の連番 */
export const kubunOf = (code: string) => `${code.slice(0, 2).padEnd(2, '0')}0-${code.slice(2, 4).padEnd(2, '0')}-00-00-00`;
export const headKubun = (g: GroupDef) => g.kubun ?? `${g.prefix}0-00-00-00-00`;
/** 項目の表示名（表示用科目名称。未設定なら項目名） */
export const gLabel = (g: GroupDef) => g.dispName || g.name;
/** 大項目（項目の親）の一覧 */
export const topsOf = () => GROUPS.map((g) => g.top).filter((t, i, a) => a.indexOf(t) === i);
/** 項目の深さ（自分で作成した項目の下に作った項目は 1 段ずつ深くなる） */
export const depthOf = (g: GroupDef): number => { let d = 0; let p = g.parent; while (p && d < 8) { d++; p = GROUPS.find((x) => x.name === p)?.parent; } return d; };
/** 配下の項目（子・孫）か */
export const isUnder = (g: GroupDef, anc: string): boolean => { let p = g.parent; let n = 0; while (p && n < 8) { if (p === anc) return true; p = GROUPS.find((x) => x.name === p)?.parent; n++; } return false; };
/** 項目を追加の「所属する項目（親）」の選択肢：大項目と、自分で作成した項目（確認メモ #357）。値は大項目＝名前、作成した項目＝'#'＋名前 */
export const parentOptions = () => topsOf().flatMap((t) => [{ value: t, label: t }, ...GROUPS.filter((g) => g.top === t && g.custom).map((g) => ({ value: '#' + g.name, label: `${t} ＞ ${'　'.repeat(depthOf(g))}${gLabel(g)}（作成した項目）` }))]);

/** 社会福祉法人会計基準の標準科目（サンプル）。「科目を追加」でチェックして一覧へ追加する */
export interface StdItem { name: string; kana: string; group: string; desc: string; noFund?: boolean }
export const STD: StdItem[] = [
  { group: 'その他の流動資産', name: '有価証券', kana: 'ユウカショウケン', desc: '一時的に保有する国債・地方債・株式などの有価証券。' },
  { group: 'その他の流動資産', name: '貯蔵品', kana: 'チョゾウヒン', desc: '未使用の消耗品・給食用材料などの期末在庫。' },
  { group: 'その他の流動資産', name: '前払金', kana: 'マエバライキン', desc: '物品の購入代金やサービスの対価を前もって支払った金額。' },
  { group: 'その他の流動資産', name: '前払費用', kana: 'マエバライヒヨウ', desc: '保険料・賃借料など、翌期以降の期間に対応する支払済みの費用。' },
  { group: 'その他の流動資産', name: '短期貸付金', kana: 'タンキカシツケキン', desc: '貸借対照表日の翌日から1年以内に回収期限が到来する貸付金。' },
  { group: 'その他の流動資産', name: '1年以内回収予定長期貸付金', kana: 'イチネンイナイカイシュウヨテイチョウキカシツケキン', desc: '長期貸付金のうち、1年以内に回収期限が到来する部分（1年基準）。' },
  { group: '基本財産', name: '土地', kana: 'トチ', desc: '基本財産に帰属する土地。減価償却は行いません。' },
  { group: '基本財産', name: '建物', kana: 'タテモノ', desc: '基本財産に帰属する建物及び建物付属設備。' },
  { group: 'その他の固定資産', name: '構築物', kana: 'コウチクブツ', desc: '建物以外の土地に固着している建造物（門・塀・遊具の基礎など）。' },
  { group: 'その他の固定資産', name: '車輌運搬具', kana: 'シャリョウウンパング', desc: '送迎用バス・乗用車などの車輌。' },
  { group: 'その他の固定資産', name: '器具及び備品', kana: 'キグオヨビビヒン', desc: '耐用年数1年以上かつ一定金額以上の器具・備品。減価償却の対象です。' },
  { group: 'その他の固定資産', name: 'ソフトウェア', kana: 'ソフトウェア', desc: 'コンピュータソフトウェアの購入・制作費用（無形固定資産）。' },
  { group: 'その他の固定資産', name: '長期貸付金', kana: 'チョウキカシツケキン', desc: '回収期限が1年を超えて到来する貸付金。' },
  { group: 'その他の固定資産', name: '退職給付引当資産', kana: 'タイショクキュウフヒキアテシサン', desc: '退職金の支払いに充てるために積み立てた預金等。' },
  { group: '流動負債', name: '事業未払金', kana: 'ジギョウミバライキン', desc: '事業活動に伴う費用等の未払い債務。' },
  { group: '流動負債', name: 'その他の未払金', kana: 'ソノタノミバライキン', desc: '固定資産の購入など、事業未払金以外の未払い債務。' },
  { group: '流動負債', name: '預り金', kana: 'アズカリキン', desc: '職員以外の者からの一時的な預り金。' },
  { group: '流動負債', name: '職員預り金', kana: 'ショクインアズカリキン', desc: '源泉所得税・社会保険料など、職員に関する一時的な預り金。' },
  { group: '流動負債', name: '1年以内返済予定設備資金借入金', kana: 'イチネンイナイヘンサイヨテイセツビシキンカリイレキン', desc: '設備資金借入金のうち、1年以内に支払期限が到来する部分（1年基準）。' },
  { group: '流動負債', name: '賞与引当金', kana: 'ショウヨヒキアテキン', desc: '翌期に支給する職員賞与のうち、当期の負担に属する見積額。' },
  { group: '固定負債', name: '設備資金借入金', kana: 'セツビシキンカリイレキン', desc: '施設設備等に係る外部からの長期借入金。' },
  { group: '固定負債', name: '長期運営資金借入金', kana: 'チョウキウンエイシキンカリイレキン', desc: '経常経費に係る外部からの長期借入金。' },
  { group: '固定負債', name: '退職給付引当金', kana: 'タイショクキュウフヒキアテキン', desc: '将来支給する退職金のうち、当期末までの負担に属する金額。' },
  { group: '保育事業収益', name: '施設型給付費収益', kana: 'シセツガタキュウフヒシュウエキ', desc: '施設型給付費の代理受領分。' },
  { group: '保育事業収益', name: '利用者等利用料収益', kana: 'リヨウシャトウリヨウリョウシュウエキ', desc: '実費徴収・特定負担額など、利用者等から受け取る利用料。' },
  { group: '保育事業収益', name: '私的契約利用料収益', kana: 'シテキケイヤクリヨウリョウシュウエキ', desc: '保育所等における私的契約に基づく利用料収益。' },
  { group: '人件費', name: '役員報酬', kana: 'ヤクインホウシュウ', desc: '役員（評議員を含む）に支払う報酬・諸手当。' },
  { group: '人件費', name: '職員賞与', kana: 'ショクインショウヨ', desc: '常勤職員に支払う賞与。' },
  { group: '人件費', name: '非常勤職員給与', kana: 'ヒジョウキンショクインキュウヨ', desc: '非常勤職員に支払う俸給・諸手当及び賞与。' },
  { group: '人件費', name: '退職給付費用', kana: 'タイショクキュウフヒヨウ', desc: '退職共済制度の掛金や退職給付引当金の繰入額など。' },
  { group: '事業費', name: '保健衛生費', kana: 'ホケンエイセイヒ', desc: '利用者の健康診断、施設内の消毒等に要する費用。' },
  { group: '事業費', name: '被服費', kana: 'ヒフクヒ', desc: '利用者の衣類・寝具等の購入に要する費用。' },
  { group: '事業費', name: '教養娯楽費', kana: 'キョウヨウゴラクヒ', desc: '行事・レクリエーション等、利用者の教養娯楽に要する費用。' },
  { group: '事業費', name: '車輌費', kana: 'シャリョウヒ', desc: '送迎用車輌等の燃料費・車検等の費用（事業）。' },
  { group: '事務費', name: '福利厚生費', kana: 'フクリコウセイヒ', desc: '役員・職員の健康診断、慶弔、福利厚生のための費用。' },
  { group: '事務費', name: '旅費交通費', kana: 'リョヒコウツウヒ', desc: '業務に係る役員・職員の出張旅費及び交通費。' },
  { group: '事務費', name: '研修研究費', kana: 'ケンシュウケンキュウヒ', desc: '役員・職員の研修・研究に要する費用。' },
  { group: '事務費', name: '事務消耗品費', kana: 'ジムショウモウヒンヒ', desc: '事務用の消耗品・器具什器のうち固定資産に該当しないもの。' },
  { group: '事務費', name: '修繕費', kana: 'シュウゼンヒ', desc: '建物・器具及び備品等の修繕・保守に要する費用。' },
  { group: '事務費', name: '業務委託費', kana: 'ギョウムイタクヒ', desc: '清掃・警備・会計処理など、業務の一部を外部に委託する費用。' },
  { group: '事務費', name: '手数料', kana: 'テスウリョウ', desc: '振込手数料など、役務提供に係る手数料。' },
  { group: '事務費', name: '保険料', kana: 'ホケンリョウ', desc: '火災保険・自動車保険・賠償責任保険等の保険料。' },
  { group: '事務費', name: '租税公課', kana: 'ソゼイコウカ', desc: '消費税・固定資産税・印紙税・自動車税等。' },
  { group: '減価償却費等', name: '減価償却費', kana: 'ゲンカショウキャクヒ', desc: '固定資産の減価償却の額。資金収支とは無関係の科目です。', noFund: true },
  { group: '減価償却費等', name: '国庫補助金等特別積立金取崩額', kana: 'コッコホジョキントウトクベツツミタテキントリクズシガク', desc: '減価償却等に対応して取り崩す国庫補助金等特別積立金の額（費用の控除項目）。', noFund: true },
  { group: 'サービス活動外収益', name: '借入金利息補助金収益', kana: 'カリイレキンリソクホジョキンシュウエキ', desc: '借入金利息に係る地方公共団体等からの補助金。' },
  { group: 'サービス活動外収益', name: '受取利息配当金収益', kana: 'ウケトリリソクハイトウキンシュウエキ', desc: '預貯金・有価証券等の利息及び配当金。' },
  { group: 'サービス活動外費用', name: '支払利息', kana: 'シハライリソク', desc: '設備資金借入金・長期運営資金借入金等の利息。' },
];

/** 既存科目の説明（サンプル） */
export const DESC: Record<string, string> = {
  現金: '手許にある現金。小口現金出納帳と連動します。', '普通預金（保育園）': '保育園拠点の普通預金口座。預金出納帳の対象です。', '当座預金（保育園）': '保育園拠点の当座預金口座。', 小口現金: '日常の少額の支払いに充てるための現金。',
  事業未収金: '事業収益に対する未収入金（委託費・補助金など）。', 未収金: '事業収益以外の未収入金。', 立替金: '一時的に立替払いをした金額。', 仮払金: '処理すべき科目や金額が確定しない場合の支出額を一時的に処理する科目。',
  保育材料費: '保育に必要な文具材料・絵本・玩具等の購入費用。', 給食費: '食材及び食品の費用。', '水道光熱費（事業）': '利用者に直接必要な電気・ガス・水道等の費用。', 通信運搬費: '電話・郵便・インターネット接続料等。', '賃借料（事業）': '利用者が使用する器具及び備品のリース料・レンタル料。', 印刷製本費: '事務に必要な書類・諸用紙・関係資料の印刷及び製本の費用。', 消耗品費: '事務用品以外の消耗品で固定資産に該当しないもの。',
  職員俸給: '常勤職員に支払う俸給（本俸）。', 法定福利費: '法令に基づいて法人が負担する健康保険料・厚生年金保険料・雇用保険料等。', 特殊業務手当: '特殊な業務に従事する職員に支払う手当。', 扶養手当: '扶養親族のある職員に支払う手当。', 時間外手当: '所定時間外の勤務に対して支払う手当。', 通勤手当: '通勤に要する費用として支払う手当。', その他手当: '上記に該当しない諸手当。',
  委託費収益: '保育所運営に係る市区町村からの委託費。', その他の利用料収益: '利用者からの利用料（委託費・補助金以外）。', '現金（収入）': '収入を現金で受け取った場合に使う科目。', 受託事業収益: '地方公共団体から委託された事業に係る収益。', 補助金収益: '保育事業に対する地方公共団体等からの補助金。',
};

export const B_OPTS = ['0：科目特性無し', '1：現金科目（小口現金連動）', '2：預金科目', '7：予算にのみ使用する科目', '8：前年度繰越額', '9：当年度繰越額'];
export const E_OPTS = ['0：両加算', '1：借方加算＆貸方減算', '2：借方減算＆貸方加算', '3：資金収支と無関係（減価償却費など）', '4：資金科目（流動資産・流動負債）'];
export const INTERNAL_OPTS = ['0：通常の勘定科目', '1：事業区分間の取引', '2：拠点区分間の取引', '3：サービス区分間の取引', '4：小サービス区分間の取引'];
export const F_OPTS = ['0：指定なし', '1：保育事業', '2：子育て支援'];
export const MEISAI_OPTS = ['', '借入金明細書', '基本財産及びその他の固定資産（有形・無形固定資産）の明細書', '引当金明細書', '補助金事業等収益明細書', '積立金・積立資産明細書', '事業区分間及び拠点区分間繰入金明細書'];
/** 施設（拠点）ごとの表示名を設定できる拠点（サンプル） */
export const SITES = ['本部', 'みどり保育園', 'わかば保育園', '子育て支援センター'];
/** まとめて設定の入力値（''＝変更しない） */
export const EMPTY_BULK = { color: '', depr: '', oneYear: '', meisai: '', internal: '' };
export const COLOR_PRESETS: { label: string; fg: string; bg: string }[] = [{ label: '赤字', fg: '#c0392b', bg: '#ffffff' }, { label: '青字', fg: '#2c5f9e', bg: '#ffffff' }, { label: '黄背景', fg: '#22303c', bg: '#fff1b8' }, { label: '緑背景', fg: '#1f5a3f', bg: '#e1f3e9' }];

export interface AcctRow extends AccountMeta {
  group: string; himoku: string; kubun: string; printName: string; dispName: string; siteNames: Record<string, string>;
  a: '1' | '2'; b: string; c: '0' | '1'; d: '0' | '1'; e: string; f: string; internal: string; partner: string; fundHimoku: string; fundKubun: string; key: number;
  /** 対応する資金科目（貸方側）。借方側は fund（確認メモ #85） */ fundCr: string;
  desc: string; manualCode: boolean; color: { fg: string; bg: string } | null; depr: boolean; oneYear: boolean; meisai: string;
  /** 新規登録の資金科目タブで作った資金科目（勘定科目の一覧には出さない） */
  fundOnly?: boolean;
  /** 資金科目の表示用科目名・フリガナ（未設定なら名称と同じ）、簡易の番号 */
  fundDisp?: string; fundKana?: string; kani?: string;
}
export const fundOf = (name: string, cls: Cls, noFund?: boolean) => (noFund ? '—' : cls === '費用' ? name.replace(/（.*）/, '') + '支出' : cls === '収益' ? name.replace(/収益$/, '収入') : cls === '現預金' ? '（支払資金）' : '—');
export const makeRow = (m: AccountMeta, group: string, key: number, desc = ''): AcctRow => {
  const g = groupDef(group); const pl = m.cls === '費用' || m.cls === '収益'; const noFund = m.fund === '—';
  return {
    ...m, group, himoku: g.himoku, kubun: kubunOf(m.code), printName: m.name, dispName: m.name, siteNames: {},
    a: m.cls === '収益' || m.cls === '負債' ? '2' : '1', b: m.cls === '現預金' ? (m.name.includes('現金') ? B_OPTS[1] : B_OPTS[2]) : B_OPTS[0], c: /手当|俸給/.test(m.name) ? '1' : '0', d: '1',
    e: pl ? (noFund ? E_OPTS[3] : m.cls === '費用' ? E_OPTS[2] : E_OPTS[1]) : m.cls === '現預金' || g.top === '流動資産' || g.name === '流動負債' ? E_OPTS[4] : E_OPTS[0],
    f: '0', internal: INTERNAL_OPTS[0], partner: '', fundHimoku: pl && !noFund ? g.fundHimoku : '', fundKubun: pl && !noFund ? kubunOf(m.code) : '', key,
    fundCr: m.fund,
    desc: desc || DESC[m.name] || `「${g.name}」に属する科目です。`, manualCode: false, color: null, depr: !!g.fixed && m.name !== '土地' && !/貸付金|引当資産/.test(m.name), oneYear: /1年以内/.test(m.name),
    meisai: /借入金$/.test(m.name) ? MEISAI_OPTS[1] : g.fixed ? MEISAI_OPTS[2] : /引当金$/.test(m.name) ? MEISAI_OPTS[3] : /補助金/.test(m.name) ? MEISAI_OPTS[4] : '',
  };
};
export const stdMeta = (s: StdItem, code: string): AccountMeta => { const g = groupDef(s.group); return { name: s.name, code, kana: s.kana, kind: g.cls === '費用' || g.cls === '収益' ? 'PL' : 'BS', cls: g.cls, fund: fundOf(s.name, g.cls, s.noFund) }; };
export const sortRows = (rs: AcctRow[]) => [...rs].sort((x, y) => groupIdx(x.group) - groupIdx(y.group));
/** 新しい項目に付ける上2桁（参照する項目から順に、まだ使っていない番号） */
export const nextPrefix = (ref: GroupDef) => { const used = GROUPS.map((g) => g.prefix); let p = Number(ref.prefix); while (used.includes(String(p))) p += 1; return String(p); };
/** 項目内で次に空いている表示コード（10 刻み） */
export const lastCode = (g: GroupDef, rows: AcctRow[]) => Math.max(Number(g.prefix) * 100, ...rows.filter((r) => r.code.length === 4 && r.code.startsWith(g.prefix)).map((r) => Number(r.code)));
export type Codes = { code: string; himoku: string; kubun: string };
/** チェックした標準科目の表示コード・費目コード・区分コードを親項目から自動設定 */
export const autoCodes = (names: string[], rows: AcctRow[]): Record<string, Codes> => {
  const last: Record<string, number> = {}; const out: Record<string, Codes> = {};
  names.forEach((n) => {
    const s = STD.find((x) => x.name === n); if (!s) return; const g = groupDef(s.group);
    if (last[g.name] == null) last[g.name] = lastCode(g, rows);
    last[g.name] += 10; const code = String(last[g.name]); out[n] = { code, himoku: g.himoku, kubun: kubunOf(code) };
  });
  return out;
};
export const initRows = (): AcctRow[] => {
  const base = ACCOUNT_META.map((m, i) => makeRow(m, ACCOUNTS.find((g) => g.items.includes(m.name))?.group ?? '事業費', 1000 + i));
  // 標準科目のうち、よく使うものを最初から登録済みにしておく（負債・固定資産の見本）
  const pre = ['器具及び備品', '事業未払金', '預り金', '設備資金借入金']; const codes = autoCodes(pre, base);
  const extra = pre.map((n, i) => { const s = STD.find((x) => x.name === n)!; return makeRow(stdMeta(s, codes[n].code), s.group, 1100 + i, s.desc); });
  return sortRows([...base, ...extra]);
};
export const rowMatches = (r: AcctRow, q: string) => {
  const t = q.trim(); if (!t) return true;
  if (accountMatches(r.name, t)) return true;
  const d = t.replace(/-/g, '');
  return r.dispName.includes(t) || r.printName.includes(t) || r.fund.includes(t) || r.code.startsWith(t) || (d !== '' && r.kubun.replace(/-/g, '').startsWith(d)) || (!!r.kana && r.kana.startsWith(toKatakana(t)));
};


/* ---- 編集内容（下の編集メニュー） ---- */
export const A_OPTS = ['1：借方', '2：貸方'];
export const C_OPTS = ['0：通常の科目', '1：特殊摘要で使用'];
export const D_OPTS = ['1：伝票に入力する', '0：科目欄に入力しない'];
export type Kind = '項目' | '科目';
/** 行間から追加するときの、上の行 */
export type After = { kind: 'top'; name: string } | { kind: 'group'; name: string } | { kind: 'row'; key: number };
export interface Draft {
  /** edit＝編集、insert＝行間から追加、new＝新規登録ボタン */
  mode: 'edit' | 'insert' | 'new';
  /** 資金科目の一覧で始めた編集か */
  fund: boolean;
  kind: Kind;
  /** 編集中の科目のキー／編集中の項目の名前 */
  key: number | null; group: string | null;
  after: After | null;
  /** 所属する項目。科目＝項目の名前、項目＝大項目の名前か '#'＋自分で作成した項目の名前。''＝まだ選んでいない */
  parent: string;
  code: string; himoku: string; kubun: string; print: string; disp: string; kana: string;
  /** a〜f・internal は「0：…」の形の選択肢の文字列 */
  a: string; b: string; c: string; d: string; e: string; f: string; internal: string; partner: string;
  fundDr: string; fundCr: string; kani: string;
}
export const full = (opts: string[], code: string) => opts.find((o) => o.startsWith(code + '：')) ?? opts[0];
export const codeOf = (opt: string) => opt.split('：')[0];
export const parentVal = (g: GroupDef) => (g.parent ? '#' + g.parent : g.top);
export const isFund = (f: string) => !!f && f !== '—' && f !== '（支払資金）';

const blankAttrs = () => ({ a: A_OPTS[0], b: B_OPTS[0], c: C_OPTS[0], d: D_OPTS[0], e: E_OPTS[0], f: F_OPTS[0], internal: INTERNAL_OPTS[0], partner: '', fundDr: '—', fundCr: '—', kani: '' });
const attrsOf = (r: AcctRow) => ({ a: full(A_OPTS, r.a), b: r.b, c: full(C_OPTS, r.c), d: full(D_OPTS, r.d), e: r.e, f: full(F_OPTS, r.f), internal: r.internal, partner: r.partner, fundDr: r.fund, fundCr: r.fundCr, kani: r.kani ?? '' });

export const draftOfRow = (r: AcctRow, fund: boolean): Draft => ({
  mode: 'edit', fund, kind: '科目', key: r.key, group: null, after: null, parent: r.group, ...attrsOf(r),
  ...(fund
    ? { code: '', himoku: r.fundHimoku, kubun: r.fundKubun, print: r.fund, disp: r.fundDisp ?? r.fund, kana: r.fundKana ?? (r.fundOnly ? r.kana : '') }
    : { code: r.code, himoku: r.himoku, kubun: r.kubun, print: r.printName, disp: r.dispName, kana: r.kana }),
});
export const draftOfGroup = (g: GroupDef, fund: boolean): Draft => ({
  mode: 'edit', fund, kind: '項目', key: null, group: g.name, after: null, parent: parentVal(g), ...blankAttrs(),
  code: '', himoku: fund ? g.fundHimoku : g.himoku, kubun: headKubun(g), print: g.printName ?? g.name, disp: gLabel(g), kana: g.kana ?? '',
});

/** 区分コードの、0 でない最後の桁に 1 を足す（すでに使っているコードは飛ばす） */
export const nextKubun = (kubun: string, used: Set<string>): string => {
  const seg = kubun.split('-');
  let i = seg.length - 1;
  while (i > 0 && /^0*$/.test(seg[i])) i -= 1;
  let n = 0;
  do { seg[i] = String(Number(seg[i]) + 1).padStart(seg[i].length, '0'); n += 1; } while (used.has(seg.join('-')) && n < 99);
  return seg.join('-');
};
const usedKubun = (rows: AcctRow[], fund: boolean) => new Set([...GROUPS.map(headKubun), ...rows.map((r) => (fund ? r.fundKubun : r.kubun))]);

/** 所属する項目から自動で入れるコードと属性 */
export const autoOf = (kind: Kind, parent: string, fund: boolean, rows: AcctRow[]): Pick<Draft, 'code' | 'himoku' | 'kubun'> & Partial<Draft> => {
  if (!parent) return { code: '', himoku: '', kubun: '' };
  if (kind === '項目') {
    const ref = (parent.startsWith('#') ? GROUPS.find((x) => x.name === parent.slice(1)) : GROUPS.find((x) => x.top === parent)) ?? GROUPS[0];
    return { code: '', himoku: fund ? ref.fundHimoku : ref.himoku, kubun: `${nextPrefix(ref)}0-00-00-00-00` };
  }
  const g = groupDef(parent); const code = String(lastCode(g, rows) + 10);
  // 貸借と資金処理区分は、所属する項目の科目と同じ決まりで入れる
  const base = makeRow({ name: '', code, kana: '', kind: g.cls === '費用' || g.cls === '収益' ? 'PL' : 'BS', cls: g.cls, fund: g.fundHimoku ? '' : '—' }, g.name, 0);
  return { code: fund ? '' : code, himoku: fund ? g.fundHimoku : g.himoku, kubun: kubunOf(code), a: full(A_OPTS, base.a), e: base.e };
};
export const newDraft = (fund: boolean): Draft => ({ mode: 'new', fund, kind: '科目', key: null, group: null, after: null, parent: '', code: '', himoku: '', kubun: '', print: '', disp: '', kana: '', ...blankAttrs() });

/** 行間から追加：上の行と同じ種類で始め、区分コードは上の行に 1 を足し、ほかの設定は引き継ぐ */
export const insertDraft = (after: After, fund: boolean, rows: AcctRow[], as?: Kind): Draft => {
  const kind: Kind = as ?? (after.kind === 'row' ? '科目' : '項目');
  const blank = { ...newDraft(fund), mode: 'insert' as const, kind, after };
  const used = usedKubun(rows, fund);
  const row = after.kind === 'row' ? rows.find((r) => r.key === after.key) : undefined;
  if (kind === '科目') {
    if (row) {
      const codes = new Set(rows.map((r) => r.code)); let code = Number(row.code) || 0;
      do code += 1; while (codes.has(String(code)));
      const src = draftOfRow(row, fund);
      return { ...blank, ...attrsOf(row), parent: row.group, code: fund ? '' : String(code), himoku: src.himoku, kubun: nextKubun(src.kubun || headKubun(groupDef(row.group)), used) };
    }
    const g = after.kind === 'group' ? groupDef(after.name) : GROUPS.find((x) => after.kind === 'top' && x.top === after.name) ?? GROUPS[0];
    return { ...blank, parent: g.name, ...autoOf('科目', g.name, fund, rows) };
  }
  const ref = row ? groupDef(row.group) : after.kind === 'group' ? groupDef(after.name) : undefined;
  if (!ref) return { ...blank, parent: after.kind === 'top' ? after.name : '', ...autoOf('項目', after.kind === 'top' ? after.name : '', fund, rows) };
  return { ...blank, parent: parentVal(ref), himoku: fund ? ref.fundHimoku : ref.himoku, kubun: nextKubun(headKubun(ref), used) };
};

/** 資金科目の一覧（編集メニューの「借方／貸方資金科目」の候補）。キー・費目・区分コードは、その資金科目を持つ科目から引く */
export interface FundInfo { name: string; key: number; himoku: string; kubun: string }
export const fundList = (rows: AcctRow[]): FundInfo[] => {
  const out = new Map<string, FundInfo>();
  rows.forEach((r) => { if (isFund(r.fund) && !out.has(r.fund)) out.set(r.fund, { name: r.fund, key: r.fundOnly ? r.key : 1000 + r.key, himoku: r.fundHimoku, kubun: r.fundKubun }); });
  return [...out.values()];
};

/* ---- 項目（GROUPS）の並べ替えと作成 ---- */
/** 項目とその配下の項目 */
const blockOf = (g: GroupDef) => GROUPS.filter((x) => x === g || isUnder(x, g.name));
/** 項目を別の場所へ移す。to の前か後（配下を含む）に入れる */
export const moveBlock = (g: GroupDef, to: GroupDef, side: 'before' | 'after') => {
  if (g === to || isUnder(to, g.name)) return;
  const block = blockOf(g); const rest = GROUPS.filter((x) => !block.includes(x));
  const tail = blockOf(to).filter((x) => rest.includes(x));
  const at = side === 'before' ? rest.indexOf(to) : rest.indexOf(tail[tail.length - 1]) + 1;
  rest.splice(at, 0, ...block);
  GROUPS.splice(0, GROUPS.length, ...rest);
};
/** 同じ階層で隣にある項目 */
export const siblingsOf = (g: GroupDef) => GROUPS.filter((x) => x.top === g.top && x.parent === g.parent);
/** 所属する項目を変える（配下の項目もいっしょに移し、区分・費目は新しい親に合わせる） */
export const reparent = (g: GroupDef, val: string) => {
  if (parentVal(g) === val) return;
  const pg = val.startsWith('#') ? GROUPS.find((x) => x.name === val.slice(1)) : undefined;
  const lastOfTop = GROUPS.filter((x) => x.top === val && x !== g && !isUnder(x, g.name));
  const to = pg ?? lastOfTop[lastOfTop.length - 1];
  if (!to) return;
  moveBlock(g, to, 'after');
  const ref = to;
  blockOf(g).forEach((x) => { const i = GROUPS.indexOf(x); GROUPS[i] = { ...x, top: ref.top, cls: ref.cls, fixed: ref.fixed, ...(x === g ? { parent: pg?.name } : {}) }; });
};
