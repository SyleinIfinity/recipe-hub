# Ảnh giao diện Recipe Hub

## Không gian quản trị WO12

Ảnh chụp bằng Firefox 159.0 ngày 03/12/2026. Cột trước dùng HEAD `e7e392f` trên `khanh`, hai cột sau dùng working tree WO12. Hai lượt dùng cùng kịch bản fixture với tài khoản tổng hợp, ba món đã đăng, đánh giá, báo cáo và nhật ký trong MongoDB test. Đăng nhập và dữ liệu bảng đi qua Express. Các màn hình này không yêu cầu ảnh từ Cloudinary. Ảnh WebP giữ nguyên kích thước và điểm ảnh của ảnh chụp Playwright.

| Màn hình    | Trước · 1440×900                                         | Sau · 1440×900                                              | Sau · 390×844                                             |
| ----------- | -------------------------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------- |
| Tổng quan   | [Trước](current/admin-workspace/before/dashboard.webp)   | [Desktop](current/admin-workspace/desktop/dashboard.webp)   | [Mobile](current/admin-workspace/mobile/dashboard.webp)   |
| Công thức   | [Trước](current/admin-workspace/before/recipes.webp)     | [Desktop](current/admin-workspace/desktop/recipes.webp)     | [Mobile](current/admin-workspace/mobile/recipes.webp)     |
| Đánh giá    | [Trước](current/admin-workspace/before/reviews.webp)     | [Desktop](current/admin-workspace/desktop/reviews.webp)     | [Mobile](current/admin-workspace/mobile/reviews.webp)     |
| Danh mục    | [Trước](current/admin-workspace/before/categories.webp)  | [Desktop](current/admin-workspace/desktop/categories.webp)  | [Mobile](current/admin-workspace/mobile/categories.webp)  |
| Nguyên liệu | [Trước](current/admin-workspace/before/ingredients.webp) | [Desktop](current/admin-workspace/desktop/ingredients.webp) | [Mobile](current/admin-workspace/mobile/ingredients.webp) |
| Tài khoản   | [Trước](current/admin-workspace/before/users.webp)       | [Desktop](current/admin-workspace/desktop/users.webp)       | [Mobile](current/admin-workspace/mobile/users.webp)       |
| Nhật ký     | [Trước](current/admin-workspace/before/audit-logs.webp)  | [Desktop](current/admin-workspace/desktop/audit-logs.webp)  | [Mobile](current/admin-workspace/mobile/audit-logs.webp)  |
| Báo cáo     | [Trước](current/admin-workspace/before/reports.webp)     | [Desktop](current/admin-workspace/desktop/reports.webp)     | [Mobile](current/admin-workspace/mobile/reports.webp)     |
| Đăng nhập   | [Trước](current/admin-workspace/before/login.webp)       | [Desktop](current/admin-workspace/desktop/login.webp)       | [Mobile](current/admin-workspace/mobile/login.webp)       |

[Ngăn điều hướng mobile](current/admin-workspace/mobile/drawer.webp) · [Hành trình chụp ảnh và kiểm tra các viewport](../../e2e/admin-workspace.spec.js)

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

Lượt Firefox ngày 01/12/2026 trên working tree `khanh` sau `60c9de3` dùng tài khoản synthetic, Express và MongoDB test riêng. Trong bộ sưu tập **Bữa cơm nhà**, món đứng đầu có một tệp PNG màu đơn sắc của fixture. Ảnh được upload và attach bằng media service, rồi tải được qua gateway có kiểm quyền. Transport Cloudinary được kiểm soát trong test. [Hành trình Collections](../../e2e/community.spec.js)

- [Thư viện trống, 1440×900](current/collections-empty-1440.png)
- [Thư viện có bộ sưu tập công khai hai món, 1440×900](current/collections-populated-1440.png)
- [Quản lý thông tin và thứ tự món, 1440×900](current/collections-1440.png)

## Thực đơn và đi chợ

Cùng revision, browser và database test với bộ sưu tập. Tuần thử nghiệm bắt đầu ngày 28/12/2026 và kết thúc ngày 03/01/2027. Các hành trình kiểm cả năm viewport từ 390×844 tới 1920×1080 cùng quyền truy cập, lưu qua hai tab và thử lại sau khi mất phản hồi. [Hành trình nấu ăn](../../e2e/community.spec.js)

- [Lịch tuần, 1440×900](current/meal-planner-1440.png) · [Lịch từng ngày, 390×844](current/meal-planner-390.png) sau khi lưu và mở lại bữa bốn khẩu phần.
- [Thư viện đi chợ trống, 1440×900](current/shopping-list-empty-1440.png) với lối đến thực đơn.
- [Đi chợ, 390×844](current/shopping-list-390.png) sau khi tăng khẩu phần và xác nhận đồng bộ. Mục trà thủ công vẫn được đánh dấu đã mua.

## Tìm món, đăng nhập và thông báo

Ảnh viewport 1440×900 từ Firefox và cùng working tree ngày 01/12/2026. Bộ lọc và thông báo sử dụng dữ liệu synthetic của từng harness. Ảnh đăng nhập được chụp trước khi nhập email hoặc mật khẩu. [Tìm món](../../e2e/public-kitchen.spec.js) · [Tài khoản](../../e2e/account.spec.js) · [Thông báo](../../e2e/community.spec.js)

- [Bộ lọc có tất cả nguyên liệu](current/ingredient-filter-all-1440.png)
- [Cổng đăng nhập quản trị](current/admin-login-1440.png)
- [Menu tài khoản](current/account-dropdown-1440.png)
- [Thông báo mới từ tác giả đang theo dõi](current/notifications-1440.png)

## Gợi ý món

[Gợi ý món, 1440×900](current/recommendations-1440.png) thuộc lượt Firefox ngày 30/11/2026, working tree sau `b37513f`, với nguyên liệu gừng và giới hạn thời gian, consent đang bật.
