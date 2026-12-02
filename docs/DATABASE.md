# MongoDB và mô hình dữ liệu

Đọc cùng [các model](../backend/src/modules/) và validator khi sửa schema hoặc truy vấn. Mongoose và service quyết định ràng buộc runtime. API DTO được mô tả trong [OpenAPI](../backend/src/openapi/openapi.yaml).

## Collections hiện hành

Đối chiếu model registration với `listCollections` trên MongoDB test ngày 30/11/2026 cho 19 collection. Danh tính và quản trị dùng `user`, `auth_sessions`, `auth_tokens`, `audit_logs`. Công thức và catalog dùng `recipes`, `categories`, `ingredients`, `media_assets`. Cộng đồng dùng `favorites`, `bookmarks`, `reviews`, `comments`, `reports`, `follows`, `notifications`. Không gian nấu ăn dùng `recipe_collections`, `meal_plans`, `shopping_lists`, `recommendation_feedback`.

`ObjectId` là reference, trừ khi ghi rõ khác. Bảng nêu trường và index quan trọng cho nghiệp vụ. Các trường nội bộ và mặc định đầy đủ nằm trong model liên kết.

| Collection                                                              | Trường và quan hệ                                                                                                                                                                        | Ràng buộc và trạng thái                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`user`](../backend/src/modules/users/user.model.js)                    | `email`, `displayName`, `passwordHash` là string bắt buộc. `preferences` là subdocument. `avatarAssetId` trỏ media, `emailVerifiedAt` là Date, cả hai mặc định null.                     | Unique email chuẩn hóa. Role user/admin, active/suspended. `authVersion` thu hồi quyền phiên, `mediaVersion` độc lập cho avatar.                                                                                             |
| [`auth_sessions`](../backend/src/modules/auth/auth-session.model.js)    | `userId`, `tokenHash` string, `authVersion` number, `expiresAt` Date bắt buộc. `revokedAt` nullable.                                                                                     | Unique hash, TTL `expiresAt`. Kiểm tra hạn và user version ngay trong service.                                                                                                                                               |
| [`auth_tokens`](../backend/src/modules/auth/auth-token.model.js)        | Cùng kiểu userId, hash, version, hạn. `purpose` bắt buộc chọn reset hoặc xác minh. `usedAt` nullable.                                                                                    | Unique hash, TTL `expiresAt`. Tiêu thụ token bằng cập nhật có điều kiện.                                                                                                                                                     |
| [`categories`](../backend/src/modules/categories/category.model.js)     | `name`, `slug` string bắt buộc. `sortOrder` là số nguyên.                                                                                                                                | Unique slug chuẩn hóa, `isActive` hỗ trợ vô hiệu hóa, model dùng optimistic concurrency.                                                                                                                                     |
| [`ingredients`](../backend/src/modules/ingredients/ingredient.model.js) | `name`, `normalizedName` string bắt buộc. `aliases` và `lookupKeys` là mảng string. `defaultUnit` và `group` có mặc định rỗng.                                                           | Unique normalizedName và unique multikey lookupKeys. `isActive` giữ tham chiếu còn dùng.                                                                                                                                     |
| [`recipes`](../backend/src/modules/recipes/recipe.model.js)             | `authorId`, `creationKey` và `creationFingerprint` bắt buộc. `categoryId`, `coverImageAssetId`, `slug`, thời gian, khẩu phần và `publishedAt` có thể null. Nhúng mảng ingredients/steps. | Draft/published, normal/hidden, pending/complete, `deletedAt` nullable. Unique slug khi là string, unique author/key. CAS bằng `version`.                                                                                    |
| [`media_assets`](../backend/src/modules/media/media-asset.model.js)     | `ownerId`, `purpose`, `provider`, `assetFolder`, định danh và kích thước ảnh, key/fingerprint bắt buộc theo schema. `attachedTo`, `attachmentIntent` và thời hạn có thể null.            | Unique provider/asset ID có điều kiện, provider/public ID/resource type/delivery type, owner/key, owner/quota slot khi có số. Trạng thái và thao tác tại [Media](MEDIA.md).                                                  |
| [`favorites`](../backend/src/modules/favorites/favorite.model.js)       | `userId`, `recipeId`, `createdAt` bắt buộc.                                                                                                                                              | Unique user/recipe, thêm idempotent và gỡ quan hệ. Danh sách chỉ đọc món công khai.                                                                                                                                          |
| [`bookmarks`](../backend/src/modules/bookmarks/bookmark.model.js)       | Hai ObjectId bắt buộc, bất biến `userId`, `recipeId`. `createdAt` là Date do server cấp.                                                                                                 | Unique `{userId:1, recipeId:1}`. Danh sách riêng tư dùng `{userId:1, createdAt:-1, _id:-1}`.                                                                                                                                 |
| [`reviews`](../backend/src/modules/reviews/review.model.js)             | User và recipe bắt buộc, `rating` số nguyên 1–5, `content` mặc định rỗng.                                                                                                                | Unique user/recipe, visible/hidden và tombstone `deletedAt` nullable. Summary tính từ review hiển thị.                                                                                                                       |
| [`comments`](../backend/src/modules/comments/comment.model.js)          | `authorId`, `recipeId`, `content` bắt buộc. `parentId` nullable cho root.                                                                                                                | Reply một cấp, version CAS. `deletedAt` nullable, visible/hidden, pending/complete. Unique author/key khi creationKey là string.                                                                                             |
| [`reports`](../backend/src/modules/reports/report.model.js)             | `reporterId`, `targetType`, `targetId`, `reason` bắt buộc. Target là recipe hoặc comment. Các trường quyết định nullable lúc pending.                                                    | Unique reporter/type/target chỉ khi pending. Unique reporter/submissionKey chỉ khi key là string, áp dụng cả sau resolution. Bản ghi cũ thiếu key tiếp tục hợp lệ. Chuyển resolved/rejected qua CAS version và audit intent. |
| [`audit_logs`](../backend/src/modules/users/audit-log.model.js)         | `actorId`, `action`, `targetType`, `targetId`, `reason`, `requestId` bắt buộc. Lưu projection before/after và kế hoạch recovery khi cần.                                                 | Unique operationKey khi là string. Các outcome pending/applied/not_found/conflict dùng khi đối soát.                                                                                                                         |

Version quản trị `user.statusVersion` tăng riêng với từng quyết định khóa/mở khóa. Document cũ thiếu trường được xem là version 0 qua điều kiện CAS. `statusIntent` là tham chiếu tạm đến audit đang áp dụng. `audit_logs` có index theo createdAt và ID cho danh sách mới nhất. Không cần backfill người dùng khi khởi động.

## Document, index và lifecycle

- **Thư viện.** Bookmark và Favorite tham chiếu cùng Recipe; chúng tiếp tục tồn tại khi món tạm ẩn. Danh sách chỉ trả phiên bản công khai hiện hành sau khi áp visibility. Không cần backfill cho công thức hoặc Favorites cũ. Index `favorites.recipeId` phục vụ việc đếm lượt thích của tài khoản active. Count bình luận dùng cùng policy với danh sách bình luận, kể cả trạng thái của cha. Hai phép đếm chỉ chạy cho các món thuộc trang đã giới hạn.

- **Công thức.** Mỗi nguyên liệu nhúng giữ tên snapshot. `ingredientId` nullable cho nguyên liệu tự nhập. Có thể lưu số lượng + đơn vị hoặc lượng dạng chữ. Thứ tự là số nguyên dương. Step có `stepId` ổn định do server cấp, `order`, `instruction`, thời lượng và `imageAssetId` nullable. Các mảng được giới hạn 40 nguyên liệu, 30 bước. Validator và service kiểm tra dữ liệu lúc publish, kể cả danh mục và nguyên liệu còn active. [Recipe validation](../backend/src/modules/recipes/recipe.validation.js) · [Publication](../backend/src/modules/recipes/publication.service.js)
- **Search.** `searchTokens` và `searchVersion` là dữ liệu nội bộ cho tiêu đề và mô tả. Có partial index công khai cho token, category và ingredient ID, cùng thứ tự ngày và ID. Tách các index multikey để tránh ghép hai mảng trong một compound index. [ADR 009](adr/009-recipe-search-filtering-and-favorites.md)
- **Xóa và version.** Recipe xóa mềm giữ reference ảnh. Service có restore nội bộ trong 30 ngày với CAS, chưa có endpoint restore. Các lần đọc công khai loại món ẩn, xóa, chưa hoàn tất và món của user inactive. Review và comment giữ tombstone, giữ hiệu lực kiểm duyệt và quan hệ reply. Catalog vô hiệu hóa qua `isActive`. TTL chỉ dùng cho token/phiên có hạn. Media dùng worker và bằng chứng provider thay cho TTL. [ADR 007](adr/007-recipe-draft-and-media-integration.md) · [ADR 010](adr/010-social-interactions-and-moderation.md)
- **Nhất quán.** MongoDB standalone bảo đảm atomicity theo document. Application kiểm tra các reference và xử lý tranh chấp bằng CAS, unique index, intent và reconciliation. Các trường `version`, `authVersion`, `mediaVersion` phục vụ các ranh giới độc lập.

Ví dụ trích trường của một bản nháp. ObjectId được viết theo Extended JSON, các trường hệ thống được lược để tập trung vào quan hệ.

```json
{
  "authorId": { "$oid": "65a000000000000000000001" },
  "title": "Canh rau củ",
  "status": "draft",
  "moderationStatus": "normal",
  "deletedAt": null,
  "version": 0,
  "categoryId": null,
  "coverImageAssetId": null,
  "ingredients": [
    {
      "ingredientId": null,
      "name": "Cà rốt",
      "quantity": 1,
      "unit": "củ",
      "order": 1
    }
  ],
  "steps": [
    {
      "stepId": "11111111-1111-4111-8111-111111111111",
      "order": 1,
      "instruction": "Rửa sạch và cắt cà rốt",
      "imageAssetId": null
    }
  ]
}
```

Dashboard nhóm sự kiện theo thời gian trực tiếp từ document. Index theo `recipes(publishedAt DESC, _id DESC)` chỉ chứa ngày xuất bản hợp lệ và dùng cả cho danh sách admin. Báo cáo có index cho `createdAt` và index một phần cho `reviewedAt` kiểu Date. Các index được thêm qua model registration, giữ nguyên các document hiện có.

Review cũ thiếu `version` được đọc là 0 và CAS lần đầu chấp nhận trường vắng mặt. Cả reviewer write và moderation đều tăng version trong document. `moderationIntent` nối với audit đang áp dụng. `adminDeletedAt` phân biệt xóa quản trị với self-delete. Recipe bị admin xóa cũng có dấu này và owner restore không thể khôi phục. Rollout dùng cập nhật lười khi có thao tác hợp lệ. Đếm review cần hỗ trợ tương thích bằng truy vấn chỉ đọc `db.reviews.countDocuments({version: {$exists: false}})`. Không cần chạy script ghi migration.

Danh sách kiểm duyệt đánh giá sắp xếp theo index `{ createdAt: -1, _id: -1 }` trước khi đối chiếu quyền hiển thị công thức và tác giả.

## Theo dõi và thông báo

`follows` tham chiếu hai tài khoản bằng `followerId` và `followingId`, unique theo cặp. Index theo từng chiều, thời gian tạo và ID phục vụ phân trang. Index theo người được theo dõi và ID quan hệ phục vụ phát thông báo theo lô.

`notifications` lưu người nhận, loại sự kiện, ID đích, thời gian tạo và đọc. Unique theo `recipientId, eventKey`, với index danh sách theo người nhận và thời gian, cùng index trạng thái đọc. Giữ lịch sử đến khi có chính sách retention riêng. Mỗi lần theo dõi lại tạo ID quan hệ mới.

Thời điểm đến hạn xử lý `notificationDueAt` được ghi cùng thay đổi canonical của Follow, lần xuất bản đầu, Comment hoàn tất hoặc Report được quyết định. Mỗi collection có partial index theo thời điểm đến hạn và ID. Recipe lưu thêm cursor nhận thông báo. Document cũ thiếu marker giữ nguyên lịch sử. Worker ghi notification bằng upsert trước khi tiến cursor theo CAS. Khi lỗi, một lô có thể chạy lại. Unique index khử trùng theo sự kiện và người nhận.

## Bộ sưu tập công thức

[RecipeCollection](../backend/src/modules/collections/collection.model.js) lưu tối đa 100 ObjectId món duy nhất theo thứ tự trong `recipe_collections`. Giới hạn này cho phép thay toàn bộ thứ tự, thêm/bỏ món hoặc xóa mềm kèm dọn membership bằng một CAS trên cùng document. Hai index phục vụ danh sách theo owner và theo owner/visibility cùng điều kiện deletedAt, thứ tự createdAt và ID. Unique owner/creationKey cùng fingerprint nội dung ban đầu vẫn có hiệu lực trên tombstone. Các index được tạo khi khởi động. Đây là collection mới, không cần backfill Recipe. Ảnh bìa được suy ra khi đọc từ món còn công khai đầu tiên có ảnh theo thứ tự của chủ sở hữu.

## Thực đơn, danh sách đi chợ và phản hồi gợi ý

| Collection                | Trạng thái canonical                                                                                                                | Ràng buộc và truy vấn                                                                                                                                       |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meal_plans`              | Một document cho owner và ngày thứ Hai. Lưu múi giờ tại lúc tạo, tối đa 56 bữa có UUID và tham chiếu Recipe.                        | Unique owner/week dùng để mở hoặc copy tuần. Unique owner/creationKey chống tạo lặp. Đổi giờ tài khoản vẫn đọc được tuần cũ bằng ngày thứ Hai đã lưu.       |
| `shopping_lists`          | Snapshot riêng theo owner, tuần nguồn và version nguồn, tối đa 400 mục. Lưu lượng số hoặc chữ, đơn vị, nhóm, UUID và thời điểm mua. | Unique owner/creationKey. Index owner/createdAt/_id phục vụ lịch sử. Mỗi lần sửa thay document theo version. Archive giữ cả mục thủ công và lịch sử đã mua. |
| `recommendation_feedback` | Mỗi owner và Recipe giữ phản hồi hiện tại cho đến khi người dùng xóa.                                                               | Unique userId/recipeId cho upsert. Index userId/createdAt/_id cho trang quản lý phản hồi.                                                                   |

Khóa tạo kèm fingerprint được lưu cùng document của tuần hoặc danh sách. Các collection và index mới được khởi tạo khi lắp module. Việc thêm chúng không cần backfill Recipe. Bản xem trước đồng bộ bao gồm version danh sách, version thực đơn, version công thức và các mục sinh ra. MongoDB standalone cho phép kiểm phiên bản và cập nhật danh sách nguyên tử trong một document. Một thay đổi công thức diễn ra sau lần đọc nguồn cuối có thể xuất hiện ở lượt đồng bộ kế tiếp. [Models](../backend/src/modules/cooking/cooking.models.js) · [Đồng bộ](../backend/src/modules/cooking/cooking.service.js)
