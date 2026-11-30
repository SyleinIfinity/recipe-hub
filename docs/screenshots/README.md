# Ảnh giao diện Recipe Hub

## Cộng đồng, thư viện và editor

Lượt nghiệm thu dùng Firefox 159.0 (Playwright) trên working tree của nhánh `khanh` sau commit `4818b019dee14be62894a752c012e6ef8dc4d3aa`. Hai tài khoản synthetic thao tác qua Express và MongoDB `recipe-hub-test`. Ảnh món là tệp JPEG tham chiếu của bộ seed, đi qua upload, attachment và gateway với transport Cloudinary stub. Phạm vi kiểm chứng dịch vụ thật được ghi trong [Media](../MEDIA.md#phạm-vi-kiểm-chứng).

| Màn hình           | Ảnh                                                                                                      | Nội dung cần kiểm tra                                                            |
| ------------------ | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Cộng đồng          | [1440×900](current/community-1440.png) · [390×844](current/community-390.png)                            | Bộ lọc, thanh kết quả và bài viết có ảnh                                         |
| Chi tiết           | [1440×900](current/detail-1440.png)                                                                      | Thông số nấu, nguyên liệu và các bước                                            |
| Thảo luận          | [1440×900](current/comments-1440.png)                                                                    | Bình luận đã sửa, trả lời một cấp, lượt tương tác                                |
| Hồ sơ tác giả      | [1440×900](current/author-1440.png)                                                                      | Công thức đã đăng trên hồ sơ công khai                                           |
| Thư viện           | [Đã đăng](current/library-published-1440.png) · [Đã lưu](current/library-saved-1440.png)                 | Hàng quản lý của tác giả và thẻ món đã lưu của người đọc, cùng viewport 1440×900 |
| Editor             | [1920×1080](current/editor-live-1920.png) · [Preview toàn màn hình 390×844](current/full-detail-390.png) | Bản soạn, ảnh cục bộ và góc nhìn người đọc                                       |
| Xung đột phiên bản | [1440×900](current/editor-conflict-1440.png)                                                             | Hai tab cùng sửa tên món, máy chủ có mô tả và nguyên liệu mới                    |

[Hành trình Playwright](../../e2e/community.spec.js) còn chụp 1280×800, 768×1024, các tab Bản nháp/Yêu thích và trạng thái loading, empty, error. Ảnh chẩn đoán nằm dưới output của từng test. [Quy tắc lưu bằng chứng](../TESTING.md#bằng-chứng)

## Đánh giá công thức

[Đánh giá ở 1440×900](current/rating-1440.png) trong Firefox trên working tree sau `4818b01`. Hai tài khoản synthetic và MongoDB test riêng. Media dùng provider giả. Hành trình tạo, sửa, tải lại và xóa đánh giá nằm trong [community.spec.js](../../e2e/community.spec.js).

## Báo cáo và quản trị

Các ảnh Firefox được chụp trên working tree sau `4818b01`, với API thật, tài khoản synthetic, MongoDB test riêng và media provider giả. Dashboard nhóm số liệu theo thời điểm đọc. Hành trình kiểm duyệt xác nhận kết quả qua tài khoản người đọc và nhật ký quản trị.

| Màn hình            | Bằng chứng                                      |
| ------------------- | ----------------------------------------------- |
| Báo cáo công thức   | [Dialog gửi báo cáo](current/report-dialog.png) |
| Hàng đợi báo cáo    | [1440×900](current/moderation-1440.png)         |
| Nhật ký quyết định  | [1440×900](current/audit-1440.png)              |
| Kiểm duyệt đánh giá | [1440×900](current/admin-reviews-1440.png)      |
| Catalog nguyên liệu | [1440×900](current/catalog-1440.png)            |
| Dashboard           | [1440×900](current/dashboard-1440.png)          |

[Hành trình kiểm duyệt](../../e2e/social.spec.js) và [hành trình catalog/dashboard](../../e2e/account.spec.js) còn chụp ở 1920, 1280, 768 và 390px.

## Trang chủ, xác thực và tài khoản

Các ảnh sau thuộc lượt Firefox redesign tại `ded7848`, dùng dữ liệu synthetic.

- [Trang chủ](current/home-1440.png)
- [Đăng nhập](current/login-1440.png) · [Đăng ký](current/register-1440.png) · [Đăng nhập mobile](current/login-390.png)
- [Tài khoản](current/account-1440.png) · [Chỉnh sửa hồ sơ](current/profile-1440.png)

[Bộ ảnh trước đợt ổn định](https://github.com/SyleinIfinity/recipe-hub/tree/4818b019dee14be62894a752c012e6ef8dc4d3aa/docs/screenshots/current) và [cặp trước–sau của redesign](https://github.com/SyleinIfinity/recipe-hub/blob/ded784835c5443f99ba22e393cfa2f20e4050826/docs/screenshots/ui-redesign/README.md) truy xuất được theo commit. [Golden của Playwright](../../e2e/public-kitchen.spec.js-snapshots/) nằm cạnh spec.

## Bộ sưu tập

[Quản lý thứ tự và quyền xem ở 1440×900](current/collections-1440.png). Firefox trên working tree sau `b37513f`, MongoDB test 8.0.34, tài khoản synthetic, hai món văn bản và media provider giả. [Journey Collections](../../e2e/community.spec.js) cũng kiểm overflow ở 1920, 1280, 768 và 390px, đọc trang chia sẻ bằng phiên khách, xử lý conflict, ẩn món nguồn và xóa bộ sưu tập.

## Thực đơn, đi chợ và gợi ý

Firefox, working tree sau `b37513f`, ngày 30/11/2026. Hành trình tạo tài khoản synthetic và món bằng API thật trên MongoDB test. Media dùng transport kiểm soát. Cả ba màn hình được mở ở 1920×1080, 1440×900, 1280×800, 768×1024 và 390×844, có assertion chống tràn chiều ngang. [Hành trình và fixture](../../e2e/community.spec.js)

- [Thực đơn tuần, 1440×900](current/meal-planner-1440.png) sau khi lưu và mở lại một bữa bốn khẩu phần.
- [Danh sách đi chợ, 390×844](current/shopping-list-390.png) sau khi tăng khẩu phần và áp dụng bản xem trước. Mục trà thủ công vẫn được đánh dấu đã mua.
- [Gợi ý món, 1440×900](current/recommendations-1440.png) với nguyên liệu gừng, giới hạn thời gian và consent đang bật.
