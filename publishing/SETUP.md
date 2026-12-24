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

## 2026-12-24 00:55 JST: 定期起動未確認・代替案は承認待ち
- GitHub API actions/runs?event=schedule は0件、テスト5はreserved。cron更新から約2時間52分、予約時刻から約4時間21分経過。原因は未確定。これ以上、待機とcron時刻変更だけを繰り返さない。
- Cloudflare実設定を読取り確認。現在の変数はGITHUB_CLIENT_ID / REPOSITORY、SecretsはGITHUB_CLIENT_SECRET / SESSION_SECRETのみ。Cronトリガーとバインディングは未設定。秘密値は閲覧・出力していない。バックグラウンド用GitHub認証は現在のWorkerに未登録。
- 提案（未実装・未デプロイ）: 既存Workerへscheduledハンドラーを追加し、15分間隔でGitHubの既存publish-reservations.ymlをref=main、revision指定なしで呼び出す。宛先はトレーニングrepositoryに固定する。期限判定・直列化・取消除外・実サイト画像照合は既存workflowを再利用する。
- 承認が必要な変更: トレーニングrepositoryだけを対象にした期限付きfine-grained PATを新規発行し、Actions: read/write（Metadataの必須readを含む）を付与、Cloudflareに新しいSecretとして保存する。公開処理を起動できる権限の追加となる。既存ログイン用Secrets・認証権限は変更しない。PATをチャットやGitに記載しない。発行可否・組織承認の必要性は設定時に確認する。
- 承認後の実装: scheduled処理は既定で無効の専用変数で制御、認証未設定なら失敗終了、リクエストにタイムアウトを設定し、ログには実行時刻・HTTPステータス・実行IDだけを記録する。送信先・ref・revisionなし・無効時不送信・非2xx/タイムアウトをテストする。Cronと認証の設定・稼働は承認後に行う。
- 代替方式の成功条件: Cloudflareの実際のscheduledイベント記録と対応するGitHub workflow_dispatch実行を突き合わせ、テスト5のpublished・全2ページ一致・取消号未掲載・最新2026-12維持を確認。GitHubのschedule成功とは表現せず、人が手動実行した結果とも区別する。
- その後cleanup→実サイト一覧確認→PUBLICATION_ENABLED=trueの順。未検証のため現時点ではすべて未実施。UIファイル選択→保存E2Eも引き続き未確認。
- 参照: https://developers.cloudflare.com/workers/configuration/cron-triggers/ および https://docs.github.com/en/rest/actions/workflows#create-a-workflow-dispatch-event

## 2026-12-24: 代替定期起動の実装・本人確認待ち
- 利用者から、トレーニングrepository限定・期限付き・Actions read/writeの新規認証をCloudflareへ保存する承認を得た。認証発行前のGitHubメール本人確認が必要なため、トークンはまだ作成・保存していない。
- scheduledハンドラーを追加し、呼出し先をトレーニングrepositoryのpublish-reservations.yml / mainに固定。revisionを送らず、期限判定は既存workflowで行う。専用変数SCHEDULED_PUBLICATION_ENABLED=trueの場合だけ送信する。認証Secret名はPUBLICATION_GITHUB_TOKEN。
- Worker変更commit: 276a96d034038adb9d28cc987458345734155312。テスト追加commit: 8d7f7af9d20f894d82a9147695c1e34e5630fa42。wrangler設定commit: a318425f824f01c1b4df0aa4f23a0702870e978f。GitHubへ保存した3ファイルがローカル検証済み内容と一致した。
- ローカルで18テスト成功（既存12＋新規6）。固定宛先・main・revisionなし、無効時の不送信、認証不足/宛先違いの停止、HTTPエラー/タイムアウト、認証値を含まないログを確認。実際の定期起動成功を意味しない。
- CloudflareのアクティブWorkerを62af8203へ更新。既存の静的ファイル経路とログイン処理を保ち、scheduledハンドラーだけ追加。既存Secretsは変更なし。定期起動フラグは未設定=false相当、Cron未設定のため自動起動はまだ停止状態。
- 再確認時点でもGitHub scheduleは0件、テスト5はreserved。テスト5の手動公開、cleanup、PUBLICATION_ENABLED=trueへの変更は未実施。
- 次: メール本人確認→期限付きfine-grained PATの対象/権限確認と発行→Cloudflare Secret保存→15分間隔Cronと専用フラグの有効化→実際のscheduledログとGitHub実行IDを照合。その後、既定の実サイト検証・cleanup・予約保存有効化を行う。UIファイル選択→保存E2Eは引き続き未確認。

## 2026-12-24 04:48 JST: GitHub定期起動を実証、最終確認待ち
- event=scheduleの初回実行 https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51420272600 が04:34:35 JSTに開始、04:34:54にsuccess。job 158886790323で18テスト成功、IMMEDIATE_REVISIONは空。人による手動実行ではない。
- テスト5は04:34:47 JSTにprocessingへ更新（catalogue更新commit da57077）。初回verifyは実サイト反映待ちとなりPagesビルドを要求した。publishedの記録は次の自動実行待ち。
- 04:47 JSTの実サイトGETで2000-05・全2ページ・正しいfolderを確認。両ページは各485848 bytes、保存元の画像とバイト一致（SHA-256 727d29063bebb6af8a6f2de3bd64bf9dfb359cfebc80df035581dd260ced940d）。ビューアでも両ページ1600×2263の読み込みとページ送りを確認。
- 取消済み2000-02/04/06は実サイト目録に存在せず、最新は2026-12を維持。テスト1/3はpublished、2/4/6はcancelled。
- GitHub定期起動が動いたため、まず既存方式の最終確認を進める。Cloudflare代替は62af8203にコード配置済みだが無効のまま。新規トークンの発行・保存はまだ行っていない。
- 次の自動実行でテスト5のpublishedを確認後、Test training publicationのcleanup（1/3/5のみ）→実サイトの一覧確認→PUBLICATION_ENABLED=trueとwrangler.jsoncの同期。現時点ではいずれも未実施。UIファイル選択→保存E2Eは引き続き未確認。


## 2026-12-24 06:55 JST: 次の定期実行なし・代替起動の本人操作待ち

- GitHub connectorでactions/runs?event=scheduleを再確認。計1件で、04:34:35 JSTのrun 51420272600以降の起動はない。初回から約2時間20分経過し、テスト5はprocessingのまま。手動公開やcron変更の繰返しは行っていない。
- 既定の待機期限06:34 JSTを超えたため、承認済みのCloudflare代替起動へ進む準備をした。新規fine-grained PATのフォームはowner=mijitaku-training、対象=mijitaku-training.github.ioのみ、Actions read/write（必須Metadata read）、期限2027-01-22に設定。まだGenerate tokenは実行していない。
- Cloudflare productionの新規変数入力欄をPUBLICATION_GITHUB_TOKEN、Secret指定で準備。値は未入力・未保存。本人がGitHubで発行し、Cloudflareの当該Secretへ直接貼り付けてデプロイする段階。トークンや確認コードをチャットやGitへ記載しない。既存Secretsは変更していない。
- 保存後はSCHEDULED_PUBLICATION_ENABLED=trueと15分間隔Cronを設定し、実scheduledログとGitHub実行IDを照合する。テスト5のpublishedを確認後、実サイト再検証→cleanup→予約保存有効化の順。現時点ではcleanup未実施、PUBLICATION_ENABLEDはfalse相当。UIファイル選択→保存E2Eも未確認。
- 継続確認は本人操作待ちで一時停止する。発行・保存完了後に再開し、手動workflow起動を自動成功の代わりにしない。


## 2026-12-24: 自動公開検証・cleanup・予約保存有効化を完了

- 2回目のGitHub event=schedule実行 https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51467348727 は08:51:06 JST開始、08:51:27にsuccess（job 159047510290）。テスト5は08:51:23.674 JSTにpublishedとなった。人による手動起動を自動成功として扱っていない。
- 10:26 JSTに実サイトを再検証。2000-05の正しいfolderと全2ページを確認し、各485848 bytes、GitHub保存元と完全一致（SHA-256 727d29063bebb6af8a6f2de3bd64bf9dfb359cfebc80df035581dd260ced940d）。ビューアの両ページ1600×2263読込みとページ送りも確認。取消済み2000-02/04/06は未掲載、最新2026-12を維持。
- Test training publicationのaction=cleanupをmainで実行: https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51482520269 （job 159098349319、10:27:20 JST開始、10:27:44にsuccess）。公開済み/folder一致を検証してテスト1/3/5だけを目録から削除。commit f62cb02be9b5178c4ada5bcfba1e47a27b92c5d3。画像とjob記録は保持。
- Pages build https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51482573740 がsuccess。実サイトsite-data.jsとBack Number画面の両方でテスト号が消え、既存14号と最新2026-12を維持したことを確認。
- 10:29:40 JST、Cloudflareの通常変数PUBLICATION_ENABLED=trueをデプロイ（active version bf011d64）。既存ログインで再認証後、実際の/api/reservationsがenabled:trueを返し、1/3/5はpublished、2/4/6はcancelledの記録を保持。publishing/wrangler.jsoncもtrueへ同期（commit 33e2858f8091b133aec24726f80c88d0796cf5d1）。
- 利用者が発行した代替起動用のPATは、承認済みの新規Secret PUBLICATION_GITHUB_TOKENへ10:24:34 JSTに暗号化保存（version 08f22c10）。秘密値はチャット・Git・ログへ出力していない。GitHub定期起動で公開完了を確認できたため、CloudflareのSCHEDULED_PUBLICATION_ENABLEDは未設定=false、Cron未設定のまま。代替方式の実起動は未検証。既存の認証・権限・Secretsおよび公式repositoryは変更なし。
- 制約: GitHub scheduleは初回04:34、次回08:51と大きく遅延したため、指定時刻どおりの起動は保証できない。UIファイル選択→保存E2Eはクラウドブラウザの/app.jsポリシー制限により未確認。API・自動公開の成功をUI成功とは表現しない。
- この一連の継続確認は完了として無効化する。


## 2026-12-24 11:12 JST: 遅延対策のCloudflare定期起動を有効化、実測待ち

- 利用者の許容遅延は約5時間。既存GitHub scheduleだけでは初回起動まで約8時間かかったため、承認済みのCloudflare方式を有効化した。従来の自動公開検証・cleanup・予約保存有効化は完了済みだが、この遅延対策の実起動検証はまだ完了していない。
- 11:03:24 JST、通常変数SCHEDULED_PUBLICATION_ENABLED=trueをデプロイ。active version 00add531（100%）。PUBLICATION_ENABLED=true、既存ログイン・Secretsは維持。すでに承認・保存済みのPUBLICATION_GITHUB_TOKENを利用する。
- Cloudflare Cronを7,22,37,52 * * * *として保存。15分ごとにtraining/mainのpublish-reservations.ymlをrevision指定なしで呼び出す。GitHub側cronは11,26,41,56分のまま。同一concurrency groupと既存の期限判定・取消除外・内容照合を共用する。Cloudflare scheduledからの呼出しはGitHub上ではworkflow_dispatchであり、GitHub scheduleとは区別する。
- wrangler.jsoncを実設定に同期: commit cf7313fc2738870e83e0a806dd22558a3b3daf84。通常変数とtriggers.cronsを確認。Cloudflare公式文書ではCron変更の反映に最大15分かかる場合があるため、設定直後の未起動を成功とは扱わない。
- 追加の独立テスト用にreserve-scheduler / cleanup-schedulerを追加。前者はテスト7（2000-07）と取消用8だけを作成、後者はpublishedとfolder一致を確認して7だけを目録から除去する。旧reserve / cleanupの1・3・5の範囲は維持。script commit 1730485abc03e7af043203ccad17947192eed95b、workflow commit 19d4bc6616878d75e3b245f36be1c67d519d217c。保存内容はローカル確認済み内容と一致。
- reserve-scheduler実行 https://github.com/mijitaku-training/mijitaku-training.github.io/actions/runs/51489005530 は11:10:27 JST開始、success（job 159119874807、計32秒）。画像保存・予約保存・再送・取消を検証。テスト7の公開予定は2026-12-24T02:12:44.931Z（11:12:44.931 JST）、revision 00000000000000000000000000000007、全2ページ。予約を作る手動実行であり、自動公開成功ではない。
- 次: 実Cloudflare scheduledログのscheduledTime/httpStatus/runIdとGitHub workflow_dispatch実行IDを照合し、7のpublished、実サイト全2ページと保存元一致、取消8および旧取消2/4/6の未掲載、最新2026-12維持を確認する。7を人の手動公開で代替しない。確認後cleanup-schedulerを実行し、実サイトから7が消えたことを確認。画像/job記録は残す。
- 自動再確認は11:45 JST以降に行い、完了・重大な支障・利用者の操作が必要な場合だけ通知する。設定後2時間を超えてもCloudflare実scheduled記録がなければ無限待機やCron変更を繰り返さず、実設定とエラーを確認して支障を報告する。完了後は再確認を停止する。
- UIファイル選択→保存E2Eは/app.jsのクラウドブラウザ制限により未確認のまま。別経路やインライン化で回避しない。backendの成功をUI成功とは表現しない。公式repositoryは変更しない。


## 2026-12-24 11:58 JST: Cloudflare定期起動の失敗を確認し互換性設定を修正

- 11:55 JSTのGitHub connector確認では新しいPublish reservations workflow_dispatchはなく、テスト7はreservedのまま。手動公開とcleanup-schedulerは実行していない。
- Cloudflare Observabilityで11:22:25.985、11:37:26.165、11:52:25.964 JSTの実scheduled起動とScheduled publication dispatch failedを確認。Cron自体は15分間隔で起動している。最新呼出しID 56c8db623bd35c26f493fbaf033e7979、version00add531、実時間1ms。表示ログにはscheduledTime=1798080745000があるがHTTPステータス/実行IDは表示されておらず、401/403やPAT権限不足とは断定しない。
- コードのredirect:errorに対し、実Workerはcompatibility_date=2026-12-11、互換性フラグなしだった。Cloudflare公式文書ではfetch_redirect_errorフラグまたは2026-12-22以降の互換性日付が必要で、未対応の場合は送信前に例外となる。この設定不一致を修正した。参照 https://developers.cloudflare.com/changelog/post/2026-11-28-fetch-redirect-error/ および https://developers.cloudflare.com/workers/runtime-apis/request/ 。
- 11:56:57 JST、互換性フラグfetch_redirect_errorのみ追加してデプロイ。active version3ff12178（100%）。互換性日付・コード・Cron・認証・権限・Secretsは変更していない。wrangler.jsoncにもcompatibility_flagsを追加（commit763b54c9f7d6b16c296268703e4e3b46a5c08e00）。
- 修正後の実scheduled→GitHub workflow_dispatch成功は次回以降の確認待ち。設定修正だけで自動公開成功とは扱わない。次の起動でHTTPステータス/runIdを確認し、7のpublished・全画像一致・取消号未掲載・最新維持→cleanup-scheduler→実サイトから消去の既定手順を続ける。新たに401/403が出た場合は権限を無断追加せず報告する。継続確認は有効のまま。


## 2026-12-24 12:57 JST: GitHubが定期起動を403で拒否、本人確認待ち

- 12:55 JSTのGitHub connectorでPublish reservationsの新規workflow_dispatchなし、テスト7はreservedを確認。公開予定11:12:44.931から約1時間42分。自動公開成功、全画像照合、cleanup-schedulerはいずれも未完了。
- Cloudflareは修正後version3ff12178で12:07:26.303、12:22:26.572、12:37:26.222、12:52:26.562 JSTに起動し失敗。最新の構造化ログでhttpStatus=403、scheduledTime=1798084345000を確認。呼出しID8a370a13bbd6580fdc19b2bae001fdbb。互換性修正後はGitHubからHTTP応答を受信できているが、起動は拒否されている。Cron変更や手動公開で代替しない。
- GitHubのfine-grained PAT一覧にmijitaku-training-publication-scheduler（ID25490631）が存在し、一覧の対象表示はAccess for resources belonging to mijitakuだった。想定のmijitaku-trainingと異なるため、対象owner/対象repo/Actions権限/組織承認を詳細で確認する必要がある。403の具体的理由はまだ断定しない。
- 詳細 https://github.com/settings/personal-access-tokens/25490631 はConfirm accessでメール本人確認が必要となった。本人確認メールの送信、コード取得、新規発行、権限変更、Secret差替えは行っていない。トークン値も閲覧していない。次に本人がGitHubのメール本人確認を完了した後、詳細を読み取り確認し、必要な修正内容を確定する。権限追加は無断で実施しない。
- この継続確認は本人確認待ちで停止する。WorkerのCronやPUBLICATION_ENABLED=true、SCHEDULED_PUBLICATION_ENABLED=true、既存Secretsは変更していない。予約7を手動公開して自動成功とは扱わない。本人確認・必要な修正後、Cloudflare実scheduledとGitHub実行IDの照合から再開し、既定の公開照合・cleanupを完了する。UIファイル選択→保存E2Eは引き続き未確認。


## 2026-12-24 13:07 JST: 対象・権限を確認したPATへ保存先を更新

- 本人によるGitHubメール確認後、旧PAT（ID25490631）の詳細を確認。ownerはmijitaku、対象リポジトリなし、repository permissionsなしだった。以前の保存時点で対象・権限を確認済みと扱った記録は誤りであり、ここで訂正する。
- 新しいfine-grained PAT mijitaku-training-scheduler-20261224（ID25496143）は、owner=mijitaku-training、対象=mijitaku-training/mijitaku-training.github.ioのみ、Actions read/writeと必須Metadata read、組織権限なし、期限2027-01-22として準備し、利用者本人がGenerate tokenを実行。発行後の詳細画面でも対象・権限・期限を確認した。
- 13:06:33 JST、発行済みトークンを承認済みCloudflare Secret PUBLICATION_GITHUB_TOKENへ非表示で直接保存しデプロイ。active version9bb83460、100%・準備完了を確認。秘密値はチャット・Git・ファイルへ出力していない。GitHubの一度限りの値表示も再読込みで消去済み。旧PAT自体は変更・削除していない。
- 既存OAuth/SESSION_SECRET、通常変数、Cron、Workerコード、公式repositoryは変更なし。PUBLICATION_ENABLED=true、SCHEDULED_PUBLICATION_ENABLED=true、fetch_redirect_errorを維持。
- 13:07 JSTの照合時点では7はreserved。次はこのバージョンの実scheduledログとGitHub workflow_dispatchの対応を確認する。人による公開起動は行わず、published・実サイト全2画像一致・取消号未掲載・最新2026-12維持を確認してからcleanup-schedulerを行う。UIファイル選択→保存E2Eは未確認。
- 13:07:27.160 JSTのCloudflare実scheduledイベントでhttpStatus=200、runId=51506283433、scheduledTime=1798085245000を確認。requestId=8dc08fd515c4d4e34a5a75aac233547e、scriptVersion=9bb83460-1c39-487c-b99b-ecf6e527e1c5。手動起動はしていない。GitHub実行内容と公開完了は引き続き照合する。


## 2026-12-24 13:57 JST: 自動公開と全画像照合、cleanup成功

- Cloudflare実scheduledから起動したrun51506283433でテスト7の公開処理を開始。その後GitHub event=scheduleのrun51506623816（job159177777691、13:09:54〜13:10:03 JST）が実サイト反映を確認し、13:10:00.053 JSTにpublished（commit357d9bda46ba6d9137478c6378146a7c971e059d）。公開開始はCloudflare、最終確認はGitHub scheduleであり、Cloudflare単独で最終確認まで実施したとは扱わない。人の手動公開は行っていない。
- 公開予定11:12:44.931 JSTからpublishedまで1時間57分15.122秒。設定不備の修正時間を含め、今回の実測は許容目安5時間以内だった。今後の遅延を保証するものではない。
- 13:55 JST、実サイト目録の2000-07・正しいfolder・2pagesを確認。全2画像はそれぞれ485848bytes、GitHub保存元とバイト一致、SHA256は両方727d29063bebb6af8a6f2de3bd64bf9dfb359cfebc80df035581dd260ced940d。取消2/4/6/8は未掲載、最新2026-12を維持。
- Cloudflareは13:07/22/37/52に実scheduled記録あり。13:22:27.219 JSTの構造化ログはhttpStatus=200、runId=51508465179、scheduledTime=1798086145000、requestId=2cbb5acfc133e73c79e6385b8757426b、version9bb83460。GitHubの同ID workflow_dispatch successと一致。13:37の51510632138、13:52の51512737221もsuccess。
- Test training publicationをaction=cleanup-scheduler/ref=mainで実行。run51513374748、job159199875796（13:57:10〜13:57:22 JST）がsuccess。commit30f58a03503749e95583bf2dc8c2d49aaeaa9e75の差分はsite-data.jsのテスト7のみ。画像/jobは保持。Pages反映run51513416451の完了を確認する。
- Cloudflare実設定PUBLICATION_ENABLED=true/SCHEDULED_PUBLICATION_ENABLED=trueとrepo設定の一致を再確認。既存APIブラウザセッションはログイン期限切れのため今回API enabledを再取得していない（前回enabled:true確認済み）。認証・Secrets・権限・公式repositoryは今回変更していない。UIファイル選択→保存E2Eは/app.jsポリシー制限により引き続き未確認。
- Pages run51513416451のsuccess後、実サイトsite-data.jsを再取得し、テスト7を含む全2000年テスト号が存在しないこと、既存14号・最新2026-12を維持したことを確認。これで自動起動照合・全画像照合・cleanupと実サイト確認を完了し、この継続確認を停止する。Cloudflare CronとGitHub cronによる公開機能自体は継続稼働する。

## 2026-12-24 20:16 JST: 予約確認ボタンの無反応への対処

- 利用者のスマートフォンでファイル選択後の誌面プレビューを確認。その後「予約内容を確認」を押しても何も出ず、画面上部にもエラーが見当たらないとの報告。実端末での原因は未確定。
- これまで日時エラーを画面上部だけに表示し、ログイン切れや保存停止時には確認ボタンが無効になっていた。誌面読込みの成功表示でログイン状態が分かりにくくなる経路もあった。ボタン直下にエラー欄を追加し、表示位置へスクロールする。確認時に必要ならログイン状態を再取得し、保存できない理由を明示する。
- 公開日時は分・秒・小数秒の入力を日本時間として検証する。空欄・不正日付・過去日時を拒否し、保存開始前にも検証する。showModal非対応・表示例外も理由を表示する。UI修正commit [6e05d208586aec5ccf2cfa39fa8332da837843c9](https://github.com/mijitaku-training/mijitaku-training.github.io/commit/6e05d208586aec5ccf2cfa39fa8332da837843c9)。
- 日時の単体テスト3件を追加（commit [704f5d8ea12acf1a8d13a9f3548dd407abee4615](https://github.com/mijitaku-training/mijitaku-training.github.io/commit/704f5d8ea12acf1a8d13a9f3548dd407abee4615)）。最新mainのサーバー側コードと合わせ、既存18件を含む21テスト成功。生成Workerの構文確認も成功。GitHubに保存したapp.jsとindex.htmlが準備した修正内容と一致。
- 最新repositoryから既存build-worker.mjsで再生成し、Cloudflareのコード編集へ配置。貼付けたコード全体の一致と、active version b8cd5610への更新を確認。旧配置にはdueJobsの旧式が残っていたため、repositoryで既に修正・検証済みの式にも同期された。既存認証・Secrets・権限・通常変数・Cron・予約記録・公式repositoryは変更していない。
- /app.jsのクラウドブラウザ制限は回避していない。UIファイル選択→予約保存E2Eは引き続き未確認。利用者に再読み込み・WebP再選択・未来の公開日時指定・確認ボタンの再試行を依頼する。単体テスト成功やデプロイ成功を実端末のUI成功とは扱わない。


## 2026-12-24 20:28 JST: 利用者のスマートフォンで予約保存まで確認

- 修正後、利用者から「確認が出来て予約も出来た」と報告を受けた。これにより、本人のスマートフォンでファイル選択→誌面プレビュー→予約内容確認→予約保存まで進めたことを確認。クラウドブラウザでUI操作を再現した結果ではなく、本人の実操作報告と保存記録を根拠とする。
- GitHub mainで予約JSON publishing/jobs/3861dd0e1ade43e389d3c330bf1806a0.jsonを読み取り確認。2000-09、2ページ、status=reserved、createdAt=2026-12-24T11:28:27.444Z（20:28:27.444 JST）。保存commit [defc6c3d5d01d6c7703fdbee1269565b61feb1b6](https://github.com/mijitaku-training/mijitaku-training.github.io/commit/defc6c3d5d01d6c7703fdbee1269565b61feb1b6)。
- 公開予定は2026-12-29T15:00:00.000Z＝2026-12-30 00:00 JST。この予約自体の自動公開はまだ未確認。今回、予約日時・内容・状態は変更していない。
- 過去の「UIファイル選択→予約保存E2E未確認」は当時の記録として残し、今回の本人確認で更新する。/app.jsのクラウドブラウザ制限は回避していない。既存の自動公開検証・cleanupの完了記録と区別する。
