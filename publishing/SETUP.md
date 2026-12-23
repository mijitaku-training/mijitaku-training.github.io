# 身仕度 編集室（トレーニング用・未稼働）

## 確認できている状態
- GitHubログインの接続確認は利用者の画面で成功。
- このディレクトリの予約公開機能は開発中。PUBLICATION_ENABLED は false。
- 公式サイト、公開済み号、Cloudflareの秘密情報は変更しない。

## 実装
- WebPの連番・画像読込・容量チェックと既存ビューアを使ったプレビュー。
- 認証と書込み権限の再確認。画像を1枚ずつGitHubへ保存し、署名付きの保存情報を最後にまとめて予約登録。
- 予約登録は画像・manifestを一つのGitコミットで確定。再送時は同じrevisionを使う。
- 一覧・取消・日時変更API・手動公開。日時は日本時間で入力。
- GitHub Actionsは15分ごとに期限到来を確認。実際の起動は遅れる可能性がある。
- 公開処理を直列化し、最新版への通常pushのみ使用。競合時は上書きせず失敗。
- 画像は版ごとに別フォルダへ保存。既刊の意図しない重複登録、差し替え元の変更を検出。
- サイトの目録と各画像の内容を確認するまで「公開済み」にしない。

## 配置
Worker: mijitaku-editor-api.achievement1229.workers.dev
Repository: mijitaku-training/mijitaku-training.github.io
既存Secrets GITHUB_CLIENT_SECRET / SESSION_SECRET を保持し、Gitやチャットへ転記しない。
wrangler.jsonc の assets を含めてデプロイする。OAuth callbackは /auth/callback。
.github/workflows/publish-reservations.yml をmainに配置すると予約処理が動く。

## 公開機能を有効にする前に必要な確認
1. 最新の公式ビューアとの表示差分を確認（現在のプレビューは手元のビューア由来）。
2. Workerをassets込みで配置し、スマートフォンでWebPプレビューと認証を確認。
3. 試験用予約でアップロード、取消、日時変更、手動公開、予約実行を確認。
4. ActionsからPagesビルド要求が成功し、実際の誌面反映が確認できること。
5. 通信切断・同時実行で重複公開しないことをGitHub上で確認。

## 残るUI
日時変更APIの画面、既刊差し替え・比較画面、公式サイト編集室への移設。
現時点で完成版として案内しない。未公開画像も公開リポジトリ内で閲覧可能になる仕様。
