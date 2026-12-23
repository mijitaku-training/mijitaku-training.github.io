# 身仕度 編集室（トレーニング用）

## 接続先
- 編集室: https://mijitaku-editor-api.achievement1229.workers.dev/
- Repository: mijitaku-training/mijitaku-training.github.io
- 公開先: https://mijitaku-training.github.io/
- 公式サイトは変更していない。
- Secrets GITHUB_CLIENT_SECRET / SESSION_SECRET はCloudflareに保持し、Gitやチャットへ転記しない。

## 2026-12-23の確認結果
- GitHubログイン後、Workerの実際の予約一覧APIで書込み権限確認と一覧取得に成功。
- 実際のGitHubでWebP保存、予約保存、同じrevisionの再送、取消を確認。
- 手動起動した公開処理でPagesビルド要求に成功。公開カタログと全ページの内容照合を通過した予約はpublishedになる。
- 2000-01のテスト号は公開サイトのビューアで2ページとも1600×2263画像を読み込み、ページ送りを確認。
- プレビューの表示処理は現在の公式ビューアと同じ。編集室用の画像URL・設定入力・解析送信抑止だけを変更している。
- 「今すぐ公開」が他の期限到来済み予約を巻き込まないよう修正。関連する12テストが成功。
- Workerの表示修正をデプロイ済み（c998e96f）。PUBLICATION_ENABLEDはまだfalse相当（未設定）。
- 時刻によるGitHub schedule起動は確認待ち。2000-05の予約を自動起動検証用に保存してある。
- クラウドブラウザの/app.jsアクセス制限により、編集画面からのファイル選択→保存は未検証。スマートフォンではログイン済み表示まで利用者が確認済み。

## 動作
- p-01.webpからの連番、画像読込み、1枚10MB・合計150MB・最大300ページを確認する。
- 画像を1枚ずつ保存し、画像と予約manifestを一つのGitコミットで確定する。
- 予約日時は日本時間で入力。API内部はUTC。
- GitHub Actionsは毎時11・26・41・56分に期限到来を確認する。起動遅延があるため時刻の保証はない。
- 今すぐ公開は指定revisionのみ処理し、取消済み・公開済みは再公開しない。
- 公開処理は同一concurrency groupで直列化する。通常pushを使い競合時は上書きしない。
- サイトの目録と各画像が反映されるまで公開済みにしない。
- 未公開画像も公開GitHubリポジトリ内で閲覧できる仕様。

## 検証用データ
Test training publicationワークフローのreserveで、2000-01、2000-03、2000-05の順に各2ページを作る。それぞれ別の取消用予約も作る。
cleanupは公開検証が済んだテスト号を一覧から外す。既存の最新号・記事・画像は維持し、テスト結果の記録も残す。
確認前の予約や他の号が混在する場合は、公開済み状態とフォルダ一致を検証して停止する。

## 配置と残る確認
wrangler.jsoncのassetsを含めて配置するか、node publishing/scripts/build-worker.mjsで単一Workerを生成してCloudflareのコード編集から配置する。
OAuth callbackは/auth/callback。既存のSecretsは維持する。
自動起動と実サイトの全ページ照合、テスト号cleanupと一覧からの消去を確認した後、PUBLICATION_ENABLEDをtrueとして予約保存を有効化する。
日時変更APIの画面、既刊差し替え・比較画面、公式サイト編集室への移設は残る作業。

## 2026-12-23 22:05 JSTの追記
- 22:03 JST、定期起動時刻のみを11・26・41・56分へ変更（commit 279fbd2d3518b8662aae4f48fd3aa0f24daf0a94）。変更前のschedule実行は0件。設定更新による復旧はまだ未確認。
- テスト3だけを指定した手動実行 https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51339204254 が成功。12テスト成功（失敗0）、目録と全2ページの画像照合を通過し、2000-03は22:04:51 JSTにpublishedとなった。
- 手動実行後も2000-05はreservedを維持。自動検証用なので手動公開しない。2000-01・2000-03はpublished、2000-02・2000-04・2000-06はcancelled。
- 次はevent=scheduleの履歴とテスト5のpublished、実サイト全ページ、取消号の未掲載と最新2026-12維持を確認し、その後cleanupする。検証待ちのためPUBLICATION_ENABLEDはfalseのまま。
- verify-publication.mjsは実サイト反映前ならPagesビルドを要求し、次の実行で再確認する。workflow成功だけでは公開完了としない。
