# Bảo mật

Dùng tài liệu này khi xem quyền, session và cách xử lý lỗi hoặc race. Hành vi chi tiết nằm trong [middleware](../backend/src/middleware/), service liên quan và [ADR](adr/).

## Xác thực, cookie và email

- Mật khẩu dùng Argon2id. Session là token ngẫu nhiên opaque trong cookie HttpOnly, SameSite=Lax, Path=/. Backend lưu SHA-256 của token. HTTPS dùng Secure và tiền tố `__Host-`. Production yêu cầu origin HTTPS, secret CSRF do môi trường cấp và từ chối Swagger local.
- Mỗi request yêu cầu danh tính kiểm tra hạn, `revokedAt`, user active và `authVersion`. Đăng xuất thu hồi phiên hiện tại. Đổi mật khẩu, reset và đổi trạng thái tài khoản tăng version để vô hiệu phiên cũ, kể cả phiên được tạo đồng thời. TTL dọn dòng hết hạn, service vẫn kiểm hạn ngay khi đọc.
- Mutation dùng signed double-submit CSRF gắn với browser nonce trước login hoặc token phiên sau login. Cookie CSRF là HttpOnly. Request gửi token từ JSON trong header. Middleware kiểm tra origin allowlist và từ chối fetch cross-site. Client lấy lại CSRF khi phiên thay đổi. Auth, CSRF, upload và social có giới hạn riêng theo cấu hình.
- Token reset/xác minh lưu hash, theo purpose, một lần, có hạn và gắn `authVersion`. Token được nhận từ fragment ở UI rồi gửi trong body. UI bỏ token khỏi URL sau khi tiếp nhận. Response yêu cầu email giữ riêng tư tài khoản và phân biệt `202 Accepted` với delivery. [ADR 002](adr/002-user-authentication.md) · [Security middleware](../backend/src/config/security.js) · [Auth service](../backend/src/modules/auth/auth.service.js)

## Phân quyền và dữ liệu công khai

Guest đọc projection public. Chủ tài khoản active có quyền profile, preferences, bản nháp và asset của mình theo policy. Admin có các thao tác catalog, user status, report và moderation đã khai báo. Role lấy từ server. Admin không trở thành owner của nháp và không có quyền đọc hàng loạt nháp hoặc ảnh private.

Canonical visibility yêu cầu recipe published, normal, chưa xóa, creation hoàn tất và tác giả active. Áp điều kiện trước khi count, phân trang hoặc hiển thị tương tác để tránh lộ dữ liệu qua metadata. Bình luận có thêm điều kiện về parent và tác giả. Các quan hệ Bookmark, Favorite và báo cáo không cấp quyền đọc nội dung private. [Visibility policy](../backend/src/modules/recipes/recipe-visibility.js) · [Social policy](../backend/src/modules/social/social.policy.js)

Ảnh nháp chỉ đọc được theo canonical owner/reference. Avatar công khai khi là ảnh hiện tại của user active. Khi detach, thay ảnh, unpublish hoặc thay đổi visibility, gateway đánh giá lại reference và quyền trước lẫn sau khi đọc có giới hạn. Nếu kết quả không xác minh được, trả lỗi fail-closed. Response ảnh dùng `private, no-store` và `nosniff`. Thu hồi áp dụng cho request sau đó và các lượt đọc đang chạy trước khi trả bytes. [Media](MEDIA.md) · [ADR 005](adr/005-media-privacy-and-upload.md) · [ADR 008](adr/008-recipe-publication-and-media-visibility.md)

Chủ công thức bị ẩn nhận lý do thuộc danh sách thông điệp công khai hoặc thông báo kiểm duyệt chung. Nội dung báo cáo, danh tính người báo cáo và ghi chú tự nhập được giữ trong phạm vi quản trị. Key gửi báo cáo gắn với actor và các trường bất biến của lần gửi.

## Audit, recovery và vận hành

- Request log chỉ giữ request ID, matched route, status và thời gian xử lý. DTO và lỗi giữ private token, hash, provider URL/diagnostics và thông tin cấu hình nhạy cảm ở backend.
- Moderation và report decision lưu audit intent trước CAS của tài nguyên. Operation key theo actor, fingerprint, version/marker và fence bảo vệ replay và tranh chấp. Gặp outcome chưa rõ thì trả lỗi có thể đối soát theo cùng intent. [ADR 010](adr/010-social-interactions-and-moderation.md)
- Quyết định khóa/mở khóa yêu cầu active admin và target role user. Audit lưu ý định trước CAS. CAS kiểm tra version quản trị, thay status, tăng phiên bản thu hồi phiên và gắn marker trên cùng document. Lần gửi lại hoặc CLI hoàn tất đúng audit đang giữ marker. Quyết định cũ thiếu version cần kiểm tra thủ công. [Roadmap](ROADMAP.md) Media dùng canonical reference, attachment intent và worker lease để hồi phục hoặc trì hoãn xóa. [ADR 006](adr/006-media-lifecycle-and-reconciliation.md)
- Lấy secrets từ cấu hình môi trường hoặc secret manager. Dùng file env mẫu để tra tên biến. Redact cookie, token, email, provider key, signed URLs và nội dung request khi chia sẻ log hoặc ảnh. [Cấu hình](DEVELOPMENT.md)

Kiểm thử local bao gồm quyền, CSRF, thu hồi phiên và race với MongoDB test. Chứng cứ Cloudinary kiểm soát chỉ có giá trị trong phạm vi mô tả. Gmail inbox, vận hành nhiều instance, production cleanup và triển khai thực cần xác minh riêng. [Kiểm thử](TESTING.md) · [Roadmap](ROADMAP.md)

Membership riêng tư lấy user từ session, giới hạn 100 ID và bỏ qua ID ngoài phạm vi công khai. Gỡ quan hệ theo cặp user/recipe vẫn thực hiện được khi món tạm ẩn. Cache-Control của batch là `private, no-store`.

Cập nhật nội dung đã xuất bản yêu cầu chủ sở hữu active, phiên và CSRF hợp lệ, version hiện hành, moderation bình thường, không có moderation intent và ảnh đã ổn định. CAS bảo vệ Recipe trước thay đổi đồng thời. Trạng thái tác giả và catalog thuộc collection khác, được kiểm tra trong request. MongoDB standalone không cung cấp transaction xuyên các lần đọc đó. Gateway và truy vấn public tiếp tục đánh giá visibility khi đọc.

Bản soạn bình luận và key của lần gửi chưa xác nhận nằm trong bộ nhớ theo phiên, món và vị trí soạn. Đóng thảo luận vẫn có thể gửi lại đúng nội dung với cùng key. Đăng xuất, đổi phiên hoặc tải lại trang kết thúc khả năng khôi phục này. Khi đối chiếu bình luận theo ID, API kiểm tra lại món, tác giả, bình luận và cha qua cùng policy với danh sách công khai.

Admin chỉ liệt kê bài từng được đăng. Sau khi tác giả ngừng đăng, API quản trị loại tiêu đề khỏi cả DTO lẫn phép tìm kiếm. Màn hình quản trị không nhận URL ảnh hoặc nội dung bản nháp. Review quản trị chỉ hiển thị trên món công khai với reviewer active. Review tự xóa không xuất hiện. Review bị admin xóa chỉ giữ metadata trong danh sách quản trị. Quyết định đang xử lý có marker và version để CLI/retry hoàn tất đúng lần ghi. Với catalog, cả API ghi và danh sách mục inactive đều yêu cầu phiên admin active. [Contract](API.md)

Follow và notification không cấp quyền đọc công thức. Inbox kiểm tra lại tác giả, công thức và comment/parent khi tạo đường dẫn. Nội dung bị giới hạn chỉ có trạng thái chung. ID nội bộ của sự kiện và danh tính người báo cáo nằm ngoài DTO. Các thao tác đọc dùng recipient từ session.

Các action trong audit log hiện gồm quyết định trạng thái user, kiểm duyệt Recipe/Comment/Review và xử lý Report. Tạo, sửa hoặc vô hiệu hóa Category/Ingredient dùng quyền admin và concurrency của catalog. Các thao tác catalog hiện chưa xuất hiện trong audit viewer. [Schema audit](../backend/src/modules/users/audit-log.model.js)

## Dữ liệu nấu ăn và gợi ý

Các API thực đơn, danh sách đi chợ và phản hồi lấy owner từ phiên. Cả admin cũng phải qua điều kiện owner. Private read dùng `private, no-store`. Khi đọc thực đơn hoặc tạo snapshot, service lấy công thức đang public hoặc bản thuộc owner và còn hiệu lực. Khi mất quyền, thực đơn giữ vị trí bữa để người dùng có thể xóa hoặc thay món. Snapshot chỉ giữ các trường nguyên liệu đã được phép đọc lúc tạo.

Gợi ý áp visibility và bộ lọc cứng trước khi trả DTO. API tách bộ lọc chủ động với tín hiệu hành vi theo consent. Tùy chọn `explain=1` trên endpoint cá nhân cho phép server gửi các câu dựng sẵn từ dữ liệu công khai của một món đến model loopback. Model chọn một chỉ số, server kiểm tra và tự dựng câu trả về. Timeout, quota, response lỗi hay model tắt đều dùng câu xác định trước. [Giải thích](../backend/src/modules/recommendations/explanation.js)

## Cổng quản trị và bản soạn trong phiên

Khách mở trang quản trị được đưa tới `/admin/login`. Cổng này xác thực qua cùng `POST /auth/login` và xác nhận lại danh tính bằng `GET /auth/me`. Đích trở về phải thuộc tập route quản trị đã đăng ký. Liên kết nhật ký chấp nhận một `targetId` hợp lệ. Backend tiếp tục kiểm tra session và role ở mỗi request. Tài khoản thường có thể về trang chủ với phiên hiện tại hoặc chủ động đổi tài khoản qua logout.

Logout kiểm tra guard rời trang trước khi gửi POST. Khi mất phản hồi, ứng dụng kiểm tra lại phiên. Các yêu cầu có khóa cho tạo bộ sưu tập và thao tác thực đơn giữ payload và key trong bộ nhớ của phiên đã xác nhận để xử lý việc rời rồi mở lại màn hình. Đổi danh tính hoặc tải lại toàn bộ tab kết thúc phạm vi khôi phục này. Sau khi tải lại tab, hãy kiểm tra tài nguyên đã tạo trước khi gửi yêu cầu mới.

## Biên mạng production

Render chỉ nhận API từ Vercel qua origin secret riêng. Backend so khớp secret theo thời gian hằng rồi kiểm tra IP đơn hợp lệ. Rate limiter nhóm IPv6 qua `ipKeyGenerator`. Express giữ `trust proxy = false`. Các header X-Forwarded-* do client gửi trực tiếp không quyết định quyền hoặc bucket. Middleware ghi đè hai header riêng bằng secret phía máy chủ và IP do Vercel cấp. Kiểm tra trên production rằng response không trả các header nội bộ. `/health/live` và `/health/ready` mở cho probe. [Middleware Vercel](../middleware.js) · [Kiểm tra origin](../backend/src/middleware/origin-proxy.js) · [Header Vercel](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)

Một origin HTTPS production chính xác dùng cho CSRF và liên kết email. Cookie host-only, Secure, HttpOnly, SameSite=Lax và RBAC phía API vẫn áp dụng. Limiter lưu trong bộ nhớ của một instance Free và reset khi process khởi động lại. Rate limit của provider vẫn áp dụng độc lập.

Đăng nhập, cấp CSRF, tìm kiếm và các thao tác cộng đồng giữ các bộ đếm riêng theo IP với cửa sổ `AUTH_RATE_WINDOW_MS` (mặc định 900000 ms). Chỉ [tải ảnh](MEDIA.md#tần-suất-tải-ảnh) dùng `MEDIA_UPLOAD_RATE_WINDOW_MS` (mặc định 120000 ms). Cả hai dùng chung cách xác định IP tin cậy.

Resend dùng HTTPS, hai khóa domain riêng và deadline cho mỗi lần gửi. Transport có tối đa hai lần thử cho lỗi mạng/5xx, giữ cùng payload và Idempotency-Key; từ chối vĩnh viễn hoặc rate limit kết thúc lượt gửi. Auth service giữ hành vi hiện hành khi không xác nhận được delivery và không tiết lộ email đã đăng ký. Chương trình operator có thể gửi bản kết quả kiểm tra tổng hợp đến đúng địa chỉ hỗ trợ. Giao diện public không nhận địa chỉ gửi, nội dung mail tùy ý hoặc khóa provider. Domain tracking của sender xác thực cần tắt trong Resend. [Provider](../backend/src/integrations/resend.js) · [Hướng dẫn kiểm tra](DEVELOPMENT.md#triển-khai-miễn-phí-lên-render-và-vercel)
