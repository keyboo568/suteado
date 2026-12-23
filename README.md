# 捨てアド帳

使い捨てメールアドレスの生成と用途メモを管理する、1人用のWebページ。GitHub Pages だけで動く。
アドレス・メモ・ドメインはこのリポジトリには入らず、別の非公開リポジトリの `addresses.json` に保存する。

前提：ドメイン側で「全アドレス宛のメールをまとめて転送」する設定が済んでいること。

## 準備
1. 非公開リポジトリ `suteado-data` を作る（README 付き）
2. Fine-grained personal access token を作る（対象は `suteado-data` だけ、Contents を Read and write）
3. ページ右上のボタンから、ドメイン・ユーザー名・リポジトリ名・トークンを入れる（端末ごとに1回）

## 版
- 1.00 初版
