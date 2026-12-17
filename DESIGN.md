---
name: Recipe Hub
description: Giao diện tiếng Việt để tìm, đọc và soạn công thức nấu ăn.
colors:
  action-primary: '#99462d'
  action-hover: '#83422c'
  action-pressed: '#683322'
  sage: '#405f45'
  sage-tint: '#e8edde'
  focus-light: '#326349'
  background: '#faf7ef'
  surface-primary: '#fffdf8'
  surface-secondary: '#eee5d7'
  text-primary: '#352a23'
  text-secondary: '#695e52'
  border-subtle: '#dcd3c4'
  field-border: '#8f816f'
  error: '#b53e35'
  ops-forest: '#263d32'
  ops-paper: '#f6f6f1'
  ops-surface: '#ffffff'
  ops-line: '#dadfd6'
typography:
  display:
    fontFamily: "'Dancing Script', 'Be Vietnam Pro', system-ui, sans-serif"
    fontSize: 'clamp(2.3rem, 4.7vw, 4.4rem)'
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: '-0.025em'
  headline:
    fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: 'clamp(1.95rem, 3vw, 2.65rem)'
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: '-0.025em'
  body:
    fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '1rem'
    fontWeight: 400
    lineHeight: 1.5
  button:
    fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif"
    fontSize: '0.91rem'
    fontWeight: 600
    lineHeight: 1.4
rounded:
  control: '8px'
  card: '12px'
  applied-chip: '14px'
spacing:
  '1': '4px'
  '2': '8px'
  '3': '12px'
  '4': '16px'
  '6': '24px'
  '8': '32px'
  '12': '48px'
  '16': '64px'
components:
  button-primary:
    backgroundColor: '{colors.action-primary}'
    textColor: '{colors.surface-primary}'
    typography: '{typography.button}'
    rounded: '{rounded.control}'
    padding: '10px 19px'
  button-primary-hover:
    backgroundColor: '{colors.action-hover}'
  button-primary-pressed:
    backgroundColor: '{colors.action-pressed}'
  button-secondary:
    textColor: '{colors.text-primary}'
    typography: '{typography.button}'
    rounded: '{rounded.control}'
    padding: '10px 19px'
  icon-button:
    width: '44px'
    textColor: '{colors.text-primary}'
    rounded: '{rounded.control}'
    padding: '9px'
  text-field:
    height: '46px'
    padding: '10px 13px'
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    rounded: '{rounded.control}'
  nav-current:
    backgroundColor: '{colors.sage-tint}'
    textColor: '{colors.sage}'
    rounded: '{rounded.control}'
    padding: '8px 12px'
  applied-chip:
    backgroundColor: '{colors.sage-tint}'
    textColor: '{colors.sage}'
    rounded: '{rounded.applied-chip}'
    padding: '4px 10px'
  recipe-card:
    backgroundColor: '{colors.surface-primary}'
    textColor: '{colors.text-primary}'
    rounded: '{rounded.card}'
---

# Recipe Hub

## Nhận diện

**Gian bếp Việt**

Giữ logo mũ đầu bếp gốc. Tranh cửa sổ, bếp và mặt bàn gỗ xuất hiện ở trang chủ và trang xác thực. Khi người dùng đọc hoặc viết công thức, dành diện tích cho món ăn và thao tác.

Thiết kế trực tiếp bằng React/CSS theo FE-DEC-010. Browser screenshot và test dùng để đối chiếu. Thông số runtime lấy từ [CSS tokens](frontend/src/styles/tokens.css), [typography](frontend/src/styles/typography.css) và stylesheet của từng bố cục. Front matter tóm tắt các giá trị tham chiếu.

## Màu chức năng

Dùng nền kem, chữ nâu đậm, nút chính màu đất nung. Nền xanh xô thơm nhạt đánh dấu mục đang chọn và nhóm nguyên liệu. Trên nền sáng, vòng lấy nét bàn phím màu xanh rộng 3 px, cách mép 2 px. Viền ô nhập đậm hơn đường phân cách. Đặt hướng dẫn sửa lỗi cạnh trường.

## Typography và khoảng cách

Dùng Be Vietnam Pro cho điều hướng, tiêu đề món, biểu mẫu và nội dung. Dành Dancing Script cho chữ Recipe Hub và lời chào trang chủ. Giãn dòng 1,75 cho các bước nấu.

Ưu tiên thang spacing trong token. Dùng khoảng cách gần cho label, control và hint cùng nhóm. Tăng khoảng cách giữa vùng điều hướng, nội dung và hành động. Font tự lưu trong [assets/fonts](frontend/public/assets/fonts/) kèm giấy phép OFL.

## Bố cục và điều hướng

Ưu tiên máy tính, căn giữa nội dung trong khung tối đa 1280 px.

- **Khung trang.** Dùng header ngang với thương hiệu, điều hướng chính bốn mục công khai (`Trang chủ`, `Khám phá`, `Cộng đồng`, `Gợi ý`) cộng `Theo dõi` khi đăng nhập, và menu tài khoản mở rộng lối vào không gian bếp. Trên màn hình hẹp dưới 520 px, nút tài khoản giữ avatar chữ cái để tránh cắt chữ. Trang công khai và cá nhân dùng footer ba cột (ẩn trên trình soạn thảo tập trung và khu quản trị). Trang chủ hiển thị cảnh bếp, chip lọc nhanh, dải 12 danh mục, công thức mới, công thức nổi bật và lối vào công cụ nấu ăn.
- **Xác thực.** Đặt tranh bên trái, biểu mẫu tối đa 432 px bên phải. Từ 860 px trở xuống, ẩn tranh và căn giữa biểu mẫu.
- **Tài khoản.** Đặt điều hướng và nội dung trong hai thẻ nền sáng có viền, dùng tiêu đề kèm mô tả cho hồ sơ, cài đặt và đổi mật khẩu. Mục đang chọn có vạch xanh; trạng thái email và tài khoản dùng nhãn có chữ. Trên màn hình nhỏ, các liên kết chuyển lên trên nội dung thành hai cột và thông tin hồ sơ xếp theo chiều dọc.
- **Khám phá.** Đặt bộ lọc bên trái, kết quả bên phải. Hiển thị tên món ở hàng đầu trước khi cuộn. Từ 800 px trở xuống, thu gọn bộ lọc phía trên kết quả.
- **Đọc công thức và hồ sơ tác giả.** Mở đầu bằng tên món, tác giả, đoạn giới thiệu in nghiêng và ảnh bìa. Phần giới thiệu chỉ hiển thị nội dung về món ăn. Giữ Thích, Bình luận và Lưu trên cùng một hàng, đặt nút Thêm vào bộ sưu tập bên dưới. Tỉ lệ ảnh thẻ món thống nhất `4/3` trên desktop lẫn di động. Khối bình luận và đánh giá dùng biểu tượng sao SVG đồng nhất trong thẻ nền trắng. Hồ sơ công khai dùng thẻ hero hai cột trên desktop thay cho bố cục xếp dọc nhiều đường kẻ.
- **Theo dõi và Gợi ý.** `/following` và `/recommendations` dùng `WorkspaceHeader`, bảng lọc nền trắng ba cột có thanh hành động căn thẳng hàng, và `WorkspaceEmpty` thống nhất với thư viện cá nhân.
- **Không gian quản trị.** Token `--ops-*` kế thừa trực tiếp từ `tokens.css`; thanh lọc trên các bảng quản trị đặt nút `Tìm`/`Lọc` thống nhất sau các bộ chọn trạng thái; mã định danh trong nhật ký hiển thị bằng font monospace.

## Viền, bo góc và độ nổi

Dùng đường kẻ mảnh cho thẻ, hàng dữ liệu và thanh lưu. Giữ bóng đổ trong tranh bếp.

Bo góc vừa phải cho nút, ô nhập và thẻ món. Ảnh đại diện hình tròn, tranh xác thực có vòm ở cạnh trên.

## Thành phần và trạng thái

- **Form.** Một trục label và control, nút đặc cho hành động chính và liên kết hỗ trợ theo ngữ cảnh. Nút hiện mật khẩu nằm trong control. Dùng label, mô tả lỗi và trạng thái gửi rõ ràng. Bộ chọn ảnh dùng preview và thao tác gỡ có tên truy cập.
- **Recipe card.** Ưu tiên tên món, sau đó thông tin nấu và tác giả. Thiếu ảnh dùng placeholder gọn. Ảnh tải lỗi có trạng thái và thao tác tải lại riêng.
- **Bản nháp và editor.** Liệt kê bản nháp theo hàng với tên, ngày cập nhật và liên kết sửa. Ghim mục lục, trạng thái thay đổi và nút lưu. Tách Thông tin, Ảnh bìa, Nguyên liệu và Cách làm. Nút thêm, di chuyển và gỡ có cấp nhấn thấp hơn nút lưu.
- **Loading, empty và error.** Giữ vị trí nội dung trong lúc tải. Trạng thái trống nói điều gì đang thiếu và hiển thị hành động có thật khi cần. Khi lỗi, giữ input người dùng và hướng dẫn thử lại hoặc rà soát phiên bản theo kết quả API.

## Khả năng truy cập

- Dùng landmark, heading, control native, label và focus rõ. Drawer hỗ trợ Escape, trap và trả focus. Tôn trọng reduced motion.
- Dùng chỉ báo trạng thái có chữ cùng màu. Kiểm bàn phím, nội dung dài và reflow. Các trường hợp có bằng chứng và giới hạn ở [Testing](docs/TESTING.md#visual-responsive-và-accessibility).
- Chỉ dùng ảnh, số liệu và chức năng mà ứng dụng có. Xem [bộ ảnh đại diện](docs/screenshots/README.md) và [mốc nghiệm thu](docs/archive/README.md#media-live-và-ui-nghiệm-thu).

## Cộng đồng, thư viện và xem trước

Cùng một URL Khám phá giữ bộ lọc, phân trang và chế độ lưới hoặc bài viết. Trong bài viết, đặt tác giả và ngày đăng trên ảnh và giới thiệu món; nhóm Thích, Bình luận và Lưu ngay dưới nội dung. Bình luận mở theo nhu cầu. Thư viện phân loại bằng bốn liên kết có URL riêng, dùng hàng cho nội dung do mình quản lý và thẻ cho món đã lưu hoặc yêu thích.

Editor trên desktop đặt bản soạn cạnh preview. Trên cửa sổ hẹp, mở preview toàn màn hình bằng nút cạnh thao tác lưu. Hai chế độ Bài viết và Trang chi tiết dùng chung phần trình bày với trang người đọc. Nhãn riêng tư và trạng thái chưa lưu giúp phân biệt bản đang soạn với món đang công khai.

Ở món đang đăng, tác giả soạn nội dung riêng và xác nhận bằng **Cập nhật công thức**. Khu vực ảnh giải thích việc chuyển về nháp trước khi thay ảnh. Khi có lỗi phiên bản, bản trên máy chủ xuất hiện cạnh lựa chọn đối chiếu, còn phần đang soạn vẫn được giữ.

Khi đối chiếu phiên bản, mỗi trường thay đổi hiển thị bản máy chủ và bản đang soạn. Có thể mở giá trị ban đầu và xem trước kết quả lựa chọn. Nguyên liệu và cách làm được chọn theo từng danh sách để giữ thứ tự. **Áp dụng vào bản soạn** đưa kết quả về editor để người dùng kiểm tra trước lần lưu tiếp theo.

Ở trang món, nhóm đánh giá hiển thị điểm và phân phối sao từ cùng tập review. Chọn điểm bằng nhóm radio có nhãn theo số sao. Hàng đợi báo cáo, danh sách tài khoản và nhật ký dùng điều hướng quản trị riêng. Dashboard tách số liệu hiện tại khỏi hoạt động theo kỳ. Thanh định lượng đi kèm số đếm, tiêu đề cột và múi giờ. Catalog quản trị cho phép tìm tên hoặc bí danh, sửa trong dialog và kiểm tra các mục đã vô hiệu hóa. Danh sách công thức quản trị ẩn tiêu đề của bản đã ngừng đăng. Dialog quyết định giữ target và lý do bên cạnh thao tác xác nhận.

Ở khu quản trị, danh sách đánh giá có bộ lọc trạng thái và liên kết đến quyết định trong nhật ký. Hộp xác nhận xóa giải thích tác động đối với tác giả trước khi yêu cầu lý do.

Trên trang món, điều khiển khẩu phần nằm cùng nguyên liệu. Chế độ đọc giữ thời gian nấu gốc và cho phép trở về khẩu phần ban đầu. Trong thư viện của tác giả, thao tác sao chép giải thích việc thêm lại ảnh trước khi mở bản nháp mới.

Hồ sơ tác giả có thao tác theo dõi và hai danh sách mở theo nhu cầu. Feed theo dõi dùng cùng bài viết cộng đồng. Chuông trong header mở hộp thông báo riêng với bộ lọc chưa đọc, thao tác đánh dấu và đường dẫn đến nội dung còn khả dụng.

## Không gian nấu ăn cá nhân

Tổng quan bếp trong trang tài khoản mở theo nhu cầu, hiển thị ba thẻ công thức, bộ sưu tập và bữa trong tuần. Mỗi thẻ có biểu tượng, số liệu từ API và liên kết đến màn hình tương ứng; trạng thái tải hoặc lỗi nằm ngay trong thẻ. Lưới tự chuyển số cột theo chiều rộng nội dung. Nút mở có mũi tên và liên kết truy cập tới vùng nội dung bằng `aria-controls`.

Thanh tài khoản dùng nút mở danh sách liên kết. Người dùng có thể ghim danh sách bằng một lần nhấn, dùng Tab đến từng mục và Escape để quay về nút. Cổng quản trị ở `/admin/login` dùng biểu mẫu xác thực chung trong khung riêng, có tiêu đề **Cổng quản trị** và lối về Recipe Hub.

Thư viện và kế hoạch nấu ăn dùng chung điều hướng. Trên desktop, cột trái giữ bốn mục của thư viện công thức, bộ sưu tập, thực đơn tuần và danh sách đi chợ. Từ 900 px trở xuống, nút **Không gian nấu ăn** mở các liên kết ngay trên nội dung.

- **Bộ sưu tập.** Thẻ hiển thị quyền xem, số công thức và ảnh bìa dẫn xuất. Khi chưa có bộ sưu tập, người dùng có thể tạo ngay hoặc khám phá món. Phần chỉnh thông tin nằm riêng với điều khiển sắp xếp món.
- **Thực đơn tuần.** Lịch desktop có bảy cột ngày và bốn hàng bữa. Ở màn hình hẹp, chọn ngày để xem các bữa trong ngày đó. Thêm hoặc sửa từng lượt món trong dialog, sau đó lưu toàn tuần. Khi xung đột, lịch vẫn hiển thị bản đang soạn bên cạnh lựa chọn kiểm tra bản máy chủ.
- **Đi chợ.** Thư viện tách danh sách đang dùng và đã lưu trữ. Trong danh sách, checkbox, số lượng và nhóm hàng phục vụ thao tác một tay. Tiến độ dùng số mục đã mua trên tổng số mục. Biểu mẫu thêm hàng và bản xem trước đồng bộ chỉ mở khi cần.
- **Thông báo.** Đặt liên kết cài đặt cạnh tiêu đề và bộ lọc chưa đọc cạnh bộ lọc tất cả. Mỗi dòng có loại sự kiện, thời gian và nhãn chữ cho trạng thái đọc. Chỉ hiện liên kết đích khi API xác nhận người nhận còn quyền.

## Không gian quản trị

Quản trị viên dùng thanh bên rộng 15rem, với bốn nhóm điều hướng theo công việc. Thanh trên hiển thị đường dẫn trang, danh tính do máy chủ xác nhận và thao tác đăng xuất. “Xem website” mở trang chủ trong cùng phiên. Trên website, quản trị viên có thêm mục “Quản trị hệ thống” trong menu tài khoản. Cổng đăng nhập dùng cùng màu nền và nhận diện quản trị.

- Nền xanh rừng dành cho điều hướng. Nền trung tính ấm và mặt bảng trắng làm nổi nội dung. Terracotta dành cho hành động chính. Nhãn trạng thái luôn có chữ. Thao tác xóa có đường viền riêng và cần xác nhận.
- Bốn chỉ số đầu trang dẫn đến màn hình tác nghiệp. Dashboard hiển thị thời điểm đọc số liệu hiện tại. Biểu đồ thời gian thể hiện tối đa 12 kỳ gần nhất có sự kiện từ API, kèm bảng để đọc tất cả các kỳ. Số món theo danh mục xuất hiện cạnh từng thanh.
- Bảng quản lý dùng tiêu đề cột và hàng. Điểm đánh giá có giá trị số trên năm. Nội dung dài, mã tài nguyên và lịch sử đối soát có thể mở ngay tại hàng liên quan. Biểu mẫu quyết định luôn đặt lý do cạnh thao tác xác nhận.
- Từ 900px trở xuống, nút điều hướng mở hộp thoại native, hỗ trợ Escape và trả focus về nút mở. Trên điện thoại, bảng có vùng cuộn ngang riêng và hướng dẫn cuộn. Trạng thái đã chọn trong điều hướng có cả chỉ báo trực quan và `aria-current`.

[Bộ ảnh quản trị trước và sau WO12](docs/screenshots/README.md#không-gian-quản-trị-wo12)
