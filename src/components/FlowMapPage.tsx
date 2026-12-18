// 画面遷移図（?page=flow）：Figma のアートボードのようなキャンバスで、プロトタイプの全画面と遷移を俯瞰する。
//   ・ドラッグで移動、ホイール（またはボタン）で拡大縮小、「全体」で収める
//   ・画面は分類ごとのフレームにまとめ、ページ／モーダル／ダイアログ／外部サイトを見た目で区別
//   ・矢印は主な遷移（操作名つき）。アートボードにマウスを乗せると関係する矢印だけ強調
//   ・アートボードをクリックすると、その画面をプロトタイプで開く（ダイアログは親画面を開く）
//   依頼書 8章「情報設計（メニュー構成・画面遷移図）」の成果物。
//   【運用ルール】画面・モーダル・ダイアログを追加／削除／改名したら、必ず下の NODES（id・label・kind・group・open）と EDGES を同じコミットで更新する。

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { COPYRIGHT, backToApp, goStatic } from './Footer';
import { displayName } from '../data';
import { HelpTip } from './ui';

type Kind = 'page' | 'modal' | 'dialog' | 'panel' | 'external';
interface Node { id: string; label: string; kind: Kind; group: string; /** クリックで開く画面キー（?open=） */ open?: string; url?: string; note?: string }
interface Edge { from: string; to: string; label?: string; weak?: boolean }
interface Group { key: string; title: string; note?: string; color: string }

const GROUPS: Group[] = [
  { key: 'start', title: '起動・終了', note: 'ログイン → 区分・年度の選択 → 初期画面', color: '#5b6773' },
  { key: 'home', title: 'ホーム・機能から探す', color: '#1f7a52' },
  { key: 'entry', title: '伝票入力（4形式）', note: '右側に参照パネル。機能ボタンからダイアログ', color: '#1f7a52' },
  { key: 'ledger', title: '日記帳・元帳', note: '行の訂正・削除、検索条件、参照画面', color: '#2c5f9e' },
  { key: 'trend', title: '推移・分析', note: '推移表とグラフ・預金残高', color: '#2c5f9e' },
  { key: 'compare', title: '試算表・決算書', note: '科目 → 元帳 → 伝票のドリルダウン', color: '#2c5f9e' },
  { key: 'audit', title: '調査・チェック', color: '#b7791f' },
  { key: 'print', title: '印刷', note: '帳票画面内で 出力先（基本条件つき）と詳細設定のタブ', color: '#6b3fb5' },
  { key: 'cash', title: '小口・預金', note: '標準機能として常時表示', color: '#b45309' },
  { key: 'dep', title: '減価償却', note: '台帳・処理ごとに 1 つずつの画面（#567）', color: '#0b6f5b' },
  { key: 'settings', title: '各種設定', note: 'マスター設定／各種設定／登録機能／保守・運用／年度', color: '#48565f' },
  { key: 'user', title: 'ユーザー・共通', color: '#48565f' },
];

const N = (id: string, label: string, kind: Kind, group: string, extra: Partial<Node> = {}): Node => ({ id, label, kind, group, ...extra });
const NODES: Node[] = [
  // 起動・終了
  N('login', 'ログイン', 'page', 'start', { open: 'ログイン', note: '通常／確認用（確認メモなどを出さない）／機能制限のあるアカウント（使える機能だけを表示）' }),
  N('pwreset', 'パスワード再設定', 'dialog', 'start', { open: 'ログイン', note: 'メール → コード → 新パスワード' }),
  N('division', '伝票入力区分の選択', 'dialog', 'start', { open: 'ホーム', note: '会計年度・区分（組織図／一覧）／1か月間表示しない。ツリーは法人を中央の上に置き、階層ごとに色と縦の列をそろえる（#573）' }),
  N('yearconfirm', '年度切替確認', 'dialog', 'start', { open: 'ホーム', note: '翌年度以降＝黄／前年度以前＝緑。年度を切り替える／元に戻る。過去年度に切り替えると、画面の枠・帯・ヘッダーに赤で「過去年度を表示中」と出る（伝票の入力・訂正はできる）' }),
  N('continuity', '金額の連続性チェック', 'dialog', 'start', { open: 'ホーム', note: '起動時・年度切替時：前年度決算額と繰越額の比較' }),
  N('merge', '合算部門の選択', 'dialog', 'start', { open: 'ホーム' }),
  N('divinfo', '法人名の変更、及び区分の追加、変更', 'dialog', 'start', { open: 'ホーム', note: '集計区分／法人情報／伝票入力区分' }),
  // ホーム
  N('home', 'ホーム（ダッシュボード）', 'page', 'home', { open: 'ホーム', note: '分類のアイコンは既存システムの機能ごとの色（入力＝緑、元帳＝薄紫、推移＝橙、試算表＝水色、調査＝薄茶など）の枠で囲む。左のメニュー列のアイコンも同じ色の塗り（線なし）。色を付けるのはホームと左のメニューだけで、減価償却の機能一覧などは標準の色。年度更新の案内とよくある質問はヘッダーへ移した（#584・#585・#588）。分類はどの段も同じ大きさで 4 列（#599）、左のメニューの分類も同じ順、分類名は大きめの文字（#604）' }),
  N('yearnotice', '年度更新の時期です（ヘッダーの案内）', 'dialog', 'user', { open: 'ホーム', note: '入力可の人にだけ出す。押すと案内を開き、年度更新へ進む／あとで（#584・#588）' }),
  N('faqpop', 'よくある質問（ヘッダーの ?）', 'dialog', 'user', { open: 'ホーム', note: '歯車の右の ? アイコンから開く。質問を押すと答えを開く（#585）' }),
  N('notices', 'お知らせ（ヘッダーのベル）', 'dialog', 'user', { open: 'ホーム', note: 'ユーザーアイコンの左。未読の件数をバッジで表示。どの画面からも開ける' }),
  N('favedit', 'お気に入りの設定', 'dialog', 'home', { open: '伝票入力', note: '左のメニュー列の「お気に入りメニュー」から開く。ホームの機能一覧の星でも登録・解除できる' }),
  N('favmenu', 'お気に入りメニュー ▾（メニューバー右端）', 'dialog', 'home', { open: '伝票入力', note: '「機能から探す」の左隣。マウスオーバーで開き、どの画面からも登録した画面を開く' }),
  N('homeedit', 'ホーム画面表示オプション', 'dialog', 'user', { open: 'ホーム', note: 'ヘッダーの「各種設定」とホームの機能一覧（各種設定 › 各種設定）から開く。表示メニュー／最初に表示する画面（確認メモ #332）。最初に表示する画面が伝票入力のときは、伝票の種類も選ぶ（#486）' }),
  N('menudisp', 'メニューボタン表示設定', 'dialog', 'user', { open: '伝票入力', note: 'ヘッダーの「各種設定」から開く。左のメニュー列を アイコンだけ／表示しない の2つから選ぶ（確認メモ #387）。表示しないときはロゴの左の ≡ からメニューを開く（11/26）。アイコンだけのときも、アイコンの下に分類名を出す（#481）。左のメニュー列の一番下の「非表示にする」でも表示しないに切り替わり、ヘッダーの ≡ から開く形になる' }),
  N('support', 'サポートサイト', 'external', 'home', { url: 'https://www.child.co.jp/' }),
  // 伝票入力
  N('e-voucher', '仕訳伝票形式', 'page', 'entry', { open: '伝票入力', note: '特殊摘要伝票、行ごとの入力予備、消費税コード。内部取引は 借方／貸方 を区別。内部取引の欄は入力補助の［内部取引］を押したときに出る（確認メモ #330）。上の伝票形式の切替は置かない（#350）。明細の左端の列の見出しは「行」（#513）。行の 挿入・削除 はアイコンだけのボタン。名前はマウスを載せると出る' }),
  N('e-single', '単一形式', 'page', 'entry', { open: '単一入力', note: '一覧の 訂正・削除 はアイコンだけのボタン。名前はマウスを載せると出る' }),
  N('e-transfer', '振替伝票形式', 'page', 'entry', { open: '振替入力', note: '取引先は行ごと、税区分・税額は貸借それぞれ。行の 挿入・削除 はアイコンだけのボタン。名前はマウスを載せると出る' }),
  N('e-tsingle', '振替単一形式', 'page', 'entry', { open: '振替単一', note: '1枚の伝票に複数行。金額は行ごとに1つ、内部取引は行ごと' }),
  N('stmtreg', '附属明細書への登録', 'dialog', 'entry', { open: '振替単一', note: '伝票の訂正からも開く（#458）。繰入金明細書は使用目的等と繰入金の財源（#459）。補助金事業等収益明細書は集計方法（明細／科目／交付目的）で入力欄が変わる（#451〜#453）。寄附金・補助金・基本金・繰入金の科目を使う行を1つの画面で 1／2・2／2 と切り替える。寄附金収益明細書は 受領年月日・寄附金額を表示し、寄附者の属性・区分・うち基本金組入額 を入力。国庫補助金等特別積立金の科目は、事由と補助金の種類を入力して別紙の明細書に追加する（#501）。国庫補助金等特別積立金の取崩額の科目では、補助金の種類を出さない（#514）。積立額の補助金の種類は 国庫補助金・地方公共団体・その他の団体 のラジオボタン（#523）' }),
  N('widepanel', '参照パネル', 'panel', 'entry', { open: '伝票入力', note: '日記帳（当年／前年）／元帳１・２／残高照合。前年を表示しているあいだは、パネルに薄い黄土色の地と左端の帯を敷く。いまの区分の伝票だけを出す（親区分では配下の入力区分。確認メモ #331）' }),
  N('template', '連続定型', 'dialog', 'entry', { open: '伝票入力', note: 'ページごとに内容を直し、有効／無効を切り替えてまとめて登録（最大 50 ページ）。4形式共通。後ろの伝票画面で入力中の内容を、連続定型に登録できる（#506）' }),
  N('saveastpl', '連続定型に登録', 'dialog', 'entry', { open: '伝票入力', note: '新しい定型を作るか、既存の定型にページとして足す（#506・#507）' }),
  N('alloc', '自動按分', 'dialog', 'entry', { open: '伝票入力', note: '按分元の金額入力 → 伝票確認画面（1 枚ずつ） → 終わりで登録。伝票は自動按分仕訳の形式（4 形式）で作る（確認メモ #295）。年月日は年・月・日の欄に分ける（#509）' }),
  N('calendar', 'カレンダー', 'dialog', 'entry', { open: '単一入力', note: '伝票日付の右のアイコンから開く（4形式共通）。選んだ日が伝票日付に入る' }),
  N('balance', '科目別残高／現預金残高', 'dialog', 'entry', { open: '単一入力', note: '表示する月を切り替えられる' }),
  N('confirm', '確認画面', 'dialog', 'entry', { open: '伝票入力', note: '費用間・収益間・予算超過・連動。「登録して印刷」も選べる' }),
  N('inputset', '入力の変更', 'dialog', 'entry', { open: '伝票入力' }),
  N('keys', 'キーボード操作一覧', 'dialog', 'entry', { open: '伝票入力' }),
  // 日記帳・元帳
  N('journal', '日記帳（仕訳一覧）', 'page', 'ledger', { open: '仕訳一覧', note: '↑↓とドラッグは、同じ Seq の行をまとめて動かす（#511）' }),
  N('ledger', '総勘定元帳', 'page', 'ledger', { open: '勘定元帳' }),
  N('fundledger', '資金元帳', 'page', 'ledger', { open: '資金元帳' }),
  N('vendorledger', '取引先元帳', 'page', 'ledger', { open: '業者元帳' }),
  N('search', '検索条件', 'dialog', 'ledger', { open: '仕訳一覧', note: '14条件・検索合計' }),
  N('period', '集計期間の指定', 'dialog', 'ledger', { open: '仕訳一覧', note: '日付の範囲（カレンダーつき）。月の範囲は月タブのドラッグ／Shift＋クリック。元帳・試算表・出納帳・収入支出調書も同じ' }),
  N('vedit', '伝票の訂正', 'modal', 'ledger', { open: '仕訳一覧', note: '明細書に連動する科目は、登録のあと附属明細書への登録を開く（#458）。同一伝票の全行を同時編集。この画面の内容を連続定型に登録できる（#507）。仕訳伝票形式（特殊摘要科目）は借方科目・貸方科目を行の外に出し、摘要の欄で特殊摘要科目（子）を選ぶ（#564）。行の 挿入・削除 はアイコンだけのボタン。名前はマウスを載せると出る' }),
  N('vdelete', '削除の確認', 'dialog', 'ledger', { open: '仕訳一覧' }),
  N('bulkdel', 'インポート伝票／自動按分伝票の一括削除', 'dialog', 'ledger', { open: 'ホーム', note: 'ホームの「日記帳・元帳」カードの左下から。取込・按分の単位ごとに年度内の全件' }),
  N('ledger1', '元帳１／元帳２（参照）', 'page', 'ledger', { open: '元帳１' }),
  N('ledgerpanel', '元帳パネル（右側）', 'panel', 'ledger', { open: '月次試算', note: '試算表・決算書・予算対比表・推移表の行から。画面遷移しない' }),
  N('balcheck', '残高照合', 'page', 'ledger', { open: '残高照合', note: '月を切り替えて照合。預金残高などから開いたときは、タイトルの右の「← 預金残高へ戻る」で戻る' }),
  // 推移
  N('trend', '科目推移表', 'page', 'trend', { open: '科目推移' }),
  N('ftrend', '資金推移表', 'page', 'trend', { open: '資金推移' }),
  N('vtrend', '取引先推移表', 'page', 'trend', { open: '業者推移' }),
  N('trendgraph', 'グラフ作成', 'dialog', 'trend', { open: '科目推移' }),
  // 試算表・決算書
  N('trial', '試算表（月次試算）', 'page', 'compare', { open: '月次試算', note: '一覧の右上のコメント（プロトタイプのみ）で、貸借が合わない状態と警告を試せる' }),
  N('budgetcmp', '予算対比表', 'page', 'compare', { open: '予算対比' }),
  N('closing', '決算書（月次決算）', 'page', 'compare', { open: '月次決算' }),
  N('balgraph', '残高グラフ', 'dialog', 'compare', { open: '月次決算' }),
  N('bsunbalanced', '確認（貸借対照表の不一致）', 'dialog', 'compare', { open: '月次試算', note: '借方合計・貸方合計・差額。OK のみ' }),
  // 調査
  N('count', '仕訳数の問合せ', 'modal', 'audit', { open: '仕訳数', note: '各月の行の右に「全仕訳削除」（確認のうえ、その月の仕訳をすべて削除。確認メモ #308）' }),
  N('daily', '日次調査', 'modal', 'audit', { open: '日次調査', note: '日ごとに OK 同額／不一致を表示。不一致日で停止 → 伝票表示（原因の伝票に印）／検査継続' }),
  N('auditm', '決算チェック（決算調査）', 'modal', 'audit', { open: '決算調査', note: '28項目・5状態' }),
  N('auditexp', '説明／結果詳細／トレース', 'dialog', 'audit', { open: '決算調査' }),
  N('auditset', '決算チェック設定', 'page', 'audit', { open: '決算チェック設定', note: '現行と同じ 3 列の一覧。項目名ボタンで項目ごとの設定、「法人決算チェック設定」ボタンで法人全体の設定に切替' }),
  N('auditrange', 'データ範囲確認 → 項目ごとの設定', 'dialog', 'audit', { open: '決算チェック設定', note: '設定先の区分を確認 → 条件式と要素ごとの科目' }),
  // グラフ
  N('ygraph', '経年グラフ', 'page', 'trend', { open: '経年グラフ' }),
  N('agraph', '分析グラフ', 'page', 'trend', { open: '分析グラフ' }),
  N('suff', '社会福祉充実残額', 'page', 'trend', { open: '充実残額', note: '算定方式の選択 → シミュレーター' }),
  N('suffwarn', '警告画面（貸借対照表の不一致）', 'dialog', 'trend', { open: '充実残額', note: '実績額方式・追加額方式で貸借が合わないとき。借方合計・貸方合計・差額' }),
  N('suffhist', '過去年推移（表示年数の選択 → 推移）', 'dialog', 'trend', { open: '充実残額', note: '2〜8 年を選択／印刷（出力先の既定は Excel）' }),
  N('bankbal', '預金残高', 'page', 'trend', { open: '預金残高', note: '口座ごとの残高と前日比、月末残高の推移' }),
  // 帳票・印刷
  N('printc', '帳票の印刷', 'page', 'print', { open: '印刷センター', note: '印刷位置調整はスピンボタンを横に並べる（#457・#460）。補正予算書のヘッダーに印字しないときのタイトル（#455）。帳票のタブは折り返して並べる。小見出しは帯にする（#502・#484）。帳票名の横の ★ でお気に入り帳票に登録し、左のメニューのお気に入りから開く（#591）。別紙も同じ ★ で登録できる（#598）' }),
  N('appendix', '別紙（帳票の印刷の分類）', 'page', 'print', { open: '別紙（注記・明細書・財産目録）', note: 'タブは 印刷 を先、設定・編集 を後（#463）。③補助金事業等収益明細書の設定・編集は集計方法で見た目が変わる（#524）。期間は決算書と同じく4月始まり固定（#464）。④ 繰入金明細書は明細入力なしの自動作成（#461）。注記・附属明細書・財産目録の編集と印刷。帳票の印刷の中区分「別紙」。就労支援・授産（⑮〜⑲）は条件を満たしたときの画面を見本で表示できる（確認メモ #360）。詳細設定は現行どおり9様式とも同じ。タブは 出力先・詳細設定・設定・編集 の3つ（#503）。明細書は伝票と決算附属明細書設定の科目から作り、財産目録は行の種類と金額の取り方を行ごとに選ぶ（#487〜#489・#493・#495・#500）。保存は帳票ごと。設定・編集の下の キャンセル・保存 で、その帳票だけを確定する（#512）。⑤⑭の貸付金（借入金）残高明細書は、短期・長期の明細ごとに貸付元・借入先の区分を選ぶ（#515・#516）。国庫補助金等特別積立金明細書は伝票登録時の明細データから自動で作成（#522）。財産目録の固定資産のタブは、行ごとに建物である（取得年度）と取得価額・減価償却累計額の印刷を指定する。合計行は合計の種類を選び、各行に合計行に加算するかを持つ（#519〜#521）' }),
  N('commonprint', '決算書 共通印刷設定', 'page', 'print', { open: '共通の印刷設定', note: '印刷位置調整はスピンボタン（#457）。決算書だけの共通設定。印刷位置・行の間隔に「個別の設定を使う」は置かない（確認メモ #414／#415）。帳票選択（様式）もここ。帳票の印刷から開いたときは「← 帳票の印刷へ戻る」で、開いていた決算書の帳票へ戻る。未確定のときは「決定で変更内容を確定してください。」' }),
  N('notetablepick', '挿入する表の選択画面', 'dialog', 'print', { open: '別紙（注記・明細書・財産目録）', note: '注記の［表挿入］。表1〜表7 から選び、本文のカーソル位置に @@表N@@ を入れる（確認メモ #390）' }),
  N('notetables', '注記表 設定画面', 'dialog', 'print', { open: '別紙（注記・明細書・財産目録）', note: '注記の［表編集］。表1〜表7 のタブ、行の移動・編集・追加・削除・プレビュー。行追加は 追加したい行の種別選択画面 → 種別ごとの入力画面（確認メモ #390）' }),
  N('wamnet', 'WAMNET連携', 'dialog', 'print', { open: '月次決算', note: '連携設定／科目チェック／ファイル出力／注記・附属明細書の出力（PDF・Excel）。連携設定は法人番号と、拠点の入力区分・サービス区分ごとのサービス区分コード（8桁）。所轄庁と科目の対応づけはなし（確認メモ #368／#369）' }),
  N('printflow', '印刷（出力先（基本条件つき）と詳細設定のタブ）', 'dialog', 'print', { open: '印刷センター', note: '出力先は名前だけの低いボタン（説明文なし。#462）。タブの下の要約・表示条件の行は出さない（#466・#471）。収支分析表は 詳細設定 の横に 設定・編集 タブ（行ごとに収入側・支出側の科目名称・金額の決定方法・色・資金科目、差引の計算式。#465）。自動按分出力の詳細設定から 自動按分出力の画面へ移れる（#467）。どの画面の印刷も同じ流れ。帳票選択は入れず、開く前に決める。Excel・CSV・PDF は出力先で選ぶ。詳細設定：枠と同じ名前の小見出しは出さない、付随する項目は条件を満たすまで押せない、捺印欄の入力（仕訳伝票は5欄）、仕訳日記帳の印刷書式、科目の範囲は科目検索（取引先元帳は取引先の指定）（確認メモ #309〜#329）。印刷書式は帳票ごとに印刷幅とフォント、捺印欄は担当者つき、月は会計月タブ、表示設定・表示科目、予算書の摘要と所属区分の摘要、予算内訳表の内訳書印刷書式と印刷区分（確認メモ #333〜#349）。帳票名の「○○」は起動中の区分が属する区分の名前、補助簿（明細表）は設定した科目ごと。決算書・準決算書の期間は 4月始まりで固定、内訳書の印刷書式、C別紙6 の備考、科目別消費税区分別集計表の科目設定（確認メモ #351〜#367）。売上仕入税額集計表の行送り・余白・フォント、経営分析の帳票ごとの詳細設定と、経年推移グラフの科目のリストボックス（確認メモ #397〜#407）。前年度同月対比表の詳細設定、３期連続資金収支比較表の年度、内訳グラフの項目、取引先内訳表の印刷科目（確認メモ #408〜#413）。財務分析内訳グラフのグラフ数は 9 固定、推移内訳グラフは 3 か 8（#496・#498）。内訳グラフは 設定・編集 タブでページごとのグラフを選ぶ（#497・#499）。収支分析表は 元帳表示による伝票選択 でも科目にチェックを付け、科目ごとに伝票を選ぶ。設定はインポート／エクスポート（#490・#491・#508）。補助簿（明細表）は明細表内に印刷する金額を出さない。黄色の科目は 設定・編集 タブで伝票を選ぶ（#525・#526）。経月推移グラフも経年推移グラフと同じく出力先にグラフにする科目のリスト（#552）。財務分析シートと基本チェック表の詳細設定に分析項目のリスト、基本チェック表は 3 つまで（#553・#554）' }),
  N('innergraph', '内訳グラフの設定・編集', 'dialog', 'print', { open: '印刷センター', note: '財務分析内訳グラフ・経月推移内訳グラフ・経年推移内訳グラフのページごとのグラフ（#497・#499）。グラフごとに区分を選ぶ。起動中の区分と、その下の区分すべて（#517）' }),
  N('anpick', '伝票の選択（収支分析表）', 'modal', 'print', { open: '印刷センター', note: '元帳表示による伝票選択で、チェックした科目の伝票を選ぶ（#491）' }),
  N('subpick', '補助簿の伝票の選択', 'dialog', 'print', { open: '印刷センター', note: '黄色の科目・項目の明細表で、明細にする伝票を選ぶ（#526）' }),
  N('preview', 'プレビュー', 'modal', 'print', { open: '印刷センター' }),
  N('batchprint', '帳票一括印刷', 'dialog', 'print', { open: '月次決算', note: '月次決算の印刷メニューで帳票を選ぶと開く。出力先（基本条件つき）と詳細設定のタブ（詳細設定で年月指定）' }),
  N('saveas', '名前を付けて保存', 'dialog', 'print', { open: '仕訳一覧', note: 'CSV／Excel／PDF' }),
  N('corpprint', '法人印刷', 'modal', 'print', { open: '法人印刷' }),
  // オプション
  N('petty', '小口現金出納', 'page', 'cash', { open: '小口現金', note: '翌年度の予備月（4〜6月）も入力できる。勘定科目・取引先は直接入力で候補を出す（#504・#505）。上部のアイコンは下に名前を出す（#485）。行の右の 挿入・特殊行・編集・削除 はアイコンボタン。名前はマウスを載せると出る（#528）' }),
  N('pettyrow', '明細の挿入・編集', 'modal', 'cash', { open: '小口現金', note: '行の右の「挿入」「編集」。集計済みの行は不可。勘定科目・取引先は直接入力で候補を出す。預金出納帳も同じ' }),
  N('pettyset', '小口の設定', 'modal', 'cash', { open: '小口現金', note: 'ユーザーオプション／印刷設定／色の設定（現行のユーザー設定と同じ項目）。ボタンは キャンセル・登録 の順（#510）' }),
  N('pettyprint', '集計内訳表・仕訳伝票の印刷', 'modal', 'cash', { open: '小口現金', note: '集計単位で選ぶ／月で選ぶ。集計データが無いときはお知らせを表示' }),
  N('pettybook', '出納帳印刷', 'modal', 'cash', { open: '小口現金', note: '印刷ページ範囲・様式・用紙位置調整。［出納帳設定］で小口の設定の印刷設定へ' }),
  N('bankset', '預金の設定', 'modal', 'cash', { open: '預金出納', note: '小口の設定と同じ項目' }),
  N('pettydenom', '金銭残高金種別表', 'modal', 'cash', { open: '小口現金', note: '日付ごとの紙幣・硬貨の枚数。帳簿残高との差額' }),
  N('cashlink', '会計連動（作成する仕訳伝票の確認）', 'modal', 'cash', { open: '小口現金', note: '集計済みの明細がなくても開ける。過去の会計連動の履歴も確認できる' }),
  N('cashlinkwarn', '会計連動の注意', 'modal', 'cash', { open: '小口現金', note: '対象の期間がすでに会計へ連動済みのとき（会計側で伝票として既に取り込まれています）' }),
  N('cashslip', '会計の仕訳伝票', 'modal', 'cash', { open: '小口現金', note: '会計連動で作成された伝票の一覧と 1 件ごとの内容' }),
  N('cashunagg', '集計取消', 'modal', 'cash', { open: '小口現金', note: '押した行から下の集計済みの明細を取り消す。会計連動済みは不可（預金出納も同じ）' }),
  N('dep', '減価償却の機能一覧', 'page', 'dep', { open: '減価償却', note: '概要の数字と、処理・帳票の一覧。左のメニューとホームの「減価償却」から、各画面を直接開ける（#567）。会計本体を使わないアカウントにはこの画面を出さず、固定資産台帳から始まる（#603）' }),
  N('depledger', '固定資産台帳', 'page', 'dep', { open: '固定資産台帳', note: '詳細から 変更 を開く（全項目手入力で登録した資産だけ、全項目手入力の画面で開く）。全項目手入力のアイコン、除却・売却の状態、資本的支出の親子表示（表記は灰色）。全項目手入力の登録は償却方法・償却率を自由入力（確認メモ #302）。詳細を出すと左メニューをたたむ（確認メモ #304〜#307）。行の鉛筆かダブルクリックで変更画面を開く（#579）。資本的支出の行は黄色の背景と左端の線（#580）' }),
  N('depequips', '備品台帳', 'page', 'dep', { open: '備品台帳' }),
  N('depdisposal', '除却・売却・移管', 'page', 'dep', { open: '除却・売却・移管', note: '固定資産台帳で選んだ資産を引き継ぐ' }),
  N('deptransfer', '移管取込', 'page', 'dep', { open: '移管取込' }),
  N('depclosing', '決算処理（伝票の作成）', 'page', 'dep', { open: '決算処理' }),
  N('depfromjv', '減価償却への登録の確認（伝票の登録後）', 'dialog', 'dep', { open: '伝票入力', note: '減価償却連動で選んだ固定資産科目・備品科目を借方にした伝票を登録すると出る。登録画面を開くと、伝票の行ごとに固定資産／備品の登録画面を順に開き、終わったら元の画面へ戻る。伝票から登録した資産があるときは、伝票の訂正・削除の前に資産の削除を確認する（#592）' }),
  N('depequip', '備品の登録／変更', 'modal', 'dep', { open: '備品台帳', note: '「＋ 備品を登録」と、備品台帳の各行の「変更」から開く（確認メモ #430）。変更では備品コードは直せない' }),
  N('depasset', '固定資産の登録', 'page', 'dep', { open: '固定資産台帳', note: '「＋ 固定資産を登録」と「＋ 全項目手入力で登録」から開く画面（モーダルではない）。右に一覧パネル（固定資産／備品）。経年表示は償却を開始する年度から（確認メモ #299）。全項目手入力では左下の償却計算表を出さない（#303）。資産処分等は取得価額の下の段（#535）、償却計算表の下に資産画像のボタンとプレビュー（#536）。資産画像の画面は、選んだ画像を「画像を保存」でこの枠に登録して閉じる（#540）。補助金設定は会計伝票から参照か手入力のどちらか一方（既定は伝票、登録した年度の翌年度からは変更不可で「年度更新後のため変更できません」と表示。備品の登録も同じ。#532・#550）。償却計算表の編集では、補助金がない行は入力欄を出さず（#534）、うち償還補助金は当期増加額（当期入金額）を入力できる（#546）。うち償還補助金の行は期首・期末に ▲ を付け、当期減価償却額・当期減少額は出さない（#547・#548）。備忘価額・残存価額は償却方法で使う欄だけ入力でき、リース定額法は残価保証額（#549）。新規の登録の償却計算表は経年表示の当年度の行と同じ金額（#544）。補助金設定は Enter で金額の欄を進み最後に設定へ（#542）、手入力のときは登録方法の切替と キャンセル／設定 だけで、自動連係しない旨の注意を出す（#543・#545）。環境設定の並び順項目マスタは Enter で 並順・項目名称・登録 と進み、続けて登録できる（#541）。環境設定の償却方法ごとの詳細設定は計算式の段階ごとの端数処理と備忘価額・残存価額・残価保証額（#557）、諸設定に備忘価額0円設定（#555）。全項目手入力では備忘価額・残存価額とも入力できる（#556）。端数処理設定は固定資産ごとに変えられる（#558）。備忘価額・残存価額は設定の値から自動で入り、補助金総合計の段にも同じ欄を出す（#559・#560）。計算変更は耐用年数・償却方法・残存価額・備忘価額（#561）。一部処分は除却・売却・移管(元) を行で何件でも登録できる（#562・#563）。一部処分の「再計算」で手入力した当期減少額を自動計算の額に戻す（#575）。一覧パネルの行の鉛筆かダブルクリックで、その固定資産・備品を開いて編集する（#578）。一覧パネルは資本的支出を元の固定資産の下に字下げして色を付ける（#580・#581）。資本的支出を持つ固定資産は見出しに「資本的支出あり」と各資本的支出、資本的支出の資産は元の固定資産を出し、押すとその資産を開く。資本的支出の資産の画面は黄色（#580・#582）' }),
  N('depdatesplit', '定額計算方法の日付別設定', 'modal', 'dep', { open: '減価償却の環境設定', note: '環境設定の［取得年月日指定］から開く。取得年月日の境界と、その日までと後の 減価償却費・国庫補助金等取崩 の計算方法（旧償却率を乗ずる方法／耐用年数で除算する方法／償却率を乗ずる方法）。登録で環境設定の画面に戻り、内容を要約して出す（#577）' }),
  N('depcapex', '資本的支出（方法選択→登録画面）', 'modal', 'dep', { open: '固定資産台帳', note: '登録済みの固定資産の変更画面から開く。2 通りの方法を選び、黄色系の専用の登録画面で登録する。台帳には別の行として載る' }),
  N('depmove', '移管先の区分を選んで移管', 'modal', 'dep', { open: '除却・売却・移管', note: '会計と同じ区分の組織図／一覧から移管先を選び、その場で移管する' }),
  N('depprint', '帳票印刷の条件と詳細設定', 'modal', 'dep', { open: '減価償却', note: '印刷位置調整はスピンボタンを横に並べる（#457・#460）。別紙の ⑧ 固定資産の明細書の印刷タブも同じ画面（#425）。フォントは各名称・項目名・金額ごとに書体と文字サイズ（#426）。会計の印刷と同じ見た目（題名「〇〇 の印刷」、出力先のタブに基本条件＝印刷範囲・集計期間、詳細設定は「この帳票の詳細設定」の枠）。台帳 2 種には償却方法の印字設定' }),
  N('depslip', '作成した決算伝票（会計の伝票画面）', 'modal', 'dep', { open: '決算処理', note: '決算処理で伝票を作成すると表示。仕訳一覧から開く「伝票の訂正」と同じ画面' }),
  N('bank', '預金出納帳', 'page', 'cash', { open: '預金出納', note: 'インポート伝票一括削除は取込の単位（取込日時・ファイル名）ごとに一覧し、チェックで選んだ単位を削除の確認のあと削除。見本として銀行CSVの取込が2単位入っている。行の右に 挿入・特殊行・編集・削除 のアイコンボタン。名前はマウスを載せると出る（小口現金と同じ。#528）' }),
  N('bankswitch', '区分の切替（出納帳の追加）', 'modal', 'cash', { open: '預金出納', note: '「＋出納帳追加」で出納帳を追加' }),
  N('receipt', '伺い書（収入・支出調書）', 'page', 'print', { open: '収入支出', note: '「印刷」で出力先（プリンター／Excel／PDF）を選ぶ。詳細設定のボタンは キャンセル・登録 の順（#518）。未出力数の仕訳数の確認では、月ごとの行の右の削除アイコンでその月の出力済みを未出力に戻す（#531）' }),
  // 各種設定
  N('s-org', '法人・区分', 'page', 'settings', { open: '事業者', note: 'マスター設定。区分階層・合算区分。区分階層は既存システムと同じく、法人を中央の上に置き、階層ごとに色と縦の列をそろえる（区分の選択のツリーも同じ。#573）。集計区分を変えると、変更前の月も移動先で集計し直す（#472）' }),
  N('s-acct', '科目マスター', 'page', 'settings', { open: '勘定科目', note: 'マスター設定。一覧は全列を横スクロールで見る（編集・入替の列は右端に固定）。鉛筆・ダブルクリック・行間の ⊕・＋ 新規登録で、下の編集メニューを開いて入力する。並び順はつまみのドラッグか ↑↓（#574）。項目の親には自分で作成した項目も選べる（#357）。補助簿（明細表）の科目は印刷センターの明細表に反映（#361）。見出しの罫線で列の幅を変える（#600）、科目名を階層で字下げ（#601）、編集メニューから科目を削除（#602）' }),
  N('s-vendor', '取引先マスター', 'page', 'settings', { open: '取引先', note: 'マスター設定。一覧の印刷、合算集計用の取引先との対応づけ' }),
  N('vendordel', '取引先の削除の確認', 'dialog', 'settings', { open: '取引先', note: '影響を確認するチェックを入れるまで削除できない。「無効にする」も選べる' }),
  N('s-summary', '摘要マスター', 'page', 'settings', { open: '摘要辞書', note: 'マスター設定' }),
  N('s-opening', '残高設定（繰越・前年実績）', 'page', 'settings', { open: '開始残高', note: '貸借科目・事業科目は科目マスターの貸借の側だけ入力できる。内部取引の列は常に入力できる（#530）。資金科目期中入力は費目で収入だけ／支出だけに決まる（#529）' }),
  N('s-budget', '予算額の設定', 'page', 'settings', { open: '予算', note: '摘要は科目だけでなく項目にも入力できる（#527）' }),
  N('s-attached', '決算附属明細書設定', 'page', 'settings', { open: '決算附属明細書', note: '明細書の項目ごとに科目を結びつける。［１年基準科目設定］と［交付団体及び交付の目的の編集］を開く。国庫補助金等特別積立金明細書・引当金明細書は、項目ごとに複数の科目を選ぶ（#494）' }),
  N('oneyear', '１年基準科目設定', 'modal', 'settings', { open: '決算附属明細書', note: '流動資産／固定資産、流動負債／固定負債の対応するペアを選ぶ。法人全体の決算チェック 23 と共通（確認メモ #454）' }),
  N('grants', '交付団体及び交付の目的の編集', 'modal', 'settings', { open: '決算附属明細書', note: '集計方法が交付目的による集計のときだけ。補助金の区分ごとに登録（確認メモ #450）' }),
  N('s-fin', '財務分析設定', 'page', 'settings', { open: '財務分析設定', note: '財務分析科目設定（5 分類 28 指標）と人数設定。未保存の変更は黄色で表示' }),
  N('unsavedconfirm', '保存されていない変更の確認', 'modal', 'settings', { open: '財務分析設定', note: '人数設定・繰越判断の基準を変更したまま、ほかの画面へ移ろうとしたとき' }),
  N('s-carry', '繰越判断の基準設定', 'page', 'settings', { open: '繰越判断', note: '収支分析表／高額繰越／委託費30%／事前協議3%。未保存の変更は黄色で表示' }),
  N('s-deprlink', '減価償却との連動設定', 'page', 'settings', { open: '減価償却連動', note: '固定資産科目／償還補助／自動積立。候補の科目は費目で絞る（#590）' }),
  N('s-tax', '消費税マスター', 'page', 'settings', { open: '税区分', note: 'マスター設定' }),
  N('s-template', '連続定型仕訳の登録', 'page', 'settings', { open: '連続定型仕訳', note: '登録機能の 4 つは 1 つずつの画面（#570）。仕訳伝票（テンプレート）に進んだあとは伝票の形式を変えられない（#605）' }),
  N('s-alloc', '自動按分仕訳の登録', 'page', 'settings', { open: '自動按分仕訳', note: '4 形式。伝票（ページ）の追加・挿入・削除と、行ごとの按分率（確認メモ #295）。伝票・按分率設定に進んだあとは伝票の形式を変えられない（#605 にそろえた）' }),
  N('s-special', '特殊金額の按分率', 'page', 'settings', { open: '特殊金額の按分率' }),
  N('s-allocout', '自動按分出力', 'page', 'settings', { open: '自動按分出力' }),
  N('s-check', '伝票・科目チェック', 'page', 'settings', { open: '整合性チェック' }),
  N('s-env', '動作環境', 'page', 'settings', { open: '環境設定', note: '画面背景は色だけ。背景画像の設定は削除（#474）' }),
  N('s-depenv', '減価償却の環境設定', 'modal', 'settings', { open: '減価償却の環境設定', note: 'ヘッダーの歯車の「保守・運用」と、減価償却の画面の歯車のどちらからも開く。今の画面の上に開くので、固定資産の登録の途中でも入力は消えない（#551）。定額法の計算方法の「取得年月日で指定する」をオンにすると［取得年月日指定］が押せ、下の計算方法は選べなくなる。［取得年月日指定］は「定額計算方法の日付別設定」：境界の取得年月日（元号・年・月・日。初期値 平成19年3月31日）と、その日までと後のそれぞれで 減価償却費・国庫補助金等取崩 の計算方法を選ぶ（#577）' }),
  N('importexport', 'インポート／エクスポート', 'dialog', 'settings', { open: '環境設定', note: 'ボタン 1 つから開き、画面でインポートかエクスポートを選ぶ（環境設定・注記・財産目録・合算テーブル・摘要の候補・マスター）' }),
  N('s-refresh', '仕訳更新', 'page', 'settings', { open: '仕訳更新' }),
  N('s-backup', 'データのバックアップ', 'page', 'settings', { open: 'データのバックアップ' }),
  N('s-update', '年度更新／年度更新（減価のみ）', 'page', 'settings', { open: '年度更新', note: '歯車の「年度更新」とヘッダーの「年度更新の時期です」から開く。最初に会計と減価償却／減価償却のみを選ぶ。取り消し不可・ステップ形式' }),
  // ユーザー・共通
  N('usersettings', 'ユーザー設定', 'page', 'user', { open: 'ユーザー設定', note: 'アカウントごとの利用できる機能（会計本体／小口現金／預金出納／減価償却）を設定' }),
  N('accessdenied', '利用できない機能の案内', 'modal', 'user', { open: 'ユーザー設定', note: 'アカウントの「利用できる機能」にない画面を開こうとしたとき' }),
  N('pwmail', 'メールアドレスでの確認', 'dialog', 'user', { open: 'ユーザー設定', note: 'パスワード変更時の確認コード' }),
  N('version', 'バージョン情報／ライセンス', 'dialog', 'user', { open: 'ホーム' }),
  N('terms', '利用規約', 'page', 'user', { url: '?page=terms' }),
  N('features', '機能一覧（プロトタイプ確認用）', 'page', 'user', { url: '?page=features', note: '製品のメニュー・フッターには置かない。入口は画面右下の確認用の表示（権限の表示確認・プロトタイプ確認用・メモを置く・確認メモ）。まとめて隠せて、隠したときは右下にマウスを載せると表示に戻すボタンが出る' }),
  N('issues', '確認事項・やりとり', 'page', 'user', { url: '?page=issues', note: 'クライアントとのやりとりをスレッドで記録' }),
  N('privacy', '個人情報保護方針（外部）', 'external', 'user', { url: 'https://www.child.co.jp/privacy.html' }),
];

const E = (from: string, to: string, label?: string, weak = false): Edge => ({ from, to, label, weak });
const EDGES: Edge[] = [
  E('vedit', 'stmtreg', '訂正を登録（明細書に連動する科目）', true),
  E('s-attached', 'oneyear', '１年基準科目設定', true), E('s-attached', 'grants', '交付団体及び交付の目的の編集', true),
  E('journal', 'period', '期間を指定', true), E('ledger', 'period', '期間を指定', true),
  E('favmenu', 'favedit', 'お気に入りメニューを編集', true), E('favmenu', 'home', '登録した画面を開く', true),
  E('home', 'bulkdel', '一括削除（日記帳・元帳カード）', true), E('bulkdel', 'vdelete', '削除確認へ', true), E('vdelete', 'bulkdel', '削除しないで戻る'), E('closing', 's-carry', '繰越判断', true),
  E('login', 'pwreset', 'お忘れですか', true), E('login', 'division', 'ログイン'), E('division', 'merge', '合算追加', true), E('division', 'divinfo', '部門情報の変更', true), E('division', 'yearconfirm', '年度を変えて OK'), E('yearconfirm', 'continuity', '年度を切り替える'), E('division', 'continuity', '起動時の OK', true),
  E('division', 'home', 'OK（初期画面：ホーム）'), E('login', 'home', 'ログイン（区分選択を1か月表示しない設定のとき）', true), E('division', 'e-voucher', 'OK（初期画面：伝票入力）', true),
  E('e-voucher', 'depfromjv', '連動する科目で登録', true), E('e-single', 'depfromjv', '連動する科目で登録', true), E('e-transfer', 'depfromjv', '連動する科目で登録', true), E('vedit', 'depfromjv', '訂正して登録', true), E('depfromjv', 'depasset', '登録画面を開く（固定資産）', true), E('depfromjv', 'depequip', '登録画面を開く（備品）', true),
  E('yearnotice', 's-update', '年度更新へ進む'), E('faqpop', 'support', 'すべて見る（サポートサイト）', true), E('home', 'balcheck', '調査・チェック › 残高照合'), E('home', 'suff', '調査・チェック › 充実残額'), E('favmenu', 'printc', 'お気に入り帳票を開く', true), E('home', 'e-voucher', '伝票入力をはじめる'), E('usersettings', 'pwmail', 'パスワードを変更', true),
  E('home', 'count', '調査・チェック › 仕訳数'), E('home', 'daily', '調査・チェック › 日次調査'), E('home', 'auditm', '調査・チェック › 決算調査'), E('home', 'corpprint', '印刷 › 法人印刷', true), E('home', 'receipt', '印刷 › 伺い書', true), E('home', 'depledger', '減価償却 › 固定資産台帳', true), E('bankbal', 'balcheck', '残高照合へ', true), E('widepanel', 'balcheck', '残高照合の画面を開く', true),
  E('home', 'trial', '機能一覧から選ぶ', true),
  E('e-voucher', 'stmtreg', '伝票登録（寄附金など）', true), E('e-single', 'stmtreg', '伝票登録（寄附金など）', true), E('e-transfer', 'stmtreg', '伝票登録（寄附金など）', true), E('e-tsingle', 'stmtreg', '伝票登録（寄附金など）', true),
  E('e-voucher', 'e-single', '形式切替'), E('e-single', 'e-transfer', '形式切替'), E('e-transfer', 'e-tsingle', '形式切替'),
  E('e-voucher', 'widepanel', '右側に常設'), E('widepanel', 'vedit', '行の訂正', true),
  E('e-voucher', 'template', '連続定型', true), E('e-voucher', 'alloc', '自動按分', true), E('e-voucher', 'confirm', '伝票登録', true), E('e-voucher', 'inputset', '入力の変更', true), E('e-voucher', 'keys', 'キーボード操作一覧', true),
  E('e-single', 'confirm', '伝票登録（確認）', true), E('e-transfer', 'confirm', '伝票登録（確認）', true), E('e-single', 'calendar', '日付のアイコン', true), E('e-single', 'balance', '科目別残高／現預金残高', true),
  E('journal', 'search', '検索条件', true), E('journal', 'vedit', '訂正'), E('journal', 'vdelete', '削除', true),
  E('ledger', 'vedit', '訂正'), E('ledger', 'printflow', '印刷', true), E('journal', 'printflow', '印刷 ▾', true), E('trial', 'printflow', '印刷 ▾', true), E('closing', 'batchprint', '印刷 ▾ → 帳票を選ぶ', true), E('batchprint', 'preview', '画面へプレビューする', true), E('closing', 'wamnet', '印刷 ▾ → WAMNET連携出力', true), E('printc', 'wamnet', 'WAMNET連携出力', true), E('closing', 'commonprint', '印刷 ▾ → 様式設定', true), E('budgetcmp', 'printflow', '印刷 ▾', true), E('e-voucher', 'printflow', '印刷 ▾', true), E('s-budget', 'printflow', '印刷 ▾', true), E('s-tax', 'printflow', '印刷 ▾', true), E('receipt', 'printflow', '印刷', true),
  E('daily', 'journal', '伝票表示（不一致の日）'), E('journal', 'daily', '← 戻る', true),
  E('trial', 'ledgerpanel', '科目 → 元帳'), E('closing', 'ledgerpanel', '科目 → 元帳'), E('budgetcmp', 'ledgerpanel', '科目 → 資金元帳'), E('ledgerpanel', 'fundledger', '元帳の画面で開く', true), E('trend', 'ledgerpanel', '月 → 元帳', true), E('ledgerpanel', 'ledger', '元帳の画面で開く'), E('ledgerpanel', 'vedit', '訂正', true), E('ledger', 'trial', '← 戻る', true),
  E('trend', 'trendgraph', 'グラフ作成', true), E('closing', 'balgraph', '残高グラフ', true), E('trial', 'bsunbalanced', '貸借が不一致のとき', true), E('closing', 'bsunbalanced', '貸借が不一致のとき', true), E('closing', 'suff', '充実残額', true), E('suff', 'suffhist', '過去年推移'), E('suff', 'suffwarn', '貸借が不一致のとき', true),
  E('auditm', 'auditexp', '説明／結果詳細', true), E('auditm', 'auditset', '決算チェック設定'), E('auditset', 'auditrange', '設定／表示'), E('auditm', 'auditrange', '項目名', true), E('auditm', 'printflow', '結果印刷', true),
  E('printc', 'printflow', '中区分 › 帳票を選ぶ'), E('printflow', 's-allocout', '自動按分出力の設定を開く', true), E('printflow', 'preview', 'プレビュー', true), E('printflow', 'saveas', 'CSV／Excel／PDF', true), E('printc', 'printflow', 'まとめて印刷', true), E('printc', 'appendix', '中区分「別紙」'), E('appendix', 'printflow', '印刷', true), E('appendix', 'notetablepick', '注記 › 表挿入', true), E('appendix', 'notetables', '注記 › 表編集', true), E('printflow', 'commonprint', '決算書 共通印刷設定を開く', true), E('printc', 'commonprint', '決算書 共通印刷設定', true),
  E('s-update', 'division', '完了後：会計期間を開く', true), E('s-update', 's-backup', 'バックアップの確認', true),
  E('s-env', 'importexport', 'インポート／エクスポート'), E('appendix', 'importexport', 'インポート／エクスポート', true), E('s-vendor', 'importexport', 'インポート／エクスポート', true), E('s-summary', 'importexport', 'インポート／エクスポート', true),
  E('s-acct', 's-attached', 'その他の設定', true), E('s-carry', 'printflow', '収支分析表を印刷', true), E('s-deprlink', 's-acct', '科目設定で確認', true), E('s-deprlink', 'dep', '減価償却を開く', true), E('s-env', 'commonprint', '決算書 共通印刷設定を開く', true), E('auditset', 's-attached', '1年基準科目', true),
  E('s-template', 'template', '伝票入力で呼出', true), E('s-alloc', 'alloc', '伝票入力で呼出', true),
  E('template', 'saveastpl', '入力中の伝票を定型に登録', true), E('vedit', 'saveastpl', '連続定型に登録', true),
  E('printflow', 'innergraph', '設定・編集タブ（内訳グラフ）', true), E('printflow', 'subpick', '設定・編集タブ（補助簿）', true), E('printflow', 'anpick', '伝票を選ぶ（収支分析表）', true),
  E('petty', 'pettyrow', '行の「挿入」「編集」', true), E('petty', 'pettyset', '小口の設定', true), E('petty', 'pettydenom', '印刷 ▾', true), E('petty', 'cashlink', '会計連動', true), E('petty', 'cashunagg', '集計取消', true), E('petty', 'pettyprint', '印刷 ▾ › 集計内訳表／仕訳伝票', true), E('petty', 'pettybook', '印刷 ▾ › 小口現金出納帳', true), E('pettybook', 'pettyset', '出納帳設定', true), E('bank', 'bankset', '預金の設定', true), E('dep', 'depprint', '機能一覧の帳票／印刷 ▾', true), E('dep', 'depledger', '機能一覧から選ぶ'), E('dep', 'depequips', '機能一覧から選ぶ'), E('dep', 'depdisposal', '機能一覧から選ぶ'), E('dep', 'deptransfer', '機能一覧から選ぶ'), E('dep', 'depclosing', '機能一覧から選ぶ'), E('depledger', 'depdisposal', '選んだ資産を 除却・売却・移管へ', true), E('depledger', 'depasset', '固定資産を登録／全項目手入力で登録／変更', true), E('dep', 's-depenv', '環境設定（歯車）', true), E('depequips', 'depequip', '備品を登録／行の「変更」', true), E('depdisposal', 'depmove', '移管先を選んで移管', true), E('depasset', 'depcapex', '資本的支出', true), E('depasset', 'depequip', '一覧パネル › 備品の鉛筆', true), E('s-depenv', 'depdatesplit', '取得年月日指定', true), E('depclosing', 'depslip', '伝票を作成する', true), E('bank', 'cashlink', '会計連動', true), E('cashlink', 'cashlinkwarn', '連動済みの期間と重なるとき', true), E('cashlinkwarn', 'cashslip', '続ける', true), E('cashlink', 'cashslip', '連動のあと・「伝票を見る」', true),
  E('bank', 'bankswitch', '区分の切替', true), E('bank', 'pettyrow', '行の「挿入」「編集」', true), E('s-vendor', 'vendordel', '削除', true),
  E('usersettings', 'login', 'ログアウト（確認なし）', true), E('usersettings', 'accessdenied', '利用できる機能にない画面', true), E('s-fin', 'unsavedconfirm', '未保存のまま移動', true), E('s-carry', 'unsavedconfirm', '未保存のまま移動', true), E('s-deprlink', 'unsavedconfirm', '未保存のまま移動', true),
  E('e-voucher', 'dep', '固定資産科目の登録時', true),
];

/* ---------------- レイアウト ---------------- */
const NW = 176, NH = 92;      // ページのアートボード
const DW = 176, DH = 60;      // ダイアログ・モーダル
const GAP_X = 18, GAP_Y = 30, PAD = 22, HEAD = 40;
const COLS = 4;               // フレーム内の列数
const FRAME_COLS: string[][] = [ // キャンバス上のフレーム配置（列ごと）
  ['start', 'home', 'user'],
  ['entry', 'ledger', 'trend'],
  ['compare', 'audit', 'print'],
  ['settings', 'cash', 'dep'],
];
interface Placed { node: Node; x: number; y: number; w: number; h: number }
interface Frame { group: Group; x: number; y: number; w: number; h: number }
function layout(): { placed: Placed[]; frames: Frame[]; width: number; height: number } {
  const placed: Placed[] = []; const frames: Frame[] = [];
  const frameW = PAD * 2 + COLS * NW + (COLS - 1) * GAP_X;
  let colX = 40;
  let maxH = 0;
  FRAME_COLS.forEach((keys) => {
    let y = 40;
    keys.forEach((gk) => {
      const g = GROUPS.find((x) => x.key === gk)!;
      const nodes = NODES.filter((n) => n.group === gk);
      // ページを先に、ダイアログ類を後に並べる
      const ordered = [...nodes.filter((n) => n.kind === 'page' || n.kind === 'panel'), ...nodes.filter((n) => n.kind !== 'page' && n.kind !== 'panel')];
      let cx = 0, cy = HEAD + PAD, rowH = 0;
      ordered.forEach((n) => {
        const w = n.kind === 'page' ? NW : DW; const h = n.kind === 'page' ? NH : n.kind === 'panel' ? NH : DH;
        if (cx + w > COLS * NW + (COLS - 1) * GAP_X + 1) { cx = 0; cy += rowH + GAP_Y; rowH = 0; }
        placed.push({ node: n, x: colX + PAD + cx, y: y + cy, w, h });
        cx += w + GAP_X; rowH = Math.max(rowH, h);
      });
      const fh = cy + rowH + PAD;
      frames.push({ group: g, x: colX, y, w: frameW, h: fh });
      y += fh + 48;
    });
    maxH = Math.max(maxH, y);
    colX += frameW + 70;
  });
  return { placed, frames, width: colX + 40, height: maxH + 40 };
}

const KIND_LABEL: Record<Kind, string> = { page: 'ページ', modal: 'モーダル', dialog: 'ダイアログ', panel: 'パネル', external: '外部サイト' };
const KIND_STYLE: Record<Kind, CSSProperties> = {
  page: { background: '#fff', border: '1px solid #c9d3dc' },
  modal: { background: '#f3f6fa', border: '1px dashed #8fa3b8' },
  dialog: { background: '#fbfcfd', border: '1px dashed #b3bcc5' },
  panel: { background: '#eef6f1', border: '1px solid #9fc9b3' },
  external: { background: '#fff7e6', border: '1px dashed #d8b36a' },
};

/* ---------------- 本体 ---------------- */
export function FlowMapPage() {
  const { placed, frames, width, height } = useMemo(layout, []);
  const byId = useMemo(() => Object.fromEntries(placed.map((p) => [p.node.id, p])), [placed]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 0.6 });
  const [hover, setHover] = useState<string | null>(null);
  const [showWeak, setShowWeak] = useState(true);
  const [kinds, setKinds] = useState<Record<Kind, boolean>>({ page: true, modal: true, dialog: true, panel: true, external: true });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const fit = () => {
    const el = wrapRef.current; if (!el) return;
    const k = Math.min(el.clientWidth / width, el.clientHeight / height, 1.2);
    setView({ k, x: (el.clientWidth - width * k) / 2, y: (el.clientHeight - height * k) / 2 });
  };
  useEffect(() => { fit(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const el = wrapRef.current; if (!el) return;
    const px = cx ?? el.clientWidth / 2, py = cy ?? el.clientHeight / 2;
    setView((v) => { const k = Math.min(2.5, Math.max(0.2, v.k * factor)); return { k, x: px - (px - v.x) * (k / v.k), y: py - (py - v.y) * (k / v.k) }; });
  };
  useEffect(() => {
    const el = wrapRef.current; if (!el) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.1 : 0.9, e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === '+' || e.key === '=') zoomAt(1.2); else if (e.key === '-') zoomAt(0.8); else if (e.key === '0') fit(); };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openNode = (n: Node) => {
    if (n.url) { window.open(n.url, n.kind === 'external' ? '_blank' : '_self', 'noopener'); return; }
    if (n.open) window.open(`${window.location.pathname}?open=${encodeURIComponent(n.open)}`, '_blank', 'noopener');
  };
  const edges = EDGES.filter((e) => (showWeak || !e.weak) && byId[e.from] && byId[e.to] && kinds[byId[e.from].node.kind] && kinds[byId[e.to].node.kind]);
  const related = (id: string) => edges.filter((e) => e.from === id || e.to === id);
  const hot = hover ? new Set(related(hover).flatMap((e) => [e.from, e.to])) : null;

  const path = (e: Edge) => {
    const a = byId[e.from], b = byId[e.to];
    const ax = a.x + a.w, ay = a.y + a.h / 2, bx = b.x, by = b.y + b.h / 2;
    const leftward = bx < ax - 10;
    const sx = leftward ? a.x : ax, tx = leftward ? b.x + b.w : bx;
    const dx = Math.max(40, Math.abs(tx - sx) / 2) * (leftward ? -1 : 1);
    return { d: `M${sx},${ay} C${sx + dx},${ay} ${tx - dx},${by} ${tx},${by}`, mx: (sx + tx) / 2, my: (ay + by) / 2 - 6 };
  };
  const btn: CSSProperties = { padding: '6px 10px', border: '1px solid #cfd8e0', borderRadius: 8, background: '#fff', fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', color: '#3d4a56' };
  const counts = { page: NODES.filter((n) => n.kind === 'page').length, other: NODES.filter((n) => n.kind !== 'page').length };

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: '#e9edf1', fontFamily: "'Noto Sans JP', sans-serif", color: '#22303c' }}>
      {/* ツールバー */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', background: '#fff', borderBottom: '1px solid #dde4ea', flexWrap: 'wrap' }}>
        <div style={{ fontFamily: "'Zen Kaku Gothic New', sans-serif", fontWeight: 700, fontSize: 16 }}>画面遷移図</div>
        <span style={{ fontSize: 12, color: '#7a8794' }}>Web チャッピー プロトタイプ　ページ {counts.page}／ダイアログ等 {counts.other}</span>
        <HelpTip text={['ドラッグで移動します', 'ホイールで拡大・縮小します', 'クリックで画面を開きます']} />
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
            <label key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#48565f', padding: '3px 8px', borderRadius: 8, ...KIND_STYLE[k], cursor: 'pointer' }}>
              <input type="checkbox" checked={kinds[k]} onChange={(e) => setKinds({ ...kinds, [k]: e.target.checked })} />{KIND_LABEL[k]}
            </label>
          ))}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#48565f' }}><input type="checkbox" checked={showWeak} onChange={(e) => setShowWeak(e.target.checked)} />細い矢印（補助的な遷移）も表示</label>
          <span style={{ width: 1, height: 20, background: '#e2e8ee' }} />
          <button type="button" onClick={() => zoomAt(0.8)} style={btn}>－</button>
          <span style={{ fontSize: 14, width: 44, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>{Math.round(view.k * 100)}%</span>
          <button type="button" onClick={() => zoomAt(1.25)} style={btn}>＋</button>
          <button type="button" onClick={fit} style={btn}>全体</button>
          <button type="button" onClick={() => setView({ x: 20, y: 20, k: 1 })} style={btn}>100%</button>
          <span style={{ width: 1, height: 20, background: '#e2e8ee' }} />
          <button type="button" onClick={() => goStatic('features')} style={btn}>機能一覧</button>
          <button type="button" onClick={backToApp} style={{ ...btn, background: '#1f7a52', color: '#fff', border: 'none' }}>システムへ戻る</button>
        </div>
      </div>

      {/* キャンバス */}
      <div
        ref={wrapRef}
        onMouseDown={(e) => { if ((e.target as HTMLElement).closest('[data-node]')) return; drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }; }}
        onMouseMove={(e) => { if (!drag.current) return; setView((v) => ({ ...v, x: drag.current!.vx + e.clientX - drag.current!.x, y: drag.current!.vy + e.clientY - drag.current!.y })); }}
        onMouseUp={() => { drag.current = null; }}
        onMouseLeave={() => { drag.current = null; }}
        style={{ flex: 1, position: 'relative', overflow: 'hidden', cursor: drag.current ? 'grabbing' : 'grab', backgroundImage: 'radial-gradient(#cfd6dd 1px, transparent 1px)', backgroundSize: `${24 * view.k}px ${24 * view.k}px`, backgroundPosition: `${view.x}px ${view.y}px` }}
      >
        <div style={{ position: 'absolute', left: 0, top: 0, width, height, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: '0 0' }}>
          {/* フレーム（分類） */}
          {frames.map((f) => (
            <div key={f.group.key} style={{ position: 'absolute', left: f.x, top: f.y, width: f.w, height: f.h, border: `1.5px solid ${f.group.color}33`, background: '#f7f9fb', borderRadius: 14 }}>
              <div style={{ position: 'absolute', left: 14, top: -14, display: 'flex', alignItems: 'baseline', gap: 8, padding: '3px 10px', background: f.group.color, color: '#fff', borderRadius: 8, fontSize: 14, fontWeight: 800, whiteSpace: 'nowrap' }}>
                {f.group.title}{f.group.note && <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.9 }}>{f.group.note}</span>}
              </div>
            </div>
          ))}
          {/* 矢印 */}
          <svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none', overflow: 'visible' }}>
            <defs>
              <marker id="fm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5b6773" /></marker>
              <marker id="fm-arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#1f7a52" /></marker>
            </defs>
            {edges.map((e, i) => {
              const p = path(e);
              const isHot = !!hover && (e.from === hover || e.to === hover);
              const dim = !!hover && !isHot;
              return (
                <g key={i} opacity={dim ? 0.12 : 1}>
                  <path d={p.d} fill="none" stroke={isHot ? '#1f7a52' : e.weak ? '#9aa5b1' : '#5b6773'} strokeWidth={isHot ? 2.4 : e.weak ? 1.1 : 1.8} strokeDasharray={e.weak ? '5 4' : undefined} markerEnd={`url(#${isHot ? 'fm-arrow-hot' : 'fm-arrow'})`} />
                  {e.label && (isHot || !hover) && (!e.weak || isHot || view.k > 0.8) && (
                    <g>
                      <rect x={p.mx - e.label.length * 5.6 - 5} y={p.my - 9} width={e.label.length * 11.2 + 10} height={17} rx={4} fill="#fff" stroke={isHot ? '#1f7a52' : '#dde4ea'} />
                      <text x={p.mx} y={p.my + 3.5} textAnchor="middle" fontSize={12} fill={isHot ? '#1f7a52' : '#5b6773'} fontWeight={isHot ? 700 : 500}>{e.label}</text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
          {/* アートボード */}
          {placed.filter((p) => kinds[p.node.kind]).map((p) => {
            const n = p.node;
            const dim = !!hot && !hot.has(n.id) && hover !== n.id;
            const isPage = n.kind === 'page' || n.kind === 'panel';
            return (
              <div key={n.id} data-node={n.id} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)} onClick={() => openNode(n)} title={(n.note ? n.note + '　' : '') + (n.open ? `クリックで「${displayName(n.open)}」を開く` : n.url ? 'クリックで開く' : '')}
                style={{ position: 'absolute', left: p.x, top: p.y, width: p.w, height: p.h, cursor: n.open || n.url ? 'pointer' : 'default', opacity: dim ? 0.3 : 1, transition: 'opacity .12s' }}>
                {/* Figma のアートボード名のように枠の上に名前 */}
                <div style={{ position: 'absolute', left: 0, top: -17, fontSize: 12, fontWeight: 700, color: hover === n.id ? '#1f7a52' : '#5b6773', whiteSpace: 'nowrap', maxWidth: p.w + 60, overflow: 'hidden', textOverflow: 'ellipsis' }}>{n.label}</div>
                <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', borderRadius: 6, boxShadow: hover === n.id ? '0 0 0 2px #1f7a52, 0 8px 20px rgba(30,50,70,.18)' : '0 2px 6px rgba(30,50,70,.08)', overflow: 'hidden', ...KIND_STYLE[n.kind] }}>
                  {isPage ? (
                    <>
                      <div style={{ height: 10, background: '#dfe6ec', borderBottom: '1px solid #cfd8e0' }} />
                      <div style={{ display: 'flex', gap: 3, padding: '4px 6px' }}>{[0, 1, 2, 3].map((i) => <span key={i} style={{ width: 22, height: 4, borderRadius: 2, background: i === 0 ? '#1f7a52' : '#cfd8e0' }} />)}</div>
                      <div style={{ margin: '2px 6px', height: 36, borderRadius: 3, background: '#f1f4f6', border: '1px solid #e2e8ee', padding: 4, display: 'grid', gap: 3 }}>{[0, 1, 2].map((i) => <span key={i} style={{ height: 4, borderRadius: 2, background: '#dfe6ec', width: `${90 - i * 20}%` }} />)}</div>
                      <div style={{ position: 'absolute', right: 6, bottom: 5, fontSize: 12, color: '#9aa5b1' }}>{KIND_LABEL[n.kind]}</div>
                    </>
                  ) : (
                    <>
                      <div style={{ padding: '6px 8px', fontSize: 12, fontWeight: 700, color: '#48565f', lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{n.note ?? n.label}</div>
                      <div style={{ position: 'absolute', right: 6, bottom: 4, fontSize: 12, color: '#9aa5b1' }}>{KIND_LABEL[n.kind]}</div>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        {/* 凡例 */}
        <div style={{ position: 'absolute', left: 14, bottom: 14, background: '#fff', border: '1px solid #dde4ea', borderRadius: 10, padding: '8px 12px', fontSize: 12, color: '#5b6773', display: 'grid', gap: 4, boxShadow: '0 6px 18px rgba(30,50,70,.1)' }}>
          <div><span style={{ display: 'inline-block', width: 26, height: 0, borderTop: '2px solid #5b6773', verticalAlign: 'middle', marginRight: 6 }} />主な遷移（操作名つき）</div>
          <div><span style={{ display: 'inline-block', width: 26, height: 0, borderTop: '1.5px dashed #9aa5b1', verticalAlign: 'middle', marginRight: 6 }} />補助的な遷移（ダイアログを開くなど）</div>
          <div style={{ color: '#9aa5b1' }}>アートボードにマウスを乗せると関係する矢印だけ強調。キー：＋／－で拡大縮小、0 で全体</div>
        </div>
      </div>
      <div style={{ padding: '4px 14px', fontSize: 12, color: '#8290a0', background: '#fff', borderTop: '1px solid #eef2f5' }}>{COPYRIGHT}</div>
    </div>
  );
}
