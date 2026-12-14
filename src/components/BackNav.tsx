// 画面の中のボタン・リンクから別の画面へ移ったときの「← ○○へ戻る」（全画面共通）
//   左のメニューや上部のメニューから開いたときは出さない（ヘッダーの「各種設定」から開いたときは出す）。戻るボタンで戻ると、さらに前の画面への戻るボタンになる。
//   ボタンはどの画面でもタイトルの右横に出す（TitleBack。確認メモ #571）。タイトルのない画面だけ、上部のアプリバーの左端に出す。

import { createContext, useContext, useLayoutEffect } from 'react';
import { displayName } from '../data';

export interface BackNavValue {
  /** 戻り先の画面（なければ null） */
  from: string | null;
  back: () => void;
  /** タイトルの右横に戻るボタンを出しているあいだ true（アプリバーの戻るボタンを出さない） */
  claim: (on: boolean) => void;
}
export const BackNavContext = createContext<BackNavValue>({ from: null, back: () => undefined, claim: () => undefined });
export const useBackNav = () => useContext(BackNavContext);

/** タイトルの右横に戻るボタンを出していることを知らせる */
export function useBackClaim(active: boolean) {
  const { claim } = useBackNav();
  useLayoutEffect(() => {
    if (!active) return undefined;
    claim(true);
    return () => claim(false);
  }, [active, claim]);
}

/** 戻るボタン（固定資産の登録の「← 戻る」と同じ形） */
export function BackButton({ from, onBack, accent, hint }: { from: string; onBack: () => void; accent: string; hint?: string }) {
  return (
    <button type="button" className="btn-outline" data-back-to={from} onClick={onBack} title={hint ?? `${displayName(from)}の画面へ戻ります`}
      style={{ padding: '4px 12px', border: '1px solid ' + accent, borderRadius: 8, background: '#fff', color: accent, fontSize: 14, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap', flex: 'none' }}>
      ← {displayName(from)}へ戻る
    </button>
  );
}

/** タイトルの右横に置く戻るボタン。画面が独自の戻り先（spec）を持つときはそちらを優先する */
export function TitleBack({ accent = '#1f7a52', spec }: { accent?: string; spec?: { from: string; onBack: () => void; hint?: string } | null }) {
  const nav = useBackNav();
  const from = spec?.from ?? nav.from;
  useBackClaim(!!from);
  if (!from) return null;
  return <span data-title-back style={{ display: 'inline-flex', marginLeft: 12, verticalAlign: 'middle', lineHeight: 1.4, letterSpacing: 0 }}><BackButton from={from} onBack={spec?.onBack ?? nav.back} accent={accent} hint={spec?.hint} /></span>;
}
