// ホーム：機能から探す（検索ボックス＋全機能の一覧）／FAQ／バナースペース
//   お気に入りメニューの枠は、機能一覧の星で登録済みが分かるようになったのでなくした（左のメニュー列の「お気に入りメニュー」は残す）。
//   「調査・チェック」の枠は、機能一覧ができたのでなくした。仕訳数・日次調査・決算調査は機能一覧と左のメニューの「調査・チェック」から開く（確認メモ #242・#566）。
//   表示するメニューと最初に表示する画面は、ヘッダーの「各種設定」›「ホーム画面表示オプション」で選ぶ（確認メモ #152）。
//   お知らせはヘッダーのベルへ（#151）、預金残高は「推移・分析」›「預金残高」へ移した（#149）。「伝票入力をはじめる」ボタンは廃止（#150）。
//   年度更新の時期の案内はヘッダーへ（確認メモ #588）、よくある質問はヘッダーのアイコンへ（#585）移した。年度更新の枠もホームには出さない（#584）。

import { useState } from 'react';
import { ToastView, useToast } from './Toast';
import { FinderPanel } from './FunctionFinder';
import { useSession } from '../store/session';

interface Props {
  variant: 'form' | 'sheet';
  accent: string;
  onNavigate: (label: string) => void;
}

export function HomePage({ variant, accent, onNavigate }: Props) {
  // 機能一覧を検索で絞り込んでいる間は、バナーを隠して該当する機能だけを見せる
  const [searching, setSearching] = useState(false);
  const s = useSession();
  const toast = useToast();
  const isSheet = variant === 'sheet';

  return (
    <main style={{ flex: 1, minWidth: 0, padding: isSheet ? '20px 24px 24px' : '16px 28px 20px', display: 'flex', justifyContent: 'center' }}>
      <ToastView msg={toast.msg} />
      <div style={{ width: '100%', maxWidth: isSheet ? 'none' : 1280, display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* 機能一覧：見出し（ホーム・年度・区分）と検索ボックスはこの一覧のタイトル部に置く。分類が多いので、2列の上に横幅いっぱいで置く */}
        <FinderPanel accent={accent} onNavigate={onNavigate} onSearch={setSearching} />

        {/* バナースペース（横に並べる） */}
        {!searching && s.homeSections.banners && <section data-home-banners style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
            {[['バナースペース①', 336, 120], ['バナースペース②', 336, 120], ['バナースペース③', 336, 120]].map(([label, w, h]) => (
              <div key={label as string} style={{ height: h as number, border: '2px dashed #cfd8e0', borderRadius: 12, background: 'repeating-linear-gradient(45deg, #fbfcfd, #fbfcfd 10px, #f3f6f9 10px, #f3f6f9 20px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#9aa5b1', fontSize: 14, fontWeight: 700 }}>
                {label}
                <span style={{ fontSize: 12, fontWeight: 500 }}>{w}×{h} 想定・画像差し替え可</span>
              </div>
            ))}
        </section>}
      </div>

    </main>
  );
}
