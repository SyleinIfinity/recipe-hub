# Media, delivery và lifecycle

[ADR 004–008](adr/) ghi các quyết định theo mốc. Contract cho client nằm trong [OpenAPI](../backend/src/openapi/openapi.yaml). Dữ liệu ảnh được định danh bằng MongoDB `assetId`.

## Storage và ba kết quả riêng biệt

Cloudinary Node SDK v2 dùng Dynamic Folder Mode, `asset_folder` dưới root `recipe-hub`, `public_id` do server cấp và delivery type `authenticated`. Backend giữ provider identity và secret. Fake adapter hỗ trợ lifecycle metadata cho local và có thể thiếu binary reader.

1. **Upload.** Backend nhận multipart có purpose, session, CSRF và idempotency key. Validator/decoder kiểm JPEG, PNG, WebP, giới hạn file 2 MiB cho avatar, 5 MiB cho recipe và pixel. Server chuẩn hóa ảnh và giữ metadata chuẩn. Lưu reservation trước khi gọi provider. Khi provider xác nhận, asset chuyển từ pending_upload sang temporary có hạn. DTO upload có `url: null`.
2. **Attachment.** Save recipe gắn cover hoặc ảnh bước qua stable `stepId`. Save profile gắn avatar với `mediaVersion`. Service kiểm owner, purpose, trạng thái, hạn và version. Resource canonical lưu asset ID. Recipe dùng một CAS cho các thay đổi tham chiếu. Asset chuyển attached sau khi xác nhận. [Media service](../backend/src/modules/media/media.service.js) · [Recipe integration](../backend/src/modules/recipes/recipe.service.js)
3. **Browser delivery.** DTO đưa URI gateway cùng origin của recipe hoặc avatar. Gateway kiểm tra reference hiện hành và quyền. Reader dùng signed URL nội bộ ngắn hạn đến đúng endpoint Cloudinary, chặn redirect, giới hạn bytes/thời gian và kiểm MIME, magic, metadata. Gateway kiểm tra quyền lại trước khi gửi buffer. `404` cho reference/quyền không hợp lệ, `502` cho bytes upstream lỗi, `503` khi provider hoặc integrity chưa xác minh được. [Reader](../backend/src/integrations/image-storage/binary-reader.js) · [Authorization](SECURITY.md#phân-quyền-và-dữ-liệu-công-khai)

Recipe publish/unpublish đổi quyền qua gateway. Cả draft và published vẫn dùng authenticated storage. Avatar active hiện tại có gateway riêng. Thay hoặc gỡ ảnh đổi reference trước rồi giải phóng ảnh cũ theo grace. Save bị 409 giữ ảnh canonical cũ và giữ lựa chọn ở editor để rà soát. Upload không rõ kết quả chỉ kiểm tra lại bằng cùng file, purpose và key. Đổi phiên bỏ state tạm phía client. Preview ảnh cục bộ dùng Blob URL theo từng hàng có khóa ổn định. Cập nhật món đã đăng giữ đúng từng cặp slot/asset, kể cả khi đổi thứ tự bước. Thay ảnh yêu cầu chủ sở hữu xác nhận ngừng xuất bản, lưu attachment và xuất bản lại.

## Tần suất tải ảnh

`POST /api/v1/media/images` mặc định cho phép **30 yêu cầu mỗi 2 phút trên mỗi IP**. Sau khi xác thực, mỗi yêu cầu đi qua bộ giới hạn trước khi kiểm tra tệp và gọi provider. Yêu cầu sai định dạng vẫn tính lượt. Khi nhận `429 RATE_LIMITED`, chờ số giây trong `Retry-After` trước khi thử lại.

`MEDIA_UPLOAD_RATE_LIMIT` mặc định là `30`. `MEDIA_UPLOAD_RATE_WINDOW_MS` nhận số nguyên từ `120000` đến `3600000` mili giây. Dùng `120000` cho 2 phút (mặc định), `300000` cho 5 phút hoặc `900000` để khôi phục 15 phút như trước. Khởi động lại backend sau khi đổi cấu hình. Không cần di chuyển dữ liệu.

Render vẫn chỉ xử lý một lượt tải ảnh tại một thời điểm trên mỗi tiến trình (`429 MEDIA_BUSY`). Hết cửa sổ giới hạn không giải phóng 20 suất upload đang chờ của chủ sở hữu (`429 MEDIA_QUOTA_EXCEEDED`) và không thay đổi số ảnh cho phép trong một công thức.

## Hạn mức ảnh theo công thức

Mỗi công thức có tối đa **20 ảnh**. Ảnh bìa chiếm một vị trí, mỗi bước có ảnh chiếm một vị trí. Công thức 30 bước có thể dùng một bìa và 19 ảnh bước. Bước chỉ có chữ và avatar không tính vào tổng. Mỗi món của cùng tác giả có giới hạn riêng. Thay ảnh tại cùng vị trí giữ nguyên tổng. Editor tính cả ảnh vừa chọn trên máy và chỉ khóa vị trí trống khi đạt ngưỡng.

Server kiểm tra trước khi tạo bản ghi chờ, khi tiếp tục tạo và trước khi gắn ảnh. PATCH tính cả ảnh được giữ từ phiên bản đã đọc theo `stepId`. CAS theo version chặn hai lần ghi cùng thêm ảnh cuối. Xuất bản và cập nhật nội dung công khai cũng kiểm tra giới hạn. Sao chép chỉ lấy nội dung chữ.

### Nâng cấp dữ liệu cũ

Trước đây mọi ảnh đã gắn và ảnh trong thời gian chờ dọn vẫn chiếm `quotaSlot` của tài khoản. Khi nâng cấp, dùng cùng phiên bản mới cho API và worker. Giữ nguyên index. Trước lần đặt chỗ upload mới, backend đối soát các slot có số của riêng chủ sở hữu. Thao tác chỉ bỏ `quotaSlot` trên ảnh có kết quả upload `confirmed`, không có intent hoặc lease đang giữ, thuộc một trong hai nhóm sau.

- Ảnh ở trạng thái `attached`.
- Ảnh từng gắn (`everAttached: true`) đang ở `temporary`, `pending_delete` hoặc `delete_failed`.

Đối soát có thể chạy lại sau gián đoạn. Không cần chạy script trên Atlas. Giữ nguyên URL, ID, thời gian hết hạn, lịch dọn, metadata và file Cloudinary. Nếu quay lại backend cũ, các slot đã giải phóng không tự khôi phục và ảnh gắn sau khi quay lại có thể tiếp tục chiếm slot.

Công thức cũ vượt giới hạn vẫn đọc được theo quyền hiện hành. Chủ sở hữu ngừng xuất bản nếu cần, chọn ảnh cần gỡ để còn tối đa 20 rồi lưu bản nháp. Hệ thống từ chối lưu hoặc xuất bản khi còn vượt giới hạn, giữ nguyên dữ liệu cũ cho đến khi chủ sở hữu xác nhận thay đổi.

## Cleanup và reconciliation

- Registry theo dõi `pending_upload → temporary → attached` và `pending_delete → deleted` hoặc `delete_failed`. Temporary chưa Save sẽ hết hạn. Tháo attachment cũ áp grace mặc định 30 ngày. Khi chủ sở hữu xóa nháp, hệ thống giữ ảnh để hỗ trợ khôi phục trong hạn. Xóa mềm qua quyết định quản trị tháo ảnh bìa và ảnh từng bước cùng lần CAS đánh dấu xóa. Worker phát hiện asset attached mất reference, kiểm tra cả User và Recipe rồi áp grace. Thao tác admin không gọi provider trực tiếp.
- Mỗi chủ sở hữu có 20 suất upload đang chờ, dùng chung cho avatar, bìa và bước. Khi CAS thành công hoặc đối soát xác nhận đã gắn, thao tác chuyển sang `attached` đồng thời bỏ slot. Ảnh từng gắn giữ thời gian chờ dọn khi bị thay thế. Upload chưa từng gắn giữ slot cho tới khi xác nhận gắn, từ chối hoặc xóa tại provider. DELETE media kiểm reference User/Recipe, gồm món xóa mềm. `202` xác nhận nhận yêu cầu xử lý. Trạng thái `deleted` xác nhận đã dọn.
- Worker dùng lease, retry hữu hạn, canonical check, intent và fence. Upload chưa rõ kết quả giữ metadata và slot để đối soát. Lỗi dọn ảnh đã từng gắn giữ metadata để thử lại. Fake Map giữa các process không phải bằng chứng ảnh biến mất.
- Khi bật `MEDIA_CLEANUP_ENABLED`, scheduler có thể dùng Cloudinary authenticated ở production. CLI cleanup thủ công tiếp tục giới hạn ở fake/local. [Server wiring](../backend/src/server.js) · [Cleanup worker](../backend/src/modules/media/media-cleanup.js) · [CLI](../backend/scripts/media-cleanup.js)

## Phạm vi kiểm chứng

| Mốc           | Bằng chứng                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BE-07–11      | Adapter, upload và lifecycle trước giai đoạn binary delivery. Kết quả ở các mốc này áp dụng theo provider/fixture ghi trong báo cáo.                                                                            |
| BE-RH-P1      | Cloudinary thật xác minh ping, account dynamic, upload/read/destroy ảnh synthetic trong namespace test. Integration app dùng MongoDB test và SDK stub để kiểm quyền và lỗi.                                     |
| BE-FE-RH-P1.1 | Một luồng Firefox kiểm soát qua Express, MongoDB test và Cloudinary thật xác nhận cover/step/avatar, replace/remove, quyền và browser bytes. Năm asset synthetic được xác nhận cleanup. E2E mặc định dùng stub. |

Xem [bằng chứng theo commit](archive/README.md#media-live-và-ui-nghiệm-thu). Production traffic, SLA, file lớn, lỗi mạng live, migration asset cũ và production cleanup còn ngoài phạm vi đã xác minh. Ảnh fallback hoặc một lần upload thành công chỉ chứng minh đúng bước tương ứng.

## Quyền xóa sau khi chuyển dữ liệu lên Atlas

Giữ root cấu hình `recipe-hub`. Upload Cloudinary mới đi vào `recipe-hub/production`, `recipe-hub/development`, `recipe-hub/test` hoặc namespace riêng của test live. Bên dưới mỗi thư mục là `avatars`, `recipes/covers` và `recipes/steps`. Asset đã import giữ nguyên ID, public ID, version và đường gateway. Không di chuyển hoặc upload lại khi phát hành.

Worker chỉ lấy và khóa bản ghi trong các thư mục chính xác của môi trường đang chạy. Trước destroy, worker kiểm tra lease, tham chiếu Recipe/User, loại authenticated, identity và thư mục **do Cloudinary trả về**. Thiếu metadata hoặc sai thư mục khiến worker hoãn xử lý. Asset chung cũ ở `recipe-hub/avatars` hoặc `recipe-hub/recipes/…` được giữ lại để đối chiếu các database riêng. Không chạy worker development phiên bản cũ trên registry được chia sẻ với Atlas. Trước khi khôi phục bản backend cũ, tắt cleanup. [Worker](../backend/src/modules/media/media-cleanup.js) · [Kiểm tra provider](../backend/src/integrations/image-storage/storage.js)
