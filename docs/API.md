# Hướng dẫn API

[OpenAPI 3.1](../backend/src/openapi/openapi.yaml) định nghĩa endpoint, request/response, quyền, error code và schema. Xem `info.version` trong spec để biết phiên bản contract. API nghiệp vụ có prefix `/api/v1`. `/health/live` kiểm tra tiến trình và `/health/ready` hoặc `/api/v1/health` kiểm tra độ sẵn sàng.

## Thử trên Swagger local

1. Dùng [cấu hình development](DEVELOPMENT.md) với `APP_DOCS_ENABLED=true`. Thêm chính xác origin backend đang mở vào `APP_ORIGINS` và giữ origin frontend cần dùng.
2. Mở `http://127.0.0.1:3000/api/docs`. JSON lấy ở `/api/openapi.json` với tên cookie theo cấu hình runtime. Cả hai tắt khi flag false hoặc ở production.
3. Để thử thao tác ghi, gọi `GET /api/v1/auth/csrf`. Dùng `data.csrfToken` làm `X-CSRF-Token` khi gọi login bằng tài khoản test. Trình duyệt giữ cookie phiên HttpOnly cùng origin.
4. Lấy lại CSRF sau khi login hoặc khi phiên đổi. Với token mới, thử profile PATCH với `{"bio":"Hồ sơ thử nghiệm"}`. Đăng ký không tự login. Một số API cần server xác định admin hoặc owner từ phiên.

Xem [Security](SECURITY.md) về cookie, ràng buộc origin, session revocation và token email.

## Phản hồi và truy vấn

- JSON thành công có `success: true`, `data` và `meta` nếu operation trả thông tin phân trang. Lỗi JSON có `success: false`, `error.code`, `error.message`, có thể có `error.details`, và `requestId`. `X-Request-ID` dùng để tra log. Binary ảnh trả bytes, còn 204 không có body. 202 là chấp nhận xử lý, theo dõi trạng thái theo contract.
- Lỗi query, path hoặc JSON không hợp lệ thường là 400. Body sai ràng buộc nghiệp vụ hoặc schema có thể là 422. Thiếu phiên trả 401 khi qua các kiểm tra trước đó, thiếu quyền hoặc CSRF sai trả 403. Tài nguyên private có thể trả 404 theo policy. Xử lý stale version hoặc khác intent khi dùng lại key theo 409. Xử lý 429 theo `Retry-After` nếu có và theo thông báo của operation.
- Danh sách công thức công khai dùng `page` và `limit`, mặc định 1 và 20, tối đa 100 món/trang. Sort `publishedAt` hoặc `-publishedAt` có tie-break theo ID. Query hỗ trợ `q`, category ID, tag, difficulty, `maxMinutes` và danh sách `ingredientIds` kết hợp `ingredientMatch=any|all`. Khi có ID và bỏ qua mode, API yêu cầu đủ mọi nguyên liệu (ALL). Client cần hành vi OR trước đây phải gửi rõ `ingredientMatch=any`. Tìm món theo token chính xác kiểu AND, không phân biệt dấu. `q` cho phép 1–160 ký tự và 1–80 từ phân biệt sau chuẩn hóa. Bỏ tham số khi không tìm theo tên. Chuỗi rỗng, ký tự điều khiển hoặc vượt giới hạn trả 400. Tìm **catalog** dùng prefix theo validator riêng. Danh sách ingredient có limit và không có `meta.total`.
- Danh sách của chủ sở hữu mặc định lấy nháp. `status=published` lấy món đã đăng, `status=all` lấy cả hai. Hồ sơ tác giả chỉ liệt kê món công khai, theo ngày đăng đầu tiên.
- Favorites ghi nhận lượt thích. Bookmarks lưu món riêng cho từng tài khoản. Hai quan hệ độc lập. Batch `recipe-interactions` nhận tối đa 100 ID cách nhau bằng dấu phẩy và bỏ qua món ngoài phạm vi công khai. Thẻ món và chi tiết trả `interactionSummary` với lượt thích của tài khoản active và số bình luận hiển thị, gồm cả phản hồi.
- Danh sách review trả phân bố từ 1 đến 5 sao cùng điểm trung bình và tổng của toàn bộ đánh giá hiển thị. Thẻ món và chi tiết trả `ratingSummary`, làm tròn điểm đến hai chữ số thập phân. GET `my-review` chỉ trả trạng thái của phiên hiện tại trên món công khai. `none` là chưa đánh giá, `active` có số sao và nhận xét, `deleted` là người dùng đã xóa, `restricted` giữ quyết định kiểm duyệt kể cả sau khi xóa.
- Danh sách bình luận mặc định trả dạng phẳng. Dùng `scope=roots` để lấy cha cùng `replyCount`, hoặc `scope=replies&parentId=…` để phân trang riêng từng nhóm phản hồi. Khi sửa gặp 409, đọc trực tiếp theo commentId để đối chiếu content và version. API trả 404 nếu bình luận, cha hoặc món mất quyền hiển thị.

Ví dụ đọc công khai:

```bash
curl -sS -G 'http://127.0.0.1:3000/api/v1/recipes' \
  --data-urlencode 'q=canh rau' \
  --data-urlencode 'maxMinutes=30'
```

## Viết dữ liệu

Chủ sở hữu cập nhật món đang đăng qua `published-content` với version. Mọi thay đổi phải giữ công thức đủ điều kiện xuất bản và giữ nguyên asset ở từng vị trí. Thay ảnh cần ngừng xuất bản. Sau lỗi version hoặc kết quả chưa xác định, đối chiếu lại owner detail.

- **Idempotency.** Những operation được contract đánh dấu bắt buộc `Idempotency-Key` UUID v4, gồm tạo recipe, upload ảnh, tạo comment và thao tác moderation/report resolution. Giữ cùng key và payload cho cùng thao tác khi cần kiểm tra kết quả chưa rõ. Khi đổi intent, tạo key mới. Dùng status/receipt hoặc đọc resource để xác minh kết quả theo từng operation.
- **Optimistic concurrency.** Các ghi cần CAS nhận version hiện hành theo schema. Recipe edit/publish/unpublish dùng version của công thức. DELETE công thức của tác giả chỉ áp dụng cho bản nháp và service kiểm tra trạng thái hiện hành. Profile đổi avatar dùng `mediaVersion` độc lập. Khi 409 stale, đọc lại dữ liệu và cho người dùng rà soát trước khi gửi thay đổi.
- **Hạn mức ảnh.** Tạo, sửa, xuất bản và cập nhật nội dung món kiểm tra tối đa 20 ảnh trên mỗi công thức, gồm bìa và ảnh từng bước sau khi ghép các trường giữ nguyên. Vượt mức trả `422 RECIPE_IMAGE_LIMIT_EXCEEDED`. Avatar tách khỏi tổng của món. Upload có hạn mức riêng, `429 MEDIA_QUOTA_EXCEEDED` khi chủ sở hữu đang giữ 20 suất upload tạm. Xác nhận gắn ảnh trả lại suất. Rate limit vẫn áp dụng độc lập.
- **Multipart.** Upload có session, CSRF, idempotency key, một part `file` và `purpose` (avatar, recipe_cover hoặc recipe_step). Browser dùng `FormData` để tự đặt multipart boundary. Asset tạm trả `assetId`; Save gắn asset vào recipe hoặc profile. [Media lifecycle](MEDIA.md)

Khi gửi báo cáo, client có thể gửi `Idempotency-Key` UUIDv4. Cùng tài khoản, key và payload chuẩn hóa trả lại báo cáo ban đầu cùng trạng thái hiện tại, kể cả khi đã xử lý. Thay payload với cùng key trả 409. Client cũ bỏ header vẫn được bảo vệ khỏi báo cáo pending trùng cho cùng target.

Admin lọc tài khoản theo status, role và tiền tố tên/email. Khi đổi trạng thái, giao diện gửi `version` của tài khoản và `Idempotency-Key` của quyết định. Cùng key/payload có thể đọc lại kết quả. Nếu đã có quyết định mới hơn, server trả 409 và giữ trạng thái mới. Client cũ có thể bỏ hai tham số. Nhật ký chỉ đọc, có phân trang, giới hạn 100 dòng/trang và lọc theo actor, target, loại thao tác, outcome, khoảng thời gian tạo [from, to).

Dashboard phân biệt tổng hiện tại và lịch sự kiện. `/admin/dashboard/summary` đếm tài khoản, các công thức đã tạo xong (tổng gồm cả xóa mềm), báo cáo, catalog và quan hệ Like/Save đang lưu. Số món công khai và tối đa 20 danh mục có nhiều món nhất dùng policy public. Bình luận gồm cả reply đủ điều kiện. Số liệu đọc từ nhiều collection trong cùng request và có thể phản ánh các thời điểm khác nhau khi có ghi đồng thời.

`/admin/dashboard/activity` nhận `from`, `to` theo khoảng nửa mở, tối đa 366 ngày, `granularity` (day/week/month) và `timezone`. Mỗi kỳ có sự kiện trả số đăng ký, lần đầu xuất bản, báo cáo vừa gửi, báo cáo đã xử lý và quyết định audit mới ghi. Tuần bắt đầu thứ Hai. Ngày tạo audit tính cả quyết định còn pending. Thay đổi nội dung hoặc xuất bản lại không tạo lần xuất bản đầu mới.

Quản trị viên dùng PATCH `/admin/recipes/{recipeId}/moderation` với `status: deleted` để xóa mềm bài từng đăng. Khi cần xử lý đánh giá, GET `/admin/reviews` cho phép lọc visible/hidden/deleted. PATCH `/admin/reviews/{reviewId}/moderation` nhận một trong ba trạng thái trên, version, lý do và Idempotency-Key. Chỉ khởi tạo quyết định khi món công khai và reviewer active. Xóa đánh giá theo quyết định quản trị giữ dấu xóa riêng. Reviewer tự xóa vẫn dùng DELETE my-review. Mọi replay của quyết định dùng lại key và payload ban đầu.

Danh sách công thức quản trị lọc theo trạng thái xuất bản và kiểm duyệt. Món chưa từng đăng không xuất hiện. Với bài đã ngừng đăng, tìm tên và số kết quả cũng loại bỏ nội dung tiêu đề riêng tư.

Admin catalog nhận `q` (tiền tố), `active`, `page`, `limit`, trả tổng sau lọc. PATCH nhận `version` từ bản đang sửa, trả 409 khi phiên bản đã thay đổi. Các API ghi cũ vẫn hỗ trợ client chưa gửi version.

## Đối chiếu contract

`npm run openapi:validate` kiểm tra OAS offline, local references, các ràng buộc bảo mật và parity giữa route thực tế, spec và inventory bên dưới. Integration kiểm tra thêm response runtime. Khi contract đổi, đối chiếu validator/service và các test, rồi đồng bộ inventory. [Validator](../scripts/openapi-contract.js) · [Runtime tests](../backend/tests/integration/openapi.test.js)

<details>
<summary>Inventory route sinh từ OpenAPI</summary>

Swagger, spec JSON và static assets của docs thuộc phần phục vụ tài liệu. Chỉ các method đăng ký tường minh tham gia parity.

<!-- live-operations:start -->

- `DELETE /api/v1/comments/{commentId}`
- `DELETE /api/v1/me/bookmarks/{recipeId}`
- `DELETE /api/v1/me/favorites/{recipeId}`
- `DELETE /api/v1/media/images/{assetId}`
- `DELETE /api/v1/recipes/{recipeId}/my-review`
- `DELETE /api/v1/recipes/{recipeId}`
- `GET /api/v1/admin/audit-logs`
- `GET /api/v1/admin/categories`
- `GET /api/v1/admin/dashboard/activity`
- `GET /api/v1/admin/dashboard/summary`
- `GET /api/v1/admin/ingredients`
- `GET /api/v1/admin/recipes`
- `GET /api/v1/admin/reports`
- `GET /api/v1/admin/reviews`
- `GET /api/v1/admin/users`
- `GET /api/v1/auth/csrf`
- `GET /api/v1/auth/me`
- `GET /api/v1/categories`
- `GET /api/v1/comments/{commentId}`
- `GET /api/v1/discovery/featured`
- `GET /api/v1/health`
- `GET /api/v1/ingredients`
- `GET /api/v1/me/bookmarks`
- `GET /api/v1/me/favorites`
- `GET /api/v1/me/media`
- `GET /api/v1/me/preferences`
- `GET /api/v1/me/recipe-interactions`
- `GET /api/v1/me/recipes/{recipeId}`
- `GET /api/v1/me/recipes`
- `GET /api/v1/recipes/{recipeId}/comments`
- `GET /api/v1/recipes/{recipeId}/images/{assetId}`
- `GET /api/v1/recipes/{recipeId}/my-review`
- `GET /api/v1/recipes/{recipeId}/reviews`
- `GET /api/v1/recipes/{slug}`
- `GET /api/v1/recipes`
- `GET /api/v1/users/{userId}/avatar/{assetId}`
- `GET /api/v1/users/{userId}/recipes`
- `GET /api/v1/users/{userId}`
- `GET /health/live`
- `GET /health/ready`
- `PATCH /api/v1/admin/categories/{categoryId}`
- `PATCH /api/v1/admin/comments/{commentId}/moderation`
- `PATCH /api/v1/admin/ingredients/{ingredientId}`
- `PATCH /api/v1/admin/recipes/{recipeId}/moderation`
- `PATCH /api/v1/admin/reports/{reportId}/resolve`
- `PATCH /api/v1/admin/reviews/{reviewId}/moderation`
- `PATCH /api/v1/admin/users/{userId}/status`
- `PATCH /api/v1/comments/{commentId}`
- `PATCH /api/v1/me/preferences`
- `PATCH /api/v1/me/profile`
- `PATCH /api/v1/recipes/{recipeId}/publish`
- `PATCH /api/v1/recipes/{recipeId}/published-content`
- `PATCH /api/v1/recipes/{recipeId}/unpublish`
- `PATCH /api/v1/recipes/{recipeId}`
- `POST /api/v1/admin/categories`
- `POST /api/v1/admin/ingredients`
- `POST /api/v1/auth/change-password`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/register`
- `POST /api/v1/auth/request-email-verification`
- `POST /api/v1/auth/reset-password`
- `POST /api/v1/auth/verify-email`
- `POST /api/v1/media/images`
- `POST /api/v1/recipes/{recipeId}/clone`
- `POST /api/v1/recipes/{recipeId}/comments`
- `POST /api/v1/recipes`
- `POST /api/v1/reports`
- `PUT /api/v1/me/bookmarks/{recipeId}`
- `PUT /api/v1/me/favorites/{recipeId}`
- `PUT /api/v1/recipes/{recipeId}/my-review`

- `GET /api/v1/users/{userId}/followers`
- `GET /api/v1/users/{userId}/following`
- `GET /api/v1/users/{userId}/follow-summary`
- `GET /api/v1/me/following`
- `GET /api/v1/me/following/{userId}`
- `PUT /api/v1/me/following/{userId}`
- `DELETE /api/v1/me/following/{userId}`
- `GET /api/v1/me/feed`
- `GET /api/v1/me/notifications`
- `GET /api/v1/me/notifications/unread-count`
- `PATCH /api/v1/me/notifications/{notificationId}/read`
- `POST /api/v1/me/notifications/read-all`

- `GET /api/v1/me/collections`
- `POST /api/v1/me/collections`
- `GET /api/v1/me/collections/{collectionId}`
- `PATCH /api/v1/me/collections/{collectionId}`
- `DELETE /api/v1/me/collections/{collectionId}`
- `GET /api/v1/collections/{collectionId}`
- `GET /api/v1/users/{userId}/collections`

- `GET /api/v1/me/meal-plans/by-week`
- `PUT /api/v1/me/meal-plans/{week}`
- `POST /api/v1/me/meal-plans/{week}/copy`
- `GET /api/v1/me/shopping-lists`
- `POST /api/v1/me/shopping-lists`
- `GET /api/v1/me/shopping-lists/{listId}`
- `PATCH /api/v1/me/shopping-lists/{listId}`
- `POST /api/v1/me/shopping-lists/{listId}/items`
- `PATCH /api/v1/me/shopping-lists/{listId}/items/{itemId}`
- `DELETE /api/v1/me/shopping-lists/{listId}/items/{itemId}`
- `POST /api/v1/me/shopping-lists/{listId}/resync/preview`
- `POST /api/v1/me/shopping-lists/{listId}/resync/apply`

- `GET /api/v1/discovery/recommendations`
- `GET /api/v1/me/recommendations`
- `GET /api/v1/me/recommendation-feedback`
- `PUT /api/v1/me/recommendation-feedback/{recipeId}`
- `DELETE /api/v1/me/recommendation-feedback/{recipeId}`

<!-- live-operations:end -->

</details>

## Sao chép và khám phá

- `POST /api/v1/recipes/:recipeId/clone` nhận session active, CSRF, UUID v4 trong `Idempotency-Key` và body `{version}`. Chỉ tác giả sao chép được bản đủ điều kiện. Trả 201 cùng owner DTO. Lặp cùng key, nguồn và version trả về cùng ID. Nguồn khác version trả 409. Nguồn bị ẩn, đã xóa hoặc chưa tạo xong trả 404. Ảnh và tương tác thuộc bài gốc.
- `GET /api/v1/discovery/featured` trả tối đa bốn thẻ món từ 40 công thức công khai mới nhất có ít nhất một lượt thích hợp lệ. Thứ tự giảm dần theo số lượt thích, ngày đăng đầu tiên và ID. Danh sách có thể rỗng.

## Theo dõi và hộp thông báo

Khách có thể đếm và xem danh sách tài khoản active của hồ sơ active. Session xác định chủ thể của PUT/DELETE following, membership và feed. Theo dõi lại PUT trả cùng trạng thái. DELETE vẫn dùng được khi tác giả bị khóa. Không thể tự theo dõi. Feed áp policy công khai trước khi đếm và phân trang theo ngày xuất bản đầu tiên, sau đó ID.

Hộp thông báo riêng hỗ trợ `page`, `limit` (tối đa 50) và `status=all|unread|read`. Link được xác định lại khi đọc. Người gửi report chỉ thấy kết quả chấp nhận/bác bỏ của chính mình. PATCH read chỉ đổi trạng thái lần đầu. POST read-all nhận `cutoff` do danh sách trả về và chỉ đánh dấu thông báo tạo trước thời điểm đó. Cả hai trả 204. Các mutation dùng CSRF.

## Bộ sưu tập

Từ `/api/v1`, POST `/me/collections` nhận tên, mô tả và quyền xem (mặc định private), với session, CSRF và Idempotency-Key UUID v4. Retry cùng payload trả bộ sưu tập hiện tại, nếu đã xóa trả 404. GET cùng đường dẫn phân trang theo createdAt và ID giảm dần. Mỗi thẻ trả `recipeCount` theo membership của owner và `coverImageUrl` của món công khai đầu tiên có ảnh theo thứ tự đã lưu. Trang liệt kê công khai chỉ đếm món đủ quyền xem. Ảnh được chọn sau phân trang và đi qua media gateway. GET theo ID của owner trả metadata, version, thứ tự ID đã lưu và các thẻ món hiện còn công khai. PATCH nhận version và các trường thay đổi. Khi gửi recipeIds, client gửi toàn bộ thứ tự mới, tối đa 100 ID khác nhau. Món thêm mới phải công khai. DELETE nhận version trong JSON và trả 204. Khi gặp 409, đọc lại trước khi quyết định. Sau mất phản hồi PATCH/DELETE, kiểm tra lại chi tiết.

GET `/collections/{collectionId}` và `/users/{userId}/collections` chỉ hiển thị bộ sưu tập public thuộc tài khoản active. Chi tiết dùng visibility hiện tại của món và tác giả để chọn cả thẻ lẫn ảnh bìa. ID của món không còn công khai chỉ còn trong danh sách quản lý membership của owner.

## Thực đơn và danh sách đi chợ

`GET /me/meal-plans/by-week` nhận ngày thứ Hai dạng YYYY-MM-DD. Khi bỏ tuần, API lấy thứ Hai tại múi giờ trong tài khoản. Tuần chưa tạo trả `version: null` và mảng rỗng. Lần lưu đầu gửi cùng giá trị null và Idempotency-Key. Các lần sửa gửi version đã đọc. Copy gửi tuần nguồn, version nguồn và key mới cho tuần đích chưa có. Replay của cùng thao tác trả tài nguyên đã tạo. Đổi payload với key cũ hoặc chọn tuần đích đã tồn tại trả 409. Mỗi bữa có UUID riêng, ngày 0–6 và 1–100 khẩu phần.

Khi liệt kê danh sách đi chợ, bộ lọc tùy chọn `status=active|archived` áp dụng trước total và phân trang. Bỏ qua bộ lọc để đọc cả hai trạng thái. Mỗi kết quả có `itemCount` và `purchasedCount` tính từ các mục hiện hành.

Tổng lượng dùng g cho g/kg và ml cho ml/l/lít. Chỉ gộp cùng ID nguyên liệu hoặc cùng tên chính xác sau chuẩn hóa chữ hoa, khoảng trắng và NFC khi cả hai thiếu ID. Tách ghi chú khác nhau, lượng bằng chữ, đơn vị đếm và các đại lượng khác loại. Khi đồng bộ danh sách cũ, giữ dòng “lít” có cùng khóa cũ để bảo toàn ID và trạng thái mua.

Nhóm lấy từ catalog. Nếu thiếu, tra [tên chính xác](../shared/shopping-group.js) rồi dùng “Khác”. Tên nhóm không tham gia gộp. Danh sách cũ thiếu nhóm được phân loại khi hiển thị mà không ghi lại dữ liệu. Nhóm thủ công do người dùng nhập được giữ nguyên.

Giao diện dùng định dạng Việt Nam, tối đa hai chữ số thập phân, bỏ số 0 thừa và hiển thị `< 0,01` khi lượng dương nhỏ đến mức làm tròn thành 0. Tổng từ 1000 g hoặc ml có thể hiển thị theo kg hoặc lít. Sửa tên giữ nguyên lượng gốc. Việc làm tròn chỉ áp dụng khi trình bày.

Danh sách đi chợ được tạo từ version tuần đã chọn. Món mất quyền đọc, thiếu nguyên liệu hoặc thiếu khẩu phần gốc trả 422. Danh sách đã tạo giữ tên và lượng nguyên liệu tại thời điểm sinh. Chủ sở hữu có thể thêm mục thủ công, đánh dấu mua, lưu trữ hoặc mở lại. Preview đồng bộ trả các thay đổi, version và fingerprint. Apply dựng lại đề xuất từ nguồn hiện hành và so fingerprint trước khi ghi bằng CAS. Khi nhận 409, cần tải lại và xem đề xuất mới. Chi tiết schema, mã lỗi và header theo từng route nằm trong [OpenAPI](../backend/src/openapi/openapi.yaml).

## Gợi ý món

Endpoint discovery nhận danh sách tên nguyên liệu, danh mục, độ khó, giới hạn phút chuẩn bị/tổng thời gian, khẩu vị, ID loại trừ và giới hạn 1–24 kết quả. Endpoint cá nhân dùng cùng bộ lọc cùng các hạn chế được chủ tài khoản lưu. Kết quả trả loại nguyên liệu khớp/còn thiếu, tỷ lệ theo loại và lý do. Tập xét gồm tối đa 80 món công khai gần nhất sau bộ lọc thời gian, độ khó, tag và danh mục. Khi có loại trừ, công thức còn nguyên liệu chưa xác định cũng bị loại.

Điểm gồm tỷ lệ khớp nguyên liệu (0,55), danh mục đã chọn (0,15), danh mục từ lượt thích (0,10), phản hồi tích cực (0,10) và rating (0,10). Rating dùng trung bình chia 5 nhân với `count/(count+5)`. Sau mỗi lựa chọn, mức trừ là 0,20 cho mỗi lần lặp tác giả và 0,10 cho mỗi lần lặp danh mục. Ngày đăng và ID phân định khi bằng điểm. Chỉ dùng lượt thích, danh mục quan tâm và phản hồi khi bật cá nhân hóa. Phản hồi lưu độc lập và người dùng có thể xóa kể cả sau khi món bị ẩn. [Service](../backend/src/modules/recommendations/recommendations.js)
