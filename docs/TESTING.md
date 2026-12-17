# Kiểm thử và nghiệm thu

Test source, cấu hình và kết quả của lượt chạy là nguồn cho độ phủ. Kế hoạch SRS/RTM mô tả yêu cầu cần chứng minh. [Requirements](REQUIREMENTS.md) liên kết Requirement ID đến các nhóm test hiện có.

## Chạy local và CI

Từ Git root, sau khi `npm ci`:

```bash
docker compose --profile test up -d --wait mongo-test
npm run lint
npm run format:check
npm run openapi:validate
npm run test:unit
npm run test:integration
npm run build
npx playwright install firefox
npm run test:e2e
```

- `npm run check` là cổng kiểm tra lint, format, OpenAPI, unit/web, integration và build. [CI](../.github/workflows/ci.yml) chạy cổng này với MongoDB 8.0 rồi cài Firefox và chạy E2E.
- `TEST_MONGODB_URI` mặc định trỏ `mongodb://127.0.0.1:27018/recipe-hub-test`. Dùng một MongoDB test riêng với data có thể hủy. Integration và E2E cùng mặc định này, nên chạy nối tiếp nếu dùng chung instance. E2E chạy API riêng ở 3101, web ở 5175. Giữ 27019 và dữ liệu development ngoài suite.
- Dùng `npm run test:e2e -- e2e/editor.spec.js` để khoanh vùng. Dùng `--workers=1` khi chẩn đoán vấn đề thứ tự hoặc tải máy. Có thể thêm `--reporter=html` rồi `npx playwright show-report`.

| Lớp                                                                | Độ phủ và dữ liệu                                                                                                                                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Unit backend](../backend/tests/unit/) · [Web](../frontend/tests/) | Vitest Node/jsdom cho validator, service/helper, router/session, UI và các trạng thái. Provider được cô lập theo test.                                                                                       |
| [Integration](../backend/tests/integration/)                       | Supertest, app factories và MongoDB test. Kiểm response contract, session/CSRF, ownership, CAS, search, moderation, recovery và media.                                                                       |
| [E2E](../e2e/)                                                     | Firefox trên Vite và Express test. Fixture có ID riêng, tài khoản synthetic và cleanup của suite. Auth harness thu email đã render vào memory. Media runtime dùng fake hoặc Cloudinary SDK stub đã khai báo. |
| [OpenAPI](../scripts/openapi-contract.js)                          | Kiểm offline OAS 3.1, parity thực tế và inventory trong [API](API.md#đối-chiếu-contract). Integration kiểm response schema cho các luồng được chứng minh.                                                    |

Giữ `RUN_CLOUDINARY_LIVE` tắt trong lượt thường. Chế độ live trong [media harness](../e2e/support/media-harness.js) cần ủy quyền riêng, namespace synthetic, account mode được xác nhận và cleanup đúng asset. Test thường tắt SMTP. [Phạm vi bằng chứng media](MEDIA.md#phạm-vi-kiểm-chứng)

## Visual, responsive và accessibility

Hai [golden Trang chủ](../e2e/public-kitchen.spec.js-snapshots/) là dữ liệu đầu vào của `toHaveScreenshot` trong [public spec](../e2e/public-kitchen.spec.js). Lệnh E2E chuẩn dùng chúng, giữ threshold và test chức năng. Khi thay UI có chủ đích, xem ảnh actual/diff cùng viewport và fixture rồi cập nhật đúng golden bị ảnh hưởng.

Các test responsive kiểm nhiều viewport, overflow, font, focus, drawer, forced colors, reduced motion và các trạng thái dài hoặc thiếu dữ liệu. Thay viewport và text spacing đo reflow. Native browser zoom, screen reader, thiết bị di động thật và browser khác cần bằng chứng riêng.

Khi kiểm bộ lọc có debounce, đợi phản hồi của đúng query trước bước tải thêm. Các assertion tiếp tục kiểm dữ liệu hiển thị qua UI.

### So sánh FE-04-VR với frontend lịch sử

So sánh tùy chọn dùng [config visual](../playwright.visual.config.js), hai bản frontend và cùng fixture MongoDB test. Trích lại archive tại SHA dưới đây vào thư mục mới trong `tmp/`. Loại Vite cache được đóng gói ở thời điểm cũ để dùng dependency từ lockfile hiện tại.

```bash
mkdir -p tmp/FE-04-VR-before
export FE04_VR_BASELINE_DIR="$(mktemp -d "$PWD/tmp/FE-04-VR-before/baseline.XXXXXXXX")"
git show ded784835c5443f99ba22e393cfa2f20e4050826:docs/verification/FE-04-VR/before-frontend.tar.gz \
  | tar -xzf - --exclude=node_modules -C "$FE04_VR_BASELINE_DIR"
FE04_VR_COMPARE=1 npm run test:e2e -- --config playwright.visual.config.js --grep 'FE04 Home six viewports'
```

Config phục vụ bản lịch sử ở cổng 5176. Kịch bản kiểm cùng danh sách món ở viewport desktop và mobile và lưu cặp ảnh. Đây là phép so sánh lịch sử, tách khỏi golden hiện hành. [Nguồn gốc fixture](archive/README.md#media-live-và-ui-nghiệm-thu)

## Bằng chứng

- Ảnh và JSON chẩn đoán mới ở `test-results/<test>/screenshots/` và `verification/` theo Playwright outputDir. Với `--output`, Playwright dùng thư mục đã chỉ định. CI upload chẩn đoán chọn lọc khi thất bại, giữ 7 ngày. Golden vẫn ở thư mục snapshot của spec.
- Trước khi chia sẻ, kiểm tra nội dung không có token, key hay dữ liệu riêng tư. Chỉ lưu ảnh nghiệm thu đại diện, phạm vi, revision, môi trường, loại provider và kết quả có liên kết. Console output đầy đủ và metrics do test sinh nằm ở output hoặc CI artifact.
- Phân biệt pass, fail, blocked, chưa chạy và chưa xác minh. Gắn case đã chạy với Requirement ID ở [Requirements](REQUIREMENTS.md) hoặc Test ID gốc trong [Archive](archive/README.md). [Ảnh giao diện](screenshots/README.md) ghi mốc và dữ liệu dùng chụp.

### Hành trình cộng đồng

Chạy `npx playwright test e2e/community.spec.js` trên database test. Hai browser context dùng tài khoản synthetic riêng. Harness chạy API thực với transport Cloudinary stub. Ảnh fixture, ảnh chụp các kích thước, trạng thái tương tác sau reload và preview cục bộ được kiểm tra trong cùng hành trình. Có thể đặt `RECIPE_TEST_PHOTO` là đường dẫn ảnh món kiểm thử trên máy. CI dùng ảnh tạo offline. Hành trình còn mở hai tab soạn để kiểm tra CAS, xác minh nội dung riêng trước khi lưu, thu hồi quyền đọc ảnh giữa hai lần xuất bản và kiểm tra các quan hệ sau khi thay ảnh.

Trong cùng hành trình, Firefox bỏ phản hồi POST sau khi API đã ghi bình luận vào MongoDB. Test đóng/mở thảo luận, gửi lại và đối chiếu key cùng số document. Bộ [test Community](../frontend/tests/community.test.js) kiểm tra dịch trang, giữ nội dung trả lời/chỉnh sửa và đổi phiên. Bộ [test editor](../frontend/tests/editor.test.js) kiểm tra lựa chọn phiên bản, nhóm nguyên liệu/bước và số lần gửi PATCH.

[Hành trình Firefox quản trị](../e2e/social.spec.js) dùng tài khoản synthetic để gửi, xử lý báo cáo, đổi trạng thái tài khoản và kiểm tra phiên cũ. [Suite auth](../backend/tests/integration/auth.test.js) kiểm tra CAS, retry sau lỗi ghi audit, tài khoản legacy và projection nhật ký. [Suite social](../backend/tests/integration/social.test.js) đối chiếu điểm thẻ món, phân phối sao và report replay sau khi có quyết định.

Suite catalog kiểm tra phân trang admin, mục inactive, quyền đọc, xung đột alias và hai thao tác cùng sửa document thiếu version cũ. Firefox tạo danh mục, vô hiệu hóa, tạo nguyên liệu và tìm lại bằng bí danh sau reload. [Integration](../backend/tests/integration/catalog.test.js) · [E2E](../e2e/account.spec.js)

Suite social kiểm tra kiểm duyệt đánh giá legacy thiếu version, khôi phục audit sau lỗi finalize và ngăn tạo lại đánh giá đã bị quản trị viên xóa. Test xóa mềm công thức kiểm tra quyền đọc ảnh ngay sau CAS và thời hạn thu hồi của provider giả sau đối soát.

## Demo và nghiệm thu hệ sinh thái nấu ăn

1. Tác giả tạo món có hai khẩu phần và nguyên liệu định lượng, xem trước, xuất bản, sửa rồi kiểm tra lại permalink.
2. Người đọc theo dõi tác giả, thích, lưu, bình luận và đánh giá. Thêm món vào bộ sưu tập, đổi quyền chia sẻ rồi mở đường dẫn với phiên khách.
3. Từ thư viện, người đọc thêm món vào thực đơn thứ Hai, đổi thành bốn khẩu phần, lưu và mở lại. Sao chép sang tuần mới. Sinh danh sách đi chợ, thêm trà thủ công và đánh dấu đã mua. Tăng khẩu phần ở thực đơn rồi xem trước và áp dụng thay đổi. Đối chiếu lượng và trạng thái mua trước khi lưu trữ.
4. Từ Khám phá, nhập nguyên liệu và giới hạn thời gian, xem phần khớp/còn thiếu. Bật cá nhân hóa, chọn không quan tâm, xóa phản hồi và tắt consent. Model tùy chọn có thể để tắt suốt demo.
5. Người đọc báo cáo món. Quản trị viên xử lý qua hàng đợi rồi đọc audit. Dùng lại phiên khách để kiểm tra quyền xem đã bị thu hồi và phiên người đọc để kiểm tra thông báo.

[Firefox cộng đồng và nấu ăn](../e2e/community.spec.js) · [Quản trị](../e2e/social.spec.js) · [So khớp yêu cầu](REQUIREMENTS.md)

Lượt đo tùy chọn `RECIPE_HTTP_BENCHMARK=1 npm run test:integration` bổ sung 20 mẫu HTTP tuần tự sau warm-up cho từng route vào `test-results/verification/recipe-query-plans.json`. Fixture SRCH-37..40 có 5.000 Recipe, 100 Favorites và 100 Bookmarks. File ghi cả executionStats và index sử dụng. Chạy riêng với Firefox khi dùng chung MongoDB test.

Ngày 30/11/2026, Firefox 159 đo Largest Contentful Paint của trang Khám phá có bốn món synthetic qua Vite local. Giá trị quan sát sau khi có dữ liệu, font và ảnh chụp là 395 ms tại 1440×900 và 311 ms tại 390×844. Đây là một lượt mở ở mỗi kích thước, dùng ảnh fallback. Case lưu `verification/explore-paint.json` trong Playwright output. [Public Firefox](../e2e/public-kitchen.spec.js)

Cùng lượt nghiệm thu, một Firefox profile tạm riêng kiểm tra Khám phá và Gợi ý món tại site zoom 200%. Trên cùng cửa sổ, DPR tăng từ 1 lên 2, chiều rộng CSS giảm từ 1366 xuống 683 px, cả hai trang có scrollWidth 683 px. Kiểm tra này xác nhận reflow trên hai màn hình. Chưa có lượt dùng screen reader hoặc thiết bị vật lý.

## Nghiệm thu đợt ổn định ngày 01/12/2026

Working tree `khanh` sau `60c9de35507c5063a2c6e56035e0bf6623e0665d`, Node 26.13.1, npm 12.2.3, MongoDB standalone 8.0.34 ở cổng test 27018, Firefox 159.0. Tài khoản và dữ liệu do test harness tạo. Transport email và media cô lập.

| Phạm vi                            | Kết quả local                                                                                                                                               |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lint, format, contract và build    | `npm run check` pass. OpenAPI 3.1 có 87 path, 108 operation, 73 schema và khớp các route Express.                                                           |
| Unit/backend và component/frontend | 605/605 trong gate tổng hợp. Sau khi bổ sung ca tháo nhanh hai chip nguyên liệu và trả response theo thứ tự đảo ngược, toàn bộ unit/component pass 606/606. |
| Integration                        | 446/446 với Supertest và MongoDB test.                                                                                                                      |
| E2E                                | 45/45 bằng Firefox trên source ứng dụng bàn giao. Integration và E2E chạy nối tiếp.                                                                         |

- **Tìm món.** Fixture năm công thức kiểm tra quan hệ tập con khi bỏ điều kiện, mặc định ALL, explicit ANY, tổng và phân trang. Firefox kiểm lựa chọn, URL, Back/Forward và tải lại. Component test trả phản hồi cũ sau phản hồi mới khi người dùng bỏ hai nguyên liệu liên tiếp, đồng thời kiểm tra mode, bộ lọc khác và reset page. [MongoDB](../backend/tests/integration/search-favorites.test.js) · [Component](../frontend/tests/kitchen.test.js) · [Firefox](../e2e/public-kitchen.spec.js)
- **Tài khoản.** Firefox mở deep link với khách, người dùng thường và admin, kiểm quyền trực tiếp qua API, đích đến ngoài hệ thống, phiên hết hạn và tài khoản bị đình chỉ. Menu tài khoản được kiểm bằng chuột, bàn phím và tap trong Firefox mô phỏng cảm ứng. Test hủy logout khi đang sửa hồ sơ kiểm cả nội dung còn trong form và số request logout. [Firefox](../e2e/account.spec.js) · [Component](../frontend/tests/account.test.js)
- **Không gian nấu ăn.** Firefox dùng hai tab để tạo xung đột lịch tuần, kiểm phần đang soạn trước khi người dùng chọn bản máy chủ. Các hành trình cố tình làm mất phản hồi tạo bộ sưu tập/danh sách đi chợ sau commit, rời màn hình rồi kiểm lại cùng yêu cầu. Mỗi intent tạo đúng một document trong database test. Test shopping giữ mục thủ công, trạng thái đã mua và yêu cầu xem trước lại sau conflict. [Firefox](../e2e/community.spec.js) · [Mutation](../frontend/tests/cooking-operation.test.js) · [Shopping](../frontend/tests/shopping.test.js)
- **Reflow và thao tác.** Đã kiểm chiều ngang ở 1920×1080, 1440×900, 1280×800, 768×1024 và 390×844. Tại site zoom 200% trong profile Firefox tạm, Admin Login, Khám phá và bốn màn hình cá nhân (thư viện bộ sưu tập trống, thực đơn tuần trống, thư viện đi chợ trống và thông báo trống) đều có chiều rộng nội dung bằng viewport 683 CSS px, DPR 2. Kiểm tra riêng tại zoom này dùng bàn phím để gửi form và chọn ngày. Bộ E2E còn kiểm focus, Escape, forced colors và các trạng thái tải/lỗi theo từng hành trình. [Ảnh đại diện](screenshots/README.md)

Các kết quả áp dụng cho working tree local. Chưa kiểm thử screen reader, thiết bị vật lý, Cloudinary/SMTP live hoặc CI của revision bàn giao trong lượt này.

## WO11 — kiểm tra triển khai Free

Working tree trên `khanh` sau `139f1ee`. Test cấu hình lấy biến công khai từ Blueprint, tiêm secret fixture và kiểm trường hợp thiếu provider, URI ngoài phạm vi, proxy/IP, Resend timeout/replay, admin sender và quyền cleanup. Integration kiểm đăng nhập qua proxy, cookie `__Host-`, CSRF, 403 với user thường, thu hồi phiên sau logout và phục hồi notification bằng worker mới sau lỗi ghi cursor. [Deployment regressions](../backend/tests/unit/deployment.test.js) · [Notification recovery](../backend/tests/integration/social.test.js)

- **Regression local ngày 02/12.** 617/617 unit và component, 447/447 integration trên MongoDB test cổng 27018 và 45/45 Firefox E2E pass. Contract OpenAPI 3.1 khớp 87 path, 108 operation và 73 schema. Build, lint và format pass. CI của revision phát hành sẽ chạy sau khi có commit.
- **Build nền tảng.** Kiểm file với JSON Schema chính thức của Render và Vercel. Vercel CLI 68.0.0 chạy `build --prod` trên bản sao source chỉ có cấu hình project local synthetic. Output chứa static assets, middleware Node 26 và thứ tự route API, filesystem, SPA. Render CLI 2.40.0 yêu cầu đăng nhập/chọn workspace cho validation phía tài khoản. Chưa có lần deploy. [Render schema](https://render.com/schema/render.yaml.json) · [Vercel schema](https://openapi.vercel.sh/vercel.json)
- **Cold start.** Đã cài production dependencies trong container Node 26.13.1 bằng npm 12.2.3, chạy backend ở giới hạn 512 MiB, 0,5 CPU, filesystem ứng dụng chỉ đọc. Với MongoDB 8 cách ly và provider fixture, readiness chuyển 200 → 503 → 200 khi dừng rồi khởi động lại DB, liveness vẫn 200. Kiểm hash/verify Argon2id và encode PNG bằng sharp. Lượt chạy lại ngày 02/12 ghi nhận 59,05 MiB qua `docker stats` sau phục hồi. SIGTERM trả exit 0, không OOM. Chạy lại từ Git root với `bash scripts/check-cloud-runtime.sh`. Script tạo hai container và network riêng, chỉ sao chép source cần thiết và tự dọn fixture khi kết thúc.
- **Kiểm tra live chỉ đọc ngày 01/12.** Atlas trả ba SRV target xác minh TLS 1.3. Đăng nhập đúng dedicated user, ping, so sánh index của 19 model và kiểm tra tài khoản demo/admin. Cloudinary ping và dynamic folder mode đạt. Đọc thành công một ảnh JPEG đã import, 101.978 byte, bằng đường đọc công khai có kiểm quyền trước và sau khi lấy byte từ authenticated storage. Ngày 02/12, sau lần lỗi TLS, IP hiện tại hiển thị Active trên Atlas. Preflight chạy lại từ máy phát triển với URI trong `backend/.env.production` đã xác thực và ping thành công. Kiểm lại 19 model ghi nhận role `readWriteAnyDatabase@admin`, thiếu ba index cho mỗi collection session/token, chưa có admin active và còn mười tài khoản active khớp mật khẩu demo.
- **Quyền Atlas ngày 03/12/2026.** Qua kết nối mới từ máy phát triển, `connectionStatus` trả về đúng một role `readWrite` trên `recipe-hub`. Kiểm tra danh tính dùng khi khởi động trên Render đạt. Preflight chỉ đọc xác nhận readiness và 19 model, đồng thời trả mã 1 do còn thiếu sáu index, mười tài khoản active khớp mật khẩu demo và chưa có admin active.
- **Email live.** Resend chấp nhận hai thư operator đến TinoMail bằng hai sender riêng. Hai key nhận HTTP 401 khi đọc receipt/domain settings. Ngày 02/12, chủ dự án xác nhận mục kiểm tra email (Delivered, hộp thư và tracking). Lượt kiểm tự động chỉ xác minh Resend đã chấp nhận hai yêu cầu gửi. Lượt gửi thử không phát hành token đăng nhập hay đặt lại mật khẩu.

## WO12 — Không gian quản trị

Trên working tree sau `e7e392f`, Firefox 159.0 chạy cùng Express và MongoDB test cổng 27018. Chạy riêng bằng `npx playwright test e2e/admin-workspace.spec.js`. Fixture dùng hai tài khoản synthetic, catalog, ba món công khai, đánh giá, báo cáo và nhật ký. [Spec WO12](../e2e/admin-workspace.spec.js)

- Kiểm năm viewport từ 390×844 đến 1920×1080, độ tràn ngang và tải trực tiếp từng màn hình. Profile Firefox tạm đặt site zoom thực 200%. Kịch bản kiểm tra devicePixelRatio, tiêu đề và chiều rộng ở cả chín trang.
- Đăng nhập admin, mở website rồi quay lại danh sách đã lọc, dùng Back/Forward, mở drawer bằng bàn phím và kiểm focus sau Escape. Đăng xuất ở tab thứ nhất buộc tab quản trị thứ hai về cổng đăng nhập với đường dẫn trở lại. Thành viên nhận màn hình từ chối khi nhập URL quản trị.
- Tăng version của review fixture khi dialog đang mở để tạo 409 thật. Người duyệt phải mở lại quyết định và xác nhận lý do. Một lần gửi thành công tại backend rồi mất phản hồi trên đường về trình duyệt kiểm tra hai lần gửi dùng cùng khóa và payload. Danh sách tài khoản được kiểm tra khi đang tải, lỗi 503, thử lại và tìm kiếm rỗng.
- Firefox đo độ tương phản chữ từ CSS thực tế tại tiêu đề, liên kết điều hướng, nhãn trạng thái, thông tin vai trò và nút có trong fixture. Tỉ lệ nhỏ nhất đo được là 5,88:1 ở khu quản trị và 6,31:1 tại trang đăng nhập. Kịch bản còn bật forced colors và reduced motion khi đi từ drawer quản trị sang menu mobile của website.
- Regression local ngày 03/12/2026 đạt 617/617 unit và component, 447/447 integration và 46/46 Firefox E2E. OpenAPI khớp 87 path, 108 operation và 73 schema. Sau khi gom các token CSS và bổ sung kiểm tra tương phản, đã chạy lại lint, format, build frontend và hành trình WO12.
- Bằng chứng trước/sau bao gồm tất cả tám trang quản trị và cổng đăng nhập. Thiết bị vật lý, trình đọc màn hình và môi trường production nằm ngoài lượt kiểm tra local này. [Ảnh Firefox](screenshots/README.md#không-gian-quản-trị-wo12)

## Hạn mức ảnh công thức

Chạy `npm run test:integration -- backend/tests/integration/recipe.test.js backend/tests/integration/publication.test.js backend/tests/integration/media.test.js backend/tests/integration/media-lifecycle.test.js` với MongoDB test và fake storage. Các ca kiểm tra hai món 30 bước có tổng 40 ảnh cùng một avatar, thay và gỡ ảnh, tranh chấp vị trí cuối, lỗi 422 trước khi ghi, giữ slot khi chưa rõ kết quả rồi trả slot sau recovery. Fixture cũ kiểm tra đối soát slot khi upload và quyền đọc món vượt mức trước khi tác giả sửa. Suite media kiểm tra 24 yêu cầu đồng thời với 20 suất.

Chạy `npm run test:unit -- frontend/tests/editor.test.js frontend/tests/media.test.js` để kiểm tra bộ đếm khi chọn, thay, gỡ hoặc hủy ảnh, khóa vị trí trống và retry cùng khóa upload. Chạy toàn bộ Firefox bằng `npm run test:e2e` sau integration.

## Hồi quy sau đợt QA của AGY

- **QA-004** — Hai thanh sticky cùng bám mép trên khiến tên tài khoản chặn nút lưu. `e2e/editor.spec.js` kiểm tra phần tử thực tại tâm nút sau khi cuộn, focus bàn phím, lưu, xem trước và xác nhận xuất bản ở 1440 và 390 px.
- **QA-005** — Tên mẫu có 11 từ phân biệt, vượt giới hạn 10 từ cũ. `e2e/community.spec.js` chọn món bằng nguyên tên trong thực đơn. Unit, Supertest và test URL kiểm tra giới hạn mới, dấu tiếng Việt, ký tự cấm và phân trang.
- **QA-006 và QA-007** — Định dạng cũ giữ 15 chữ số có nghĩa. Bộ quy đổi thiếu cách viết “lít” và nhiều bản ghi catalog chưa có nhóm. `cooking.test.js`, `social.test.js` và `shopping.test.js` kiểm tổng sau chia khẩu phần, đơn vị, nhóm, định danh, lượng rất nhỏ, sửa tên giữ độ chính xác, danh sách cũ và đồng bộ mục đã mua.
- **QA-008** — Cảnh báo từng phụ thuộc lần render kế tiếp và bỏ qua kết quả chưa rõ. `shopping.test.js` kiểm thời điểm nhận xác nhận, yêu cầu chồng nhau, phản hồi đến trễ, lỗi nhập liệu và mất phản hồi. Firefox kiểm tra tải lại sau khi đánh dấu mua. Toàn bộ dùng fixture riêng.
